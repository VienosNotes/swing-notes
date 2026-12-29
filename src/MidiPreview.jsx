import React, { useRef, useState } from 'react'
import PropTypes from 'prop-types'
import { midiSong } from './midi'
import { MAX_BARS } from './songStore'
import KeyPicker from './KeyPicker'

export default function MidiPreview({ midi, title, onCancel, onImport }) {
  const ref = useRef(null)
  const [name, setName] = useState(title)
  const [key, setKey] = useState('')
  const [raw, setRaw] = useState(String(midi.offset))
  const offset = Number(raw)
  const max = MAX_BARS * 4 - midi.beats
  const valid = raw !== '' && Number.isInteger(offset) && offset >= 0 && offset <= max
  const song = valid ? midiSong(midi, name, offset, key) : null
  React.useEffect(() => {
    ref.current.showModal()
  }, [])
  return <dialog className="midi-dialog" ref={ref} aria-labelledby="midi-heading" onCancel={onCancel}>
    <h2 id="midi-heading">MIDI の取り込み</h2>
    <p>4/4 拍子の新しい曲として保存します。現在の曲は変更しません。</p>
    <label>取り込む曲名<input value={name} onChange={e => setName(e.target.value)} /></label>
    <KeyPicker label="原曲キー（任意）" value={key} onChange={setKey} />
    <label>先頭の空き（拍）
      <input type="number" min="0" max={max} value={raw} onChange={e => setRaw(e.target.value)} />
    </label>
    <small>最初のコードまで約 {midi.lead} 拍。0 にすると第1小節の1拍目から始まります。</small>
    {midi.rounded && <small>コード間の長さを最も近い拍に丸めました。</small>}
    {midi.tempoChanges && <small>テンポが変化するため、最初の BPM を使用します。</small>}
    {midi.unknown > 0 && <p role="alert">判定できない和音 {midi.unknown} 件は「?」で取り込みます。</p>}
    {song ? <>
      <strong>{midi.bpm ? midi.bpm + ' BPM' : 'BPM 未設定'} ・ {song.score.length} 小節 ・ {midi.chords.length} コード</strong>
      <div className="midi-list">
        <table>
          <thead><tr><th>小節</th><th>拍</th><th>推定コード</th></tr></thead>
          <tbody>{song.score.chords.map(([beat, chord]) =>
            <tr key={beat}><td>{Math.floor(beat / 4) + 1}</td><td>{beat % 4 + 1}</td><td>{chord}</td></tr>
          )}</tbody>
        </table>
      </div>
    </> : <p role="alert">0〜{max} の整数を入力してください。</p>}
    <div className="pair">
      <button onClick={onCancel}>キャンセル</button>
      <button className="primary" disabled={!song} onClick={() => onImport(song)}>新規曲として取り込む</button>
    </div>
  </dialog>
}

MidiPreview.propTypes = {
  midi: PropTypes.shape({
    offset: PropTypes.number.isRequired, beats: PropTypes.number.isRequired,
    lead: PropTypes.number.isRequired, bpm: PropTypes.number, rounded: PropTypes.bool,
    tempoChanges: PropTypes.bool, unknown: PropTypes.number, chords: PropTypes.array.isRequired,
  }).isRequired,
  title: PropTypes.string.isRequired,
  onCancel: PropTypes.func.isRequired,
  onImport: PropTypes.func.isRequired,
}
