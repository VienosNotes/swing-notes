import React from 'react'
import PropTypes from 'prop-types'
import { MAX_BARS } from './songStore'

export default function LengthControl({ score, locked, onResize }) {
  const [raw, setRaw] = React.useState(String(score.length))
  function submit(e) {
    e.preventDefault()
    const n = Number(raw)
    if (!raw || !Number.isInteger(n) || n < 0 || n > MAX_BARS || n === score.length) return
    if (n < score.length) {
      const chords = score.chords.filter(([i]) => i >= n * 4).length
      const lyrics = score.lyrics.filter(([i]) => i >= n * 4).length
      const sections = score.sections.filter(s => s.bar >= n).length
      const clipped = score.lyrics.filter(([i, , size]) => i < n * 4 && i + size > n * 4).length
      const warning = [
        `曲を ${score.length} 小節から ${n} 小節に短縮しますか？`,
        `第${n + 1}小節以降のコード ${chords} 件、歌詞 ${lyrics} 件、セクション ${sections} 件を削除します。`,
        clipped ? `曲末を越える歌詞 ${clipped} 件の表示長を短縮します。` : '',
        '変更は自動保存され、元に戻せません。',
      ].filter(Boolean).join('\n')
      if (!window.confirm(warning)) {
        setRaw(String(score.length))
        return
      }
    }
    onResize(n)
  }
  return <form onSubmit={submit}>
    <label>曲の長さ（小節）
      <input type="number" aria-label="曲の長さ" min="0" max={MAX_BARS} required
        disabled={locked} value={raw} onChange={e => setRaw(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') setRaw(String(score.length)) }} />
    </label>
    <button disabled={!raw || Number(raw) === score.length}>適用</button>
  </form>
}

LengthControl.propTypes = {
  locked: PropTypes.bool.isRequired,
  onResize: PropTypes.func.isRequired,
  score: PropTypes.shape({
    length: PropTypes.number.isRequired,
    chords: PropTypes.array.isRequired,
    lyrics: PropTypes.array.isRequired,
    sections: PropTypes.array.isRequired,
  }).isRequired,
}
