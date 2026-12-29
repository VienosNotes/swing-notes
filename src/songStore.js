// Bound the number of rendered cells for imported and manually entered songs.
export const MAX_BARS = 1024
export function validateSong(song) {
  const check = ok => { if (!ok) throw new Error('曲データの形式が正しくないか、未対応のバージョンです。') }
  const text = value => typeof value === 'string'
  const integer = (n, max) => Number.isInteger(n) && n >= 0 && n <= max
  check(song?.version === 1 && text(song.title) && text(song.key) && text(song.artist))
  check(song.bpm === null || (Number.isFinite(song.bpm) && song.bpm > 0))
  const s = song.score
  check(integer(s?.length, MAX_BARS))
  if (s.autoSpelling != null) {
    check(Array.isArray(s.autoSpelling) && s.autoSpelling.every(i => integer(i, s.length * 4 - 1)))
  }
  function section(item, limit) {
    check(integer(item?.bar, limit) && integer(item.padding, 3) && text(item.name))
    check(text(item.id) && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(item.id))
  }
  for (const events of [s.chords, s.lyrics, s.sections]) {
    check(Array.isArray(events))
    const seen = new Set()
    for (const event of events) {
      if (events === s.sections) {
        section(event, s.length - 1)
      } else {
        check(Array.isArray(event) && integer(event[0], s.length * 4 - 1) && text(event[1]))
        if (events === s.lyrics) check(integer(event[2], MAX_BARS * 4))
      }
      const position = events === s.sections ? event.bar : event[0]
      check(!seen.has(position))
      seen.add(position)
    }
  }
  const editable = Math.max(80, s.length)
  if (s.sectionDraft != null) section(s.sectionDraft, editable - 1)
  if (s.beatDraft != null) {
    const d = s.beatDraft
    check(s.sectionDraft == null && Array.isArray(d) && integer(d[0], editable * 4 - 1))
    check(['chord', 'lyric'].includes(d[1]) && text(d[2]))
  }
  return song
}

export function connect() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('swing-notes', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('songs', { keyPath: 'id' })
      request.result.createObjectStore('settings')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(repository(request.result))
  })
}

function repository(db) {
  function transaction(work) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['songs', 'settings'], 'readwrite')
      const result = work(tx.objectStore('songs'), tx.objectStore('settings'), tx)
      tx.oncomplete = () => {
        try { resolve(result?.()) } catch (error) { reject(error) }
      }
      tx.onabort = () => reject(tx.error ?? new Error('別のタブで曲が変更されました。JSON で退避してから再読み込みしてください。'))
    })
  }
  return {
    close: () => db.close(),
    readSimplify() {
      return transaction((_, settings) => {
        const req = settings.get('simplify')
        return () => req.result
      })
    },
    writeSimplify(preferences) {
      return transaction((_, settings) => {
        settings.put(preferences, 'simplify')
      })
    },
    readView(id) {
      return transaction((_, settings) => {
        const req = settings.get('view:' + id)
        return () => req.result
      })
    },
    writeView(id, view) {
      return transaction((_, settings) => {
        settings.put(view, 'view:' + id)
      })
    },
    load(id) {
      return transaction((songs, settings) => {
        const list = songs.getAll()
        const current = settings.get('current')
        if (id) settings.put(id, 'current')
        return () => {
          const rows = list.result.sort((a, b) => b.updated - a.updated)
          const active = rows.find(row => row.id === (id ?? current.result))
          if (id && !active) throw new Error('この曲はすでに削除されています。')
          return { rows, active: active ?? rows[0] }
        }
      })
    },
    // Compare revisions inside the write transaction to prevent stale tab writes.
    write(id, revision, song) {
      return transaction((songs, settings, tx) => {
        const read = songs.get(id)
        read.onsuccess = () => {
          if ((read.result?.revision ?? 0) !== revision) return tx.abort()
          if (song) {
            songs.put({ id, revision: revision + 1, updated: Date.now(), song })
            settings.put(id, 'current')
          } else {
            songs.delete(id)
            settings.delete('view:' + id)
          }
        }
      })
    },
  }
}
