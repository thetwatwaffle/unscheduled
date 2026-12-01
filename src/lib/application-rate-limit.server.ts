// Best-effort abuse protection per Worker instance; no application answers are retained.
const attempts = new Map<string, { count: number; expires: number }>()
export function allowApplicationRequest(address: string, now = Date.now()) {
  for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key)
  const current = attempts.get(address)
  if (current && current.count >= 10) return false
  if (current) current.count += 1
  else attempts.set(address, { count: 1, expires: now + 10 * 60 * 1000 })
  return true
}