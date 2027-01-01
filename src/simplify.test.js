import 'fake-indexeddb/auto'
import { expect, test, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { parseChord } from './chord'
import { chordView } from './chordView'
import { chordSummary, defaults, simplifyChord } from './simplify'
import { connect } from './songStore'

const beginner = { ...defaults, enabled: true }
const easy = { ...beginner, preset: 'easy' }

test('parse root, quality, seventh, tensions and bass without losing the suffix', () => {
  expect(parseChord('F♯m7(♭9,#11)/C♯')).toMatchObject({
    root: 'F#', quality: 'minor', seventh: 'minor', tensions: ['b9', '#11'],
    bass: 'C#', suffix: 'm7(♭9,#11)',
  })
  expect(parseChord('CmMaj7')).toMatchObject({ quality: 'minor', seventh: 'major' })
  expect(parseChord('Am7b5').quality).toBe('halfDiminished')
  expect(parseChord('C6/9/E')).toMatchObject({ seventh: null, tensions: ['9'], bass: 'E' })
  expect(parseChord('Cadd9').seventh).toBeNull()
  for (const raw of ['Bridge', 'Cメロ', 'N.C.', 'C7(', '休み', '?']) {
    expect(parseChord(raw)).toBeNull()
    expect(simplifyChord(raw, beginner)).toBe(raw)
  }
})

test('presets protect chord quality and allow personal exceptions to override defaults', () => {
  for (const text of ['B7', 'Am7b5', 'Fdim7', 'Caug', 'Gsus4', 'Asus2', 'G7sus4']) {
    expect(simplifyChord(text, beginner)).toBe(text)
  }
  const shapes = ['Cmaj7/E', 'Fmaj7', 'Dmaj7', 'Am9', 'G13', 'Cadd9', 'E7(#9)']
  expect(shapes.map(c => simplifyChord(c, beginner))).toEqual(['C', 'F', 'D', 'Am', 'G', 'C', 'E'])
  expect(shapes.map(c => simplifyChord(c, easy))).toEqual(['Cmaj7', 'Fmaj7', 'D', 'Am7', 'G7', 'C', 'E7'])
  const personal = { ...beginner, overrides: [['B7', 'B'], ['C/E', 'C/E'], ['B', 'Bm']] }
  expect(simplifyChord('B7', personal)).toBe('B')
  expect(simplifyChord('C/E', personal)).toBe('C/E')
  expect(simplifyChord('A7/E', { ...easy, preset: 'custom',
    custom: { ...easy.custom, bass: false, seventh: true } })).toBe('A/E')
})

test('count distinct shapes after capo and transpose, excluding annotations', () => {
  const score = { chords: [[0, 'A7'], [1, 'A7'], [2, 'G#m7/B'], [3, 'G#m'], [4, 'N.C.']] }
  const view = chordView('A', { transpose: 4, capo: 2 })
  const counts = chordSummary(score, view, beginner)
  expect(counts.before).toEqual(['B7', 'A#m7/C#', 'A#m'])
  expect(counts.after).toEqual(['B7', 'A#m'])
  expect(counts.sheet.show('A7')).toBe('B7')
})

test('simplify only the sheet, persist personal rules and edit the full transposed chord', async () => {
  const store = await connect()
  const song = { version: 1, title: 'Test', artist: '', key: 'C', bpm: null,
    score: { length: 1, chords: [[0, 'Cmaj7/E'], [1, 'C']], autoSpelling: [0], sections: [], lyrics: [] } }
  await store.write('test', 0, song)
  await store.writeView('test', { transpose: 2, capo: 0 })
  async function mount() {
    document.body.innerHTML = '<div id="root"></div>'
    await import('./App.fs')
    await screen.findByLabelText('Simplify')
    await waitFor(() => expect(document.querySelector('.sheet').hasAttribute('inert')).toBe(false))
  }
  const beat = () => screen.getByTitle('第1小節 第1拍のコード')
  const field = label => screen.getByLabelText(label)
  const change = (label, value) => fireEvent.change(field(label), { target: { value } })
  await mount()
  expect(beat().textContent).toBe('Dmaj7/F#')
  fireEvent.click(field('Simplify'))
  expect(screen.getByText('2 → 1 種類')).toBeTruthy()
  expect(beat().textContent).toBe('D')
  change('簡略化の方針', 'custom')
  fireEvent.click(field('maj7 を省略'))
  expect(beat().textContent).toBe('Dmaj7')
  change('置換前', 'Dmaj7/F#')
  change('置換後', 'D7')
  fireEvent.click(screen.getByText('登録'))
  expect(beat().textContent).toBe('D7')
  fireEvent.click(screen.getByText('演奏モード'))
  expect(screen.getByRole('main').textContent).toBe('D7D')
  fireEvent.click(screen.getByText('編集に戻る'))
  expect((await store.load()).active.revision).toBe(1)
  fireEvent.click(beat())
  const input = await waitFor(() => {
    const editor = beat().querySelector('input')
    expect(editor).toBeTruthy()
    return editor
  })
  expect(input.value).toBe('Dmaj7/F#')
  fireEvent.keyDown(input, { key: 'Enter' })
  await waitFor(() => expect(beat().querySelector('input')).toBeNull())
  await screen.findByText('保存済み')
  expect((await store.load()).active.song.score.chords).toEqual(song.score.chords)
  vi.resetModules()
  await mount()
  expect(beat().textContent).toBe('D7')
  fireEvent.click(beat())
  await waitFor(() => expect(beat().querySelector('input')?.value).toBe('Dmaj7/F#'))
  fireEvent.keyDown(beat().querySelector('input'), { key: 'Escape' })
  await waitFor(() => expect(beat().querySelector('input')).toBeNull())
  await screen.findByText('保存済み')
  fireEvent.click(field('Dmaj7/F# の例外を削除'))
  await waitFor(() => expect(beat().textContent).toBe('Dmaj7'))
  fireEvent.click(field('Simplify'))
  await waitFor(() => expect(beat().textContent).toBe('Dmaj7/F#'))
  fireEvent.click(screen.getByText('＋ 新規'))
  await waitFor(() => expect(field('曲名').value).toBe(''))
  store.close()
}, 15000)
