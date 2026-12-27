import { test, expect } from 'vitest'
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
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value } })
    fireEvent.keyDown(input, { key: 'Enter' })
  }

  fireEvent.click(thirdBar)
  const name = screen.getByLabelText('セクション名')
  fireEvent.change(name, { target: { value: 'サビ' } })
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '1' } })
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
})
