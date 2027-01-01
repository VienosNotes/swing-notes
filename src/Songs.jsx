import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { connect, validateSong } from './songStore'
import LengthControl from './LengthControl'
import { analyzeMidi, MAX_MIDI_BYTES } from './midi'
import MidiPreview from './MidiPreview'
import KeyPicker from './KeyPicker'
import { chordView } from './chordView'
import { chordSummary, defaults } from './simplify'
import SimplifyPanel from './SimplifyPanel'

const standard = { transpose: 0, capo: 0 }

function convertDraft(score, convert) {
  const draft = score.beatDraft
  if (draft?.[1] !== 'chord') return score
  return { ...score, beatDraft: [draft[0], 'chord', convert(draft[2])] }
}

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
  const { initial, encode, decode, reduce, trim, extend } = useRef(options).current
  const db = useRef(null)
  const pending = useRef(Promise.resolve())
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [active, setActive] = useState(null)
  const [settings, setSettings] = useState(standard)
  const [simplify, setSimplify] = useState(defaults)
  const view = React.useMemo(() => chordView(active?.meta.key ?? '', settings), [active?.meta.key, settings])
  const file = useRef(null)
  const midiFile = useRef(null)
  const [preview, setPreview] = useState(null)
  const [performing, setPerforming] = useState(false)
  const enterMode = useRef(null)
  const exitMode = useRef(null)
  const restoreFocus = useRef(false)

  useLayoutEffect(() => {
    if (!performing) {
      if (restoreFocus.current) enterMode.current.focus()
      restoreFocus.current = false
      return
    }
    restoreFocus.current = true
    const escape = event => {
      if (event.key === 'Escape') setPerforming(false)
    }
    document.addEventListener('keydown', escape)
    exitMode.current.focus()
    return () => document.removeEventListener('keydown', escape)
  }, [performing])

  const open = React.useCallback((row, imported, prefs = standard) => {
    const data = row?.song ?? imported
    const { score, version, title, artist, key, bpm } = data ? validateSong(data) : empty()
    const initialView = chordView(key, prefs)
    const model = score ? decode(convertDraft(score, initialView.show)) : initial
    setSettings(prefs)
    setActive({
      session: { id: row?.id ?? newId(), revision: row?.revision ?? 0 },
      meta: { version, title, artist, key, bpm }, model, dirty: !!imported,
      draftToOriginal: initialView.original,
    })
    setStatus(row ? '保存済み' : '新しい曲')
    setError('')
  }, [initial, decode])

  const load = React.useCallback(async id => {
    const result = await db.current.load(id)
    setRows(result.rows)
    const prefs = result.active && await db.current.readView(result.active.id)
    open(result.active, null, prefs)
  }, [open])

  useEffect(() => {
    let closed = false
    connect().then(async store => {
      if (closed) return store.close()
      db.current = store
      setSimplify(await store.readSimplify() ?? defaults)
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
    ...active.meta, score: convertDraft(encode(active.model), active.draftToOriginal),
  }), [active, encode])
  const summary = React.useMemo(() => chordSummary(snapshot?.score, view, simplify), [snapshot, view, simplify])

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
      const model = reduce({ model: old.model, msg, view })
      return model === old.model ? old : { ...old, model, dirty: true, draftToOriginal: view.original }
    })
  }

  function changeView(next) {
    setSettings(next)
    db.current?.writeView(active.session.id, next).catch(() => {
      setError('移調とカポの表示設定を保存できませんでした。')
    })
  }

  function changeSimplify(next) {
    setSimplify(next)
    db.current?.writeSimplify(next).catch(() => setError('簡略化の設定を保存できませんでした。'))
  }

  function readMidi(file) {
    if (!file) return
    changeSong(async () => {
      if (file.size > MAX_MIDI_BYTES) throw new Error('2 MB 以下の MIDI を選んでください。')
      const midi = analyzeMidi(new Uint8Array(await file.arrayBuffer()))
      const title = file.name.replace(/\.midi?$/i, '').replace(/_(Quantized|Time_Aligned).*_BPM$/i, '')
      setError('')
      setPreview({ midi, title })
    })
  }

  function render() {
    if (!active) return <aside className="library">読み込み中…</aside>
    const { session, meta } = active
    const locked = busy || !!preview || !!snapshot.score.sectionDraft
    const stepper = (label, field, min, max) => {
      const n = settings[field]
      return <div className="stepper">
        <span>{label}</span>
        <button aria-label={label + 'を下げる'} disabled={n <= min}
          onClick={() => changeView({ ...settings, [field]: n - 1 })}>−</button>
        <b>{n > 0 && field === 'transpose' ? '+' : ''}{n}</b>
        <button aria-label={label + 'を上げる'} disabled={n >= max}
          onClick={() => changeView({ ...settings, [field]: n + 1 })}>＋</button>
      </div>
    }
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
    return <>
    {performing && <header className="performance-header">
      <button ref={exitMode} onClick={() => setPerforming(false)} title="編集に戻る (Esc)">編集に戻る</button>
      {error && <span role="alert">{error}</span>}
    </header>}
    <aside className="library" hidden={performing}>
      <header><strong>Swing Notes</strong><span role="status">{status}</span></header>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={locked}>
        <button ref={enterMode} className="primary" disabled={!snapshot.score.length}
          onClick={() => setPerforming(true)}>演奏モード</button>
        {field('曲名', 'title', '無題の曲')}
        {field('アーティスト', 'artist', '未設定')}
        <KeyPicker key={session.id} value={meta.key}
          onChange={key => setActive(old => ({ ...old, dirty: true, meta: { ...old.meta, key } }))} />
        {field('BPM', 'bpm', '120')}
        <div className="pitch-view">
          {stepper('移調', 'transpose', -12, 12)}
          {stepper('カポ', 'capo', 0, 12)}
          <div className="key-result">
            <span>演奏キー <b>{view.sounding}</b></span>
            <span>フォーム <b>{view.form}</b></span>
          </div>
          <button disabled={!settings.transpose && !settings.capo}
            onClick={() => changeView(standard)}>移調・カポをリセット</button>
        </div>
        <SimplifyPanel settings={simplify} before={summary.before} after={summary.after} onChange={changeSimplify} />
        <LengthControl key={session.id + ':' + snapshot.score.length} score={snapshot.score} locked={locked}
          onResize={n => dispatch(n < snapshot.score.length ? trim(n) : extend(n))} />
        <div className="pair">
          <button className="primary" onClick={() => setActive(old => ({ ...old, dirty: true }))}>曲を保存</button>
          <button onClick={() => changeSong(() => open())}>＋ 新規</button>
        </div>
        <button className="midi-import" onClick={() => midiFile.current.click()}
          onDragOver={e => e.preventDefault()} onDrop={e => {
            e.preventDefault()
            if (!locked) readMidi(e.dataTransfer.files[0])
          }}>MIDI からコードを読み込む</button>
        <input hidden ref={midiFile} type="file" accept=".mid,.midi,audio/midi" onChange={e => {
          readMidi(e.target.files[0])
          e.target.value = ''
        }}/>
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
      {preview && <MidiPreview {...preview} onCancel={() => setPreview(null)}
        onImport={song => changeSong(() => {
          open(null, song)
          setPreview(null)
        })} />}
    </aside>
    </>
  }
  return { model: active?.model ?? initial, view: summary.sheet, dispatch, render, performing, busy: busy || !!preview, ready: !!active }
}
