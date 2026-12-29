// Keep the spelling and suffix for round trips. Numeric pitch classes are
// derived only when needed, and are never written back to the song.
const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
export const normalize = s => s.replaceAll('♯', '#').replaceAll('♭', 'b')
export const pitch = note => (natural[note[0]] + (note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0) + 12) % 12

const symbol = /^(\s*)([A-G][#b♯♭]?)(\S*?)(?:\/([A-G][#b♯♭]?))?(\s*)$/
const head = /^(min|m(?!aj)|-|dim|°|aug|\+|ø)?(maj|Maj|M|Δ)?(6\/9|13|11|9|7|6|5)?/
const qualities = {
  m: 'minor', min: 'minor', '-': 'minor', dim: 'diminished', '°': 'diminished',
  aug: 'augmented', '+': 'augmented', ø: 'halfDiminished',
}

export function parseChord(text) {
  const match = symbol.exec(text)
  if (!match) return null
  const [, before, root, suffix, bass, after] = match
  const body = normalize(suffix)
  const [prefix, kind = '', major = '', extension = ''] = head.exec(body)
  let quality = qualities[kind] ?? 'major'
  if (extension === '5' && !kind && !major) quality = 'power'
  const seventh = ['7', '9', '11', '13'].includes(extension) || kind === 'ø' || major === 'Δ'
    ? major ? 'major' : quality === 'diminished' ? 'diminished' : 'minor'
    : null
  const tensions = []
  if (extension === '6/9') tensions.push('9')
  if (['9', '11', '13'].includes(extension)) tensions.push(extension)
  const modifiers = []
  const token = /sus[24]?|add[#b]?(?:13|11|9|[246])|(?:omit|no)[35]|alt|[#b](?:13|11|9|5)|13|11|9|[(),]/y
  let grouped = false
  let needsNote = false
  for (let i = prefix.length; i < body.length;) {
    token.lastIndex = i
    const part = token.exec(body)?.[0]
    if (!part) return null
    i += part.length
    if (part === '(' || part === ',') {
      if (needsNote || (part === '(' ? grouped : !grouped)) return null
      grouped = needsNote = true
    } else if (part === ')') {
      if (!grouped || needsNote) return null
      grouped = false
    } else {
      needsNote = false
      if (part.startsWith('sus')) quality = part === 'sus2' ? 'sus2' : 'sus4'
      if (part === 'b5' && quality === 'minor' && seventh === 'minor') quality = 'halfDiminished'
      if (part.startsWith('add') || /(?:9|11|13)$/.test(part)) tensions.push(part)
      else modifiers.push(part)
    }
  }
  if (grouped) return null
  return {
    root: normalize(root), bass: bass ? normalize(bass) : null, suffix,
    quality, seventh, tensions, modifiers, extension, before, after,
  }
}
