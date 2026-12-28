import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { connect, validateSong } from './songStore'

const titleOf = song => song.title.trim() || '無題の曲'
const newId = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
const empty = () => ({ version: 1, title: '', artist: '', key: '', bpm: null })

function download(song) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(song, null, 2)], { type: 'application/json' }))
  link.download = titleOf(song).replace(/[\\/:*?"<>|]/g, '_') + '.json'
  link.click()
  setTimeout(URL.revokeObjectURL.bind(URL, link.href), 1000)
}

export function useSongs(options) {
  const { initial, encode, decode, reduce } = useRef(options).current
  const db = useRef(null)
  const pending = useRef(Promise.resolve())
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [active, setActive] = useState(null)
  const file = useRef(null)

  const open = React.useCallback((row, imported) => {
    const data = row?.song ?? imported
    const { score, version, title, artist, key, bpm } = data ? validateSong(data) : empty()
    const model = score ? decode(score) : initial
    setActive({
      session: { id: row?.id ?? newId(), revision: row?.revision ?? 0 },
      meta: { version, title, artist, key, bpm }, model, dirty: !!imported,
    })
    setStatus(row ? '保存済み' : '新しい曲')
    setError('')
  }, [initial, decode])

  const load = React.useCallback(async id => {
    const result = await db.current.load(id)
    setRows(result.rows)
    open(result.active)
  }, [open])

  useEffect(() => {
    let closed = false
    connect().then(async store => {
      if (closed) return store.close()
      db.current = store
      await load()
    }).catch(() => {
      open()
      setError('保存データを開けませんでした。再読み込みするか、JSON に書き出してください。')
    }).finally(() => setBusy(false))
    return () => {
      closed = true
      pending.current.finally(() => db.current?.close())
    }
  }, [open, load])

  const snapshot = React.useMemo(() => active && ({
    ...active.meta, score: encode(active.model),
  }), [active, encode])

  // Serialize writes, including the last blur before a song switch.
  useLayoutEffect(() => {
    if (!active?.dirty) return
    const { session } = active
    const song = snapshot
    let latest = true
    setStatus('保存中…')
    pending.current = pending.current.then(async () => {
      try {
        if (!db.current) throw new Error('ブラウザの保存領域が使えません。')
        await db.current.write(session.id, session.revision, song)
        session.revision++
        if (latest) {
          setStatus('保存済み')
          setError('')
          setRows(old => [{ id: session.id, song }, ...old.filter(r => r.id !== session.id)])
        }
        return true
      } catch (e) {
        setStatus('未保存')
        setError('保存できませんでした。' + e.message)
        return false
      }
    })
    return () => { latest = false }
  }, [active, snapshot])

  async function changeSong(action) {
    setBusy(true)
    try {
      if (await pending.current !== false) await action()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  function dispatch(msg) {
    setActive(old => {
      if (!old || busy) return old
      const model = reduce({ model: old.model, msg })
      return model === old.model ? old : { ...old, model, dirty: true }
    })
  }

  function render(lengthControl) {
    if (!active) return <aside className="library">読み込み中…</aside>
    const { session, meta } = active
    const locked = busy || !!snapshot.score.sectionDraft
    const field = (label, name, placeholder) => (
      <label>{label}
        <input value={meta[name] ?? ''} placeholder={placeholder}
          type={name === 'bpm' ? 'number' : 'text'} min={name === 'bpm' ? 0.01 : undefined} step="any"
          onChange={e => {
            const value = name === 'bpm' ? e.target.valueAsNumber : e.target.value
            if (name === 'bpm' && e.target.value && !(value > 0)) return
            setActive(old => ({ ...old, dirty: true, meta: { ...old.meta, [name]: Number.isNaN(value) ? null : value } }))
          }} />
      </label>
    )
    return <aside className="library">
      <header><strong>Swing Notes</strong><span role="status">{status}</span></header>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={locked}>
        {field('曲名', 'title', '無題の曲')}
        {field('アーティスト', 'artist', '未設定')}
        <div className="pair">{field('キー', 'key', '例：F#m')}{field('BPM', 'bpm', '120')}</div>
        {lengthControl}
        <div className="pair">
          <button className="primary" onClick={() => setActive(old => ({ ...old, dirty: true }))}>曲を保存</button>
          <button onClick={() => changeSong(() => open())}>＋ 新規</button>
        </div>
        <h2>保存した曲</h2>
        <nav aria-label="保存した曲">
          {!rows.length && <small>このブラウザに自動保存されます</small>}
          {rows.map(({ id, song }) => <button key={id} aria-current={session.id === id}
            onClick={() => id !== session.id && changeSong(() => load(id))}>
            <b>{titleOf(song)}</b>
            <small>{[song.artist, song.key, song.bpm && song.bpm + ' BPM'].filter(Boolean).join(' · ')}</small>
          </button>)}
        </nav>
        <div className="pair">
          <button onClick={() => download(snapshot)}>JSON 出力</button>
          <button onClick={() => file.current.click()}>JSON 読込</button>
        </div>
        <input hidden type="file" ref={file} accept=".json,application/json" onChange={e => {
          const chosen = e.target.files[0]
          e.target.value = ''
          if (chosen) changeSong(async () => {
            let song
            try { song = JSON.parse(await chosen.text()) }
            catch { throw new Error('JSON ファイルを読み込めませんでした。') }
            open(null, validateSong(song))
          })
        }}/>
        <button className="delete" disabled={!session.revision} onClick={() => {
          if (window.confirm('「' + titleOf(meta) + '」を削除しますか？ この操作は取り消せません。')) {
            changeSong(async () => {
              await db.current.write(session.id, session.revision, null)
              await load()
            })
          }
        }}>この曲を削除</button>
      </fieldset>
    </aside>
  }
  return { model: active?.model ?? initial, dispatch, render, busy, ready: !!active }
}
