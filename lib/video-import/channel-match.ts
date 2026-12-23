/**
 * Decides whether a video's YouTube channel belongs to the channel a saved
 * page was for, so the Video Library only flags videos that really come from
 * someone else.
 *
 * An artist's videos often sit on more than one YouTube channel: "Falz" and
 * "FalzVEVO", "Mr Eazi" and "MrEaziVEVO", "Burna Boy" and "BurnaBoyOfficial".
 * YouTube shows them all on the artist's channel page, so a saved page mixes
 * them. Comparing the raw names flagged every VEVO video as "unrelated", and
 * "Delete Unrelated" then removed most of an artist's videos.
 *
 * Names are compared after removing case, spaces, punctuation and endings
 * such as VEVO, Official, TV and Music.
 */

/** Words channels add to the artist's name. Removed from the end, repeatedly. */
const CHANNEL_SUFFIXES = ["vevo", "official", "officialchannel", "channel", "tv", "music", "musictv", "records", "hq", "topic"]

export function normalizeChannelName(name: string): string {
  let value = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // é -> e
    .toLowerCase()
    .replace(/\s*-\s*topic$/, "") // "Falz - Topic" (YouTube's auto-generated music channels)
    .replace(/[^a-z0-9]/g, "")

  let previous: string
  do {
    previous = value
    for (const suffix of CHANNEL_SUFFIXES) {
      if (value.length > suffix.length + 1 && value.endsWith(suffix)) {
        value = value.slice(0, -suffix.length)
      }
    }
  } while (value !== previous)

  return value
}

/** "Fireboy DML - YouTube" or "Fireboy DML (YouTube)" -> "Fireboy DML" (saved-page titles). */
export function cleanChannelLabel(name: string): string {
  return name
    .replace(/\s*[-–—|_]\s*youtube\s*$/i, "")
    .replace(/\s*\(youtube\)\s*$/i, "")
    .trim()
}

/**
 * Merges channel names that are the same artist ("Fireboy DML",
 * "FireboyDMLVEVO", "Fireboy DML - YouTube") into one, so an artist's videos
 * land in one Seidou Social channel. Returns a map from each original name to
 * the name to use. The kept name is the plainest one: no VEVO/Official/...
 * ending, written with spaces, then the most common.
 */
export function mergeSameChannelNames(names: string[]): Map<string, string> {
  const counts = new Map<string, number>()
  for (const name of names) {
    const label = cleanChannelLabel(name)
    if (label) counts.set(label, (counts.get(label) ?? 0) + 1)
  }

  const groups = new Map<string, string[]>()
  for (const label of counts.keys()) {
    const key = normalizeChannelName(label)
    groups.set(key, [...(groups.get(key) ?? []), label])
  }

  const plainest = new Map<string, string>()
  for (const [key, labels] of groups) {
    const score = (label: string) => [
      label.toLowerCase().replace(/[^a-z0-9]/g, "") === key ? 0 : 1, // no VEVO/Official ending
      /\s/.test(label) ? 0 : 1, // "Fireboy DML" over "FireboyDML"
      -(counts.get(label) ?? 0),
    ]
    const best = [...labels].sort((a, b) => {
      const [x, y] = [score(a), score(b)]
      return x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || a.localeCompare(b)
    })[0]
    plainest.set(key, best)
  }

  const result = new Map<string, string>()
  for (const name of names) {
    const label = cleanChannelLabel(name)
    result.set(name, label ? plainest.get(normalizeChannelName(label)) ?? label : name)
  }
  return result
}

/**
 * True when `actual` (the video's channel) is the same artist as `expected`
 * (the channel the page was saved for). An empty or "Unknown Channel"
 * expectation matches everything, as before.
 */
export function isSameChannel(expected: string, actual: string): boolean {
  if (!expected.trim() || expected.trim().toLowerCase() === "unknown channel") return true
  const a = normalizeChannelName(actual)
  const e = normalizeChannelName(expected)
  if (!a || !e) return true
  return a.includes(e) || e.includes(a)
}
