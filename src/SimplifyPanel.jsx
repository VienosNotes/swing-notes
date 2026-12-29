import React from 'react'
import PropTypes from 'prop-types'
import { normalize, parseChord } from './chord'
import { presets } from './simplify'

const choices = [
  ['bass', '分数コードのベースを省略'],
  ['tensions', 'テンション・add 音を省略'],
  ['seventh', '7・m7 を省略'],
  ['major7', 'maj7 を省略'],
  ['keepB7', 'B7 を残す'],
  ['easyMaj7', 'Cmaj7・Fmaj7 を残す'],
]

export default function SimplifyPanel({ settings, before, after, onChange }) {
  const { enabled, preset, custom, overrides } = settings
  const [source, setSource] = React.useState('')
  const [target, setTarget] = React.useState('')
  const from = normalize(source.trim())
  const to = normalize(target.trim())
  const valid = !!parseChord(from) && !!parseChord(to)
  const change = patch => onChange({ ...settings, ...patch })
  const without = name => overrides.filter(([key]) => key !== name)
  function add(e) {
    e.preventDefault()
    if (!valid) return
    change({ overrides: [...without(from), [from, to]] })
    setSource('')
    setTarget('')
  }
  return <section className="simplify">
    <div className="pair">
      <label><input type="checkbox" checked={enabled}
        onChange={e => change({ enabled: e.target.checked })} /> Simplify</label>
      <span aria-live="polite">{enabled ? before.length + ' → ' : ''}{after.length} 種類</span>
    </div>
    {enabled && <>
      <select aria-label="簡略化の方針" value={preset}
        onChange={e => change({ preset: e.target.value })}>
        <option value="beginner">Beginner · 種類を減らす</option>
        <option value="easy">Easy Fingering · 運指優先</option>
        <option value="custom">Custom · 個別に設定</option>
      </select>
      {preset === 'custom' ? <div className="simplify-rules">
        {choices.map(([key, label]) => <label key={key}>
          <input type="checkbox" checked={custom[key]} onChange={e =>
            change({ custom: { ...custom, [key]: e.target.checked } })} /> {label}
        </label>)}
        <div className="pair">
          <button onClick={() => change({ custom: presets.beginner })}>初心者向けに戻す</button>
          <button onClick={() => change({ custom: presets.easy })}>運指優先に戻す</button>
        </div>
      </div> : <small>{preset === 'beginner'
        ? 'B7 を残し、基本の三和音にまとめます。'
        : '7・m7 と Cmaj7・Fmaj7 を残します。'}</small>}
    </>}
    <details>
      <summary>使用コード</summary>
      {after.length ? <div className="shape-list">{after.map(name => <b key={name}>{name}</b>)}</div>
        : <small>コードを入力すると表示されます。</small>}
    </details>
    {enabled && <details>
      <summary>例外設定（全曲共通） {overrides.length} 件</summary>
      <small>移調・カポ後のコードを指定します。同じ名前を両方に入れるとそのまま残せます。</small>
      <form onSubmit={add}>
        <input aria-label="置換前" list="source-shapes" placeholder="B7" value={source}
          onChange={e => setSource(e.target.value)} />
        <datalist id="source-shapes">{before.map(s => <option key={s} value={s} />)}</datalist>
        <span>→</span>
        <input aria-label="置換後" placeholder="B7" value={target} onChange={e => setTarget(e.target.value)} />
        <button disabled={!valid}>{overrides.some(([s]) => s === from) ? '更新' : '登録'}</button>
      </form>
      {from && to && !valid && <small>コード名を確認してください。</small>}
      {overrides.map(([a, b]) => <div className="override" key={a}>
        <button onClick={() => { setSource(a); setTarget(b) }}>{a} → {b}</button>
        <button aria-label={a + ' の例外を削除'} onClick={() => change({ overrides: without(a) })}>削除</button>
      </div>)}
    </details>}
  </section>
}

SimplifyPanel.propTypes = {
  settings: PropTypes.shape({
    enabled: PropTypes.bool.isRequired, preset: PropTypes.string.isRequired,
    custom: PropTypes.object.isRequired, overrides: PropTypes.array.isRequired,
  }).isRequired,
  before: PropTypes.arrayOf(PropTypes.string).isRequired,
  after: PropTypes.arrayOf(PropTypes.string).isRequired,
  onChange: PropTypes.func.isRequired,
}
