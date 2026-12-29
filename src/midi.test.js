import 'fake-indexeddb/auto'
import { expect, test, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { writeMidi } from 'midi-file'
import { analyzeMidi, chordName, midiSong } from './midi'
import { validateSong } from './songStore'

// Synthetic held chord, with the third in a separate bass track.
function sample(beats, lead = 192) {
  const end = { deltaTime: 0, type: 'endOfTrack' }
  function notes(pitches) {
    return [
      ...pitches.map((noteNumber, i) => ({
        type: 'noteOn', noteNumber, velocity: 80, channel: 0, deltaTime: i ? 0 : lead,
      })),
      ...pitches.map((noteNumber, i) => ({
        type: 'noteOff', noteNumber, velocity: 0, channel: 0, deltaTime: i ? 0 : beats * 96,
      })), end,
    ]
  }
  return new Uint8Array(writeMidi({
    header: { format: 1, ticksPerBeat: 96 },
    tracks: [[
      { type: 'setTempo', deltaTime: 0, microsecondsPerBeat: 500000 },
      { type: 'timeSignature', deltaTime: 0, numerator: 2, denominator: 4 },
      { type: 'timeSignature', deltaTime: lead, numerator: 4, denominator: 4 }, end,
    ], notes([60, 64, 67]), notes([40])],
  }))
}

test('recognize chord shapes, adjust pickup and retain long songs through JSON', () => {
  expect(chordName([60, 63, 67, 70])).toBe('Cm7')
  expect(chordName([60])).toBe('?')
  const data = analyzeMidi(sample(795, 250))
  expect(data.offset).toBe(0)
  expect(data.rounded).toBe(true)
  expect(data.chords).toEqual([[0, 'C/E']])
  expect(midiSong(data, '', 0).score.length).toBe(199)
  const song = midiSong(data, '', 2)
  expect(song.score.length).toBe(200)
  expect(song.score.chords[0][0]).toBe(2)
  expect(validateSong(JSON.parse(JSON.stringify(song)))).toEqual(song)
  expect(() => analyzeMidi(sample(4).slice(0, -1))).toThrow()
  expect(() => analyzeMidi(sample(5000))).toThrow()
})

test('preview, cancel, import as new song, and confirm before truncation', async () => {
  document.body.innerHTML = '<div id="root"></div>'
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  await import('./App.fs')
  const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  const click = label => fireEvent.click(screen.getByText(label))
  await screen.findByLabelText('曲名')
  change('曲名', '既存の曲')
  await screen.findByText('保存済み')
  const preview = async () => {
    fireEvent.change(document.querySelector('input[accept*=".mid"]'), {
      target: { files: [{ name: '和音.mid', arrayBuffer: async () => sample(320).buffer }] },
    })
    await screen.findByText('MIDI の取り込み')
  }
  await preview()
  click('キャンセル')
  expect(screen.getByLabelText('曲名').value).toBe('既存の曲')
  await preview()
  change('原曲キー（任意）', 'C')
  change('先頭の空き（拍）', '4')
  click('新規曲として取り込む')
  await screen.findByText('和音')
  expect(screen.getByLabelText('曲の長さ').value).toBe('81')
  expect(screen.getByLabelText('BPM').value).toBe('120')
  expect(screen.getByTitle('第81小節のセクションを編集')).toBeTruthy()
  const chord = () => screen.getByTitle('第2小節 第1拍のコード').textContent
  expect(chord()).toBe('C/E')
  change('キー', 'C#')
  expect(chord()).toBe('B#/E')
  change('キー', 'C')
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  change('曲の長さ', '1')
  click('適用')
  expect(confirm).toHaveBeenCalledWith(expect.stringContaining('コード 1 件'))
  expect(screen.getByLabelText('曲の長さ').value).toBe('81')
  expect(chord()).toBe('C/E')
  change('曲の長さ', '1')
  click('適用')
  expect(chord()).not.toBe('C/E')
  confirm.mockRestore()
  await screen.findByText('保存済み')
  click('既存の曲')
  await waitFor(() => expect(screen.getByLabelText('曲名').value).toBe('既存の曲'))
}, 15000)
