// Accept strings follow the file input: ".ged", "image/jpeg", "image/*", comma separated.

export function parseAccept(accept) {
  if(!accept) return []
  return String(accept)
    .split(',')
    .map(part => part.trim().toLowerCase())
    .filter(Boolean)
}

function nameMatchesExtension(name, rule) {
  return String(name || '').toLowerCase().endsWith(rule)
}

function typeMatchesMime(type, rule) {
  const mime = String(type || '').toLowerCase()
  if(!mime) return false
  if(rule.endsWith('/*')) return mime.startsWith(rule.slice(0, -1))
  return mime === rule
}

export function fileMatchesAccept(file, accept) {
  const rules = parseAccept(accept)
  if(rules.length === 0) return true
  const name = file && file.name
  const type = file && file.type
  return rules.some(rule => {
    if(rule.startsWith('.')) return nameMatchesExtension(name, rule)
    return typeMatchesMime(type, rule)
  })
}

// While dragging, the browser often exposes only a mime type, and sometimes none.
// An extension rule stays a candidate until drop, when the real file name is known.
export function dragItemMayMatch(item, accept) {
  const rules = parseAccept(accept)
  if(rules.length === 0) return true
  const type = String(item && item.type || '').toLowerCase()
  if(!type) return true
  return rules.some(rule => {
    if(rule.startsWith('.')) return true
    return typeMatchesMime(type, rule)
  })
}
