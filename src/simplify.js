import { normalize, parseChord } from './chord.js'

export const presets = {
  beginner: { bass: true, tensions: true, seventh: true, major7: true, easyMaj7: false, keepB7: true },
  easy: { bass: true, tensions: true, seventh: false, major7: true, easyMaj7: true, keepB7: true },
}

export const defaults = { enabled: false, preset: 'beginner', custom: presets.easy, overrides: [] }

export function simplifyChord(text, settings) {
  if (!settings.enabled) return text
  const c = parseChord(text)
  if (!c) return text
  const rule = presets[settings.preset] ?? settings.custom
  const input = normalize(text.trim())
  const override = settings.overrides.find(([from]) => from === input)
  if (override) return override[1]

  const bass = !rule.bass && c.bass ? '/' + c.bass : ''
  let suffix = c.suffix
  // Preserve altered fifths, diminished/augmented and suspended shapes.
  // Simplifying their quality would change the underlying harmony.
  if (['major', 'minor'].includes(c.quality) && !c.modifiers.length) {
    const minor = c.quality === 'minor' ? 'm' : ''
    const keepTensions = c.tensions.length && !rule.tensions
    if (!keepTensions && c.seventh) {
      const major = c.seventh === 'major'
      const exception = !minor && (major
        ? rule.easyMaj7 && ['C', 'F'].includes(c.root)
        : rule.keepB7 && c.root === 'B')
      if (!exception && (major ? rule.major7 : rule.seventh)) suffix = minor
      else if (c.tensions.length) suffix = minor + (major ? 'maj7' : '7')
    } else if (!keepTensions && c.tensions.length) {
      suffix = minor + (c.extension.startsWith('6') ? '6' : '')
    }
  }
  return c.root + suffix + bass
}

// The reducer continues to use the full transposed chord. Only the sheet
// and the list of shapes share this projection.
export function chordSummary(score, view, settings) {
  const automatic = new Set(score?.autoSpelling)
  const conversions = new Map()
  for (const [beat, text] of score?.chords ?? []) {
    const shape = automatic.has(beat) ? view.detected(text) : view.show(text)
    if (!conversions.has(shape) && parseChord(shape)) {
      conversions.set(shape, simplifyChord(shape, settings))
    }
  }
  const unique = strings => [...new Set(Array.from(strings, s => normalize(s.trim())))]
  const project = text => conversions.get(text) ?? text
  return {
    before: unique(conversions.keys()),
    after: unique(conversions.values()),
    sheet: {
      ...view,
      show: text => project(view.show(text)),
      detected: text => project(view.detected(text)),
    },
  }
}
