import 'fake-indexeddb/auto'
import { test, expect, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { connect, validateSong } from './songStore'

const field = label => screen.getByLabelText(label)
const change = (input, value) => fireEvent.change(input, { target: { value } })
const click = name => fireEvent.click(screen.getByText(name))
const beat = lane => screen.getByTitle('第2小節 第2拍の' + lane)
const saved = () => screen.findByText('保存済み')

async function mount() {
  document.body.innerHTML = '<div id="root"></div>'
  await import('./App.fs')
  await screen.findByLabelText('曲名')
}

test('switch songs, reopen after reload, and recover an unfinished edit', async () => {
  await mount()
  change(field('曲名'), '練習用')
  change(field('アーティスト'), 'Artist')
  change(field('キー'), 'F#m')
  change(field('BPM'), '107.5')
  for (const [lane, text] of [['コード', 'Am'], ['歌詞', 'あ']]) {
    fireEvent.click(beat(lane))
    const input = beat(lane).querySelector('input')
    change(input, text)
    fireEvent.keyDown(input, { key: 'Enter' })
  }
  fireEvent.click(screen.getByTitle('第2小節のセクションを編集'))
  change(field('セクション名'), 'Intro')
  change(field(/先頭の余白/), '2')
  click('追加')
  change(field('曲の長さ'), '12')
  click('適用')
  click('曲を保存')
  await saved()
  click('＋ 新規')
  await screen.findByText('新しい曲')
  expect(field('曲名').value).toBe('')
  expect(field('BPM').value).toBe('')
  expect(beat('歌詞').textContent).toBe('')
  change(field('曲名'), '別の曲')
  await saved()
  click('練習用')
  await screen.findByText('Intro')
  expect(field('曲の長さ').value).toBe('12')
  expect(field('アーティスト').value).toBe('Artist')
  expect(field('キー').value).toBe('F#m')
  expect(field('BPM').value).toBe('107.5')
  expect(beat('コード').textContent).toBe('Am')
  expect(beat('歌詞').textContent).toBe('あ')
  click('Intro')
  expect(field(/先頭の余白/).value).toBe('2')
  click('キャンセル')
  fireEvent.click(beat('歌詞'))
  change(beat('歌詞').querySelector('input'), '途中')
  await saved()

  vi.resetModules()
  await mount()
  expect(field('曲名').value).toBe('練習用')
  const draft = beat('歌詞').querySelector('input')
  expect(draft.value).toBe('途中')
  fireEvent.keyDown(draft, { key: 'Escape' })
  expect(beat('歌詞').textContent).toBe('あ')
  await saved()
  let exported
  const url = URL.createObjectURL
  const revoke = URL.revokeObjectURL
  URL.createObjectURL = blob => { exported = blob; return 'blob:example' }
  URL.revokeObjectURL = () => {}
  const link = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  click('JSON 出力')
  expect(link).toHaveBeenCalledOnce()
  link.mockRestore()
  const contents = await new Promise(resolve => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.readAsText(exported)
  })
  URL.createObjectURL = url
  URL.revokeObjectURL = revoke
  const exportedSong = validateSong(JSON.parse(contents))
  expect(exportedSong.score.chords).toEqual([[5, 'Am']])
  expect(exportedSong.score.lyrics).toEqual([[5, 'あ', 0]])
  expect(exportedSong.score.sections[0].padding).toBe(2)
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  click('この曲を削除')
  await waitFor(() => expect(field('曲名').value).toBe('別の曲'))
  confirm.mockRestore()
  expect(screen.queryByText('練習用')).toBeNull()
  const importFile = text => fireEvent.change(document.querySelector('input[accept*="json"]'), {
    target: { files: [{ text: async () => text }] },
  })
  importFile('{}')
  await screen.findByRole('alert')
  expect(field('曲名').value).toBe('別の曲')
  importFile(contents)
  await screen.findByText('Intro')
  await saved()
  expect(screen.getByText('別の曲')).toBeTruthy()
  expect(field('曲名').value).toBe('練習用')
  expect(field('BPM').value).toBe('107.5')
}, 15000)

test('reject invalid imports and concurrent overwrites', async () => {
  const store = await connect()
  const song = { version: 1, title: '', artist: '', key: '', bpm: null,
    score: { length: 1, chords: [[0, 'C']], lyrics: [[1, 'a', 2]], sections: [] } }
  expect(validateSong(JSON.parse(JSON.stringify(song)))).toEqual(song)
  expect(() => validateSong({ ...song, version: 2 })).toThrow()
  expect(() => validateSong({ ...song, score: { ...song.score, length: 0 } })).toThrow()
  await store.write('conflict', 0, song)
  await expect(store.write('conflict', 0, song)).rejects.toThrow('別のタブ')
  store.close()
})
