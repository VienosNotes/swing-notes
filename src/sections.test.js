import { test, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { fireEvent, screen } from '@testing-library/react'

test('edit sections without moving an existing chord', async () => {
  const root = document.createElement('div')
  root.id = 'root'
  document.body.append(root)
  await import('./App.fs')
  const thirdBar = await screen.findByTitle('第3小節のセクションを編集')
  const beat = lane => screen.getByTitle(`第3小節 第1拍の${lane}`)
  for (const [lane, value] of [['コード', 'Am'], ['歌詞', 'あ']]) {
    fireEvent.click(beat(lane))
    const input = beat(lane).querySelector('input')
    fireEvent.change(input, { target: { value } })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(document.activeElement).toBe(input)
    fireEvent.click(input)
    expect(input.value).toBe(value)
    fireEvent.keyDown(input, { key: 'Enter' })
  }

  const length = screen.getByLabelText('曲の長さ')
  expect(length.value).toBe('3')
  fireEvent.change(length, { target: { value: '8' } })
  fireEvent.click(screen.getByText('適用'))
  fireEvent.click(thirdBar)
  expect(screen.getByLabelText('曲の長さ').disabled).toBe(true)
  const name = screen.getByLabelText('セクション名')
  fireEvent.change(name, { target: { value: 'サビ' } })
  fireEvent.change(screen.getByLabelText(/先頭の余白/), { target: { value: '1' } })
  fireEvent.click(screen.getByText('追加'))
  expect(screen.getByText('#3')).toBeTruthy()
  expect(screen.getByText('#6')).toBeTruthy()
  fireEvent.click(screen.getByText('サビ'))
  fireEvent.change(screen.getByLabelText('セクション名'), { target: { value: 'Bメロ' } })
  fireEvent.click(screen.getByText('保存'))
  fireEvent.click(screen.getByText('Bメロ'))
  fireEvent.click(screen.getByText('セクションを削除'))
  expect(screen.queryByText('#3')).toBeNull()
  expect(screen.getByText('#5')).toBeTruthy()
  expect(beat('コード').textContent).toBe('Am')
  expect(beat('歌詞').textContent).toBe('あ')
  expect(screen.getByLabelText('曲の長さ').value).toBe('8')
  expect(screen.getByLabelText('曲の長さ').disabled).toBe(false)
  await screen.findByText('保存済み')
})
