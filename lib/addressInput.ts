/** Whether typed text looks like a full street address: a street word and a house number */
export function isValidAddress(addr: string, allowUs = false): boolean {
  const trimmed = addr.trim()
  if (trimmed.length < 8) return false
  if (!/\d+/.test(trimmed)) return false
  // Swiss addresses put the house number after the street ("Bahnhofstrasse 1"),
  // so require a street word followed by a number (unicode letters for ü/é/etc.)
  if (/[A-Za-zÀ-ÖØ-öø-ÿ]{3,}\.?\s*\d+/.test(trimmed)) return true
  // US addresses lead with the number ("350 5th Ave", "1600 Pennsylvania Ave"),
  // often with a one-letter direction before the street ("200 W Washington St")
  return allowUs && /^\d+[A-Za-z]?\s+(?:[NSEW]\.?\s+)?\S{2,}/i.test(trimmed)
}
