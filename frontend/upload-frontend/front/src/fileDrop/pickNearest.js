import { fileMatchesAccept } from './matchAccept.js'

export function isUsableRect(rect) {
  if(!rect) return false
  const width = rect.width != null ? rect.width : rect.right - rect.left
  const height = rect.height != null ? rect.height : rect.bottom - rect.top
  return width > 0 && height > 0
}

export function rectArea(rect) {
  const width = rect.width != null ? rect.width : rect.right - rect.left
  const height = rect.height != null ? rect.height : rect.bottom - rect.top
  return Math.max(0, width) * Math.max(0, height)
}

// 0 when the point is inside the rect, otherwise the distance to the nearest edge.
export function distanceToRect(x, y, rect) {
  const dx = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0
  const dy = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0
  return Math.hypot(dx, dy)
}

function isBetter(next, current) {
  if(next.distance !== current.distance) return next.distance < current.distance
  if(next.area !== current.area) return next.area < current.area
  return (next.candidate.order || 0) > (current.candidate.order || 0)
}

export function pickNearest(candidates, x, y) {
  let best = null
  for(const candidate of candidates) {
    if(!isUsableRect(candidate.rect)) continue
    const ranked = {
      candidate,
      distance: distanceToRect(x, y, candidate.rect),
      area: rectArea(candidate.rect)
    }
    if(!best || isBetter(ranked, best)) best = ranked
  }
  return best ? best.candidate : null
}

// Disabled controls and empty boxes never receive a drop.
// When a file is known, only controls that accept it compete, then the nearest wins.
export function chooseTarget(entries, x, y, file) {
  const eligible = []
  for(const entry of entries) {
    if(entry.disabled) continue
    if(!isUsableRect(entry.rect)) continue
    if(file && !fileMatchesAccept(file, entry.accept || '')) continue
    eligible.push(entry)
  }
  return pickNearest(eligible, x, y)
}
