const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
const sharps = 'C C# D D# E F F# G G# A A# B'.split(' ')
const flats = 'C Db D Eb E F Gb G Ab A Bb B'.split(' ')
const majorKeys = 'C Db D Eb E F F# G Ab A Bb B'.split(' ')
const minorKeys = 'C C# D Eb E F F# G G# A Bb B'.split(' ')
const mod = n => ((n % 12) + 12) % 12
const normalize = s => s.replaceAll('♯', '#').replaceAll('♭', 'b')
const pitch = note => mod(natural[note[0]] + (note[1] === '#' ? 1 : note[1] === 'b' ? -1 : 0))

export function parseKey(value) {
  const match = /^([A-Ga-g])([#b]?)\s*(M|maj(?:or)?|m|min(?:or)?)?$/.exec(normalize(value.trim()))
  if (!match) return null
  return { tonic: match[1].toUpperCase() + match[2], minor: ['m', 'min', 'minor'].includes(match[3]) }
}

function shiftKey(key, steps) {
  if (!key || mod(steps) === 0) return key
  const pc = mod(pitch(key.tonic) + steps)
  let tonic = (key.minor ? minorKeys : majorKeys)[pc]
  if (key.tonic.includes('b') && !key.minor && pc === 6) tonic = 'Gb'
  if (key.tonic.includes('#') && key.minor && pc === 3) tonic = 'D#'
  return { tonic, minor: key.minor }
}

function spellings(key) {
  if (!key) return majorKeys
  const letters = 'CDEFGAB'
  const first = letters.indexOf(key.tonic[0])
  const scale = key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]
  const useFlats = key.tonic.includes('b') ||
    (!key.tonic.includes('#') && (key.minor ? 'DGCF'.includes(key.tonic) : key.tonic === 'F'))
  const names = [...(useFlats ? flats : sharps)]
  // Diatonic notes take priority over the chromatic fallback (E# in F#, Cb in Gb).
  scale.forEach((interval, i) => {
    const letter = letters[(first + i) % 7]
    const pc = mod(pitch(key.tonic) + interval)
    const delta = mod(pc - natural[letter])
    if (delta === 0 || delta === 1 || delta === 11) {
      names[pc] = letter + (delta === 0 ? '' : delta === 1 ? '#' : 'b')
    }
  })
  return names
}

// Match the entire symbol so free text such as "Bridge" stays intact.
const symbol = /^(\s*)([A-G][#b♯♭]?)((?:maj|min|dim|aug|sus|add|omit|alt|no|m|M|Δ|ø|°|[+(),-]|6\/9|[#b♯♭]?\d)*)(?:\/([A-G][#b♯♭]?))?(\s*)$/

function transform(text, steps, names) {
  const match = symbol.exec(text)
  if (!match) return text
  const [, before, root, suffix, bass, after] = match
  const move = note => names[mod(pitch(normalize(note)) + steps)]
  return before + move(root) + suffix + (bass ? '/' + move(bass) : '') + after
}

export function chordView(value, { transpose, capo }) {
  const key = parseKey(value)
  const shift = transpose - capo
  const form = shiftKey(key, shift)
  const output = spellings(form)
  const source = spellings(key)
  const label = k => k ? k.tonic + (k.minor ? 'm' : '') : '—'
  const unchanged = mod(shift) === 0
  const show = text => unchanged ? text : transform(text, shift, output)
  return {
    sounding: label(shiftKey(key, transpose)),
    form: label(form),
    show,
    detected: text => key ? transform(text, shift, output) : show(text),
    original: text => unchanged ? text : transform(text, -shift, source),
  }
}
