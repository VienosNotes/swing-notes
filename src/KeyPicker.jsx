import React from 'react'
import PropTypes from 'prop-types'
import { parseKey } from './chordView'

const rows = [
  ['C#', 'D#', '', 'F#', 'G#', 'A#', ''],
  [...'CDEFGAB'],
  ['', 'Db', 'Eb', '', 'Gb', 'Ab', 'Bb'],
]

export default function KeyPicker({ value, onChange, label = 'キー' }) {
  const key = parseKey(value)
  const [pendingMinor, setMinor] = React.useState(false)
  const minor = key?.minor ?? pendingMinor
  return <div className="key-picker">
    <label>{label}<input placeholder="例：F#m" value={value} onChange={e => onChange(e.target.value)} /></label>
    <details>
      <summary>キーを選択</summary>
      <div className="pair">
        {[false, true].map(m => <button type="button" key={String(m)} aria-pressed={minor === m}
          onClick={() => {
            setMinor(m)
            if (key) onChange(key.tonic + (m ? 'm' : ''))
          }}>{m ? 'Minor' : 'Major'}</button>)}
      </div>
      <div className="key-grid">
        {rows.flat().map((note, i) => note
          ? <button type="button" key={note} aria-pressed={note === key?.tonic}
            onClick={() => onChange(note + (minor ? 'm' : ''))}>{note}</button>
          : <span key={i} />)}
      </div>
    </details>
    {value && !key && <small>キーを判定できないため標準の表記を使います。</small>}
  </div>
}

KeyPicker.propTypes = {
  value: PropTypes.string.isRequired, onChange: PropTypes.func.isRequired, label: PropTypes.string,
}
