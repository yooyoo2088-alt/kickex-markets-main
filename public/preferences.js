// Embedded browsers may deny access to localStorage entirely.
const current = new Map()
export function preference(key) {
  if (current.has(key)) return current.get(key)
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}
export function savePreference(key, value) {
  current.set(key, value)
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Keep preferences for the current page session when persistence is unavailable.
  }
}
