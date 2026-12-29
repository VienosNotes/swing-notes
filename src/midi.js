import { parseMidi } from 'midi-file'
import { MAX_BARS } from './songStore.js'
import { chordView } from './chordView.js'

const names = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const shapes = new Map([
  ['0,4,7', ''], ['0,3,7', 'm'], ['0,3,6', 'dim'], ['0,4,8', 'aug'],
  ['0,2,7', 'sus2'], ['0,5,7', 'sus4'], ['0,4,7,10', '7'], ['0,4,7,11', 'maj7'],
  ['0,3,7,10', 'm7'], ['0,3,7,11', 'mMaj7'], ['0,3,6,10', 'm7b5'],
  ['0,3,6,9', 'dim7'], ['0,4,7,9', '6'], ['0,3,7,9', 'm6'],
  ['0,2,4,7', 'add9'], ['0,2,3,7', 'madd9'], ['0,2,4,7,10', '9'],
  ['0,2,3,7,10', 'm9'], ['0,2,4,7,11', 'maj9'], ['0,5,7,10', '7sus4'],
])

export function chordName(pitches) {
  const notes = [...pitches].sort((a, b) => a - b)
  const bass = notes[0] % 12
  function match(group) {
    const pcs = [...new Set(group.map(n => n % 12))]
    if (pcs.length < 3 || pcs.length > 5) return
    for (const root of pcs) {
      const shape = pcs.map(n => (n - root + 12) % 12).sort((a, b) => a - b).join(',')
      if (shapes.has(shape)) {
        return names[root] + shapes.get(shape) + (root === bass ? '' : '/' + names[bass])
      }
    }
  }
  return match(notes) ?? match(notes.slice(1)) ?? '?'
}

const malformed = 'MIDI ファイルを読み取れません。形式とファイルの内容を確認してください。'
export const MAX_MIDI_BYTES = 2 * 1024 * 1024

function readMidi(bytes) {
  if (bytes.length > MAX_MIDI_BYTES) throw new Error('2 MB 以下の MIDI を選んでください。')
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    // Check chunk boundaries before passing untrusted lengths to the parser.
    for (let pos = 0; pos < bytes.length;) {
      const size = view.getUint32(pos + 4)
      pos += 8 + size
      if (pos > bytes.length) throw new Error()
    }
    const midi = parseMidi(bytes)
    if (midi.tracks.length !== midi.header.numTracks ||
        midi.tracks.some(track => track.at(-1)?.type !== 'endOfTrack')) throw new Error()
    return midi
  } catch {
    throw new Error(malformed)
  }
}

// Input is a block-chord performance. Merge simultaneous starts across
// tracks so an independently recorded bass becomes the slash note.
export function analyzeMidi(bytes) {
  const { header, tracks } = readMidi(bytes)
  const ppq = header.ticksPerBeat
  if (!ppq || ![0, 1].includes(header.format)) throw new Error('拍単位の MIDI 形式 0 または 1 を選んでください。')
  const groups = new Map()
  const meters = []
  const tempos = []
  let end = 0
  for (const track of tracks) {
    let tick = 0
    for (const event of track) {
      if (event.deltaTime < 0) throw new Error(malformed)
      tick += event.deltaTime
      if (event.type === 'timeSignature') meters.push({ ...event, tick })
      if (event.type === 'setTempo') tempos.push({ ...event, tick })
      if (event.type !== 'noteOn' || event.channel === 9 || !event.velocity) continue
      if (!groups.has(tick)) groups.set(tick, new Set())
      groups.get(tick).add(event.noteNumber)
    }
    end = Math.max(end, tick)
  }
  const starts = [...groups.keys()].sort((a, b) => a - b)
  if (!starts.length) throw new Error('コードの音符が見つかりません。')
  meters.sort((a, b) => a.tick - b.tick)
  const four = m => m.numerator === 4 && m.denominator === 4
  const pickup = meters.length > 1 && !four(meters[0]) && four(meters[1]) && meters[1].tick <= starts[0]
  if (meters.slice(pickup ? 1 : 0).some(m => !four(m))) {
    throw new Error('4/4 拍子のコード MIDI を選んでください。')
  }
  const tempo = tempos.sort((a, b) => a.tick - b.tick)[0]?.microsecondsPerBeat
  const bpm = tempo ? Math.round(6000000000 / tempo) / 100 : null
  // Round successive intervals, not absolute time. This corrects gradual
  // drift in time-aligned files without changing quantized beat positions.
  const chords = []
  let beat = 0
  for (const [i, tick] of starts.entries()) {
    const duration = ((starts[i + 1] ?? end) - tick) / ppq
    if (duration < 0.5 && i + 1 < starts.length) {
      throw new Error('1拍に複数の開始位置があります。拍に揃えたコード専用の MIDI を選んでください。')
    }
    chords.push([beat, chordName(groups.get(tick))])
    beat += Math.max(1, Math.round(duration))
  }
  if (beat > MAX_BARS * 4) throw new Error(`曲の長さが上限の ${MAX_BARS} 小節を超えています。`)
  const unknown = chords.filter(([, name]) => name === '?').length
  if (unknown === chords.length) throw new Error('和音を判定できません。コード専用の MIDI を選んでください。')
  return {
    chords, beats: beat, bpm, unknown,
    lead: Math.round(starts[0] / ppq),
    offset: Math.round((starts[0] - (pickup ? meters[1].tick : 0)) / ppq),
    tempoChanges: tempos.some(t => t.microsecondsPerBeat !== tempo),
    rounded: starts.some(tick => tick % ppq !== 0),
  }
}

export function midiSong(midi, title, offset, key = '') {
  if (!Number.isInteger(offset) || offset < 0 || offset + midi.beats > MAX_BARS * 4) {
    throw new Error('先頭の空き拍数が範囲外です。')
  }
  const view = chordView(key, { transpose: 0, capo: 0 })
  return {
    version: 1, title, key, artist: '', bpm: midi.bpm,
    score: {
      length: Math.ceil((midi.beats + offset) / 4),
      chords: midi.chords.map(([beat, name]) => [beat + offset, view.detected(name)]),
      autoSpelling: midi.chords.map(([beat]) => beat + offset),
      sections: [], lyrics: [],
    },
  }
}
