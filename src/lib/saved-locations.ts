/**
 * The admin's saved game locations: every venue already entered on a game,
 * to pick from instead of retyping. Pure, so the rules are testable.
 */

/** Trim and collapse whitespace; "" for nothing. */
export const cleanLocation = (raw: string | null | undefined) => (raw ?? '').replace(/\s+/g, ' ').trim();

/** Comparison key: case, quotes, hyphens and commas don't make a new place. */
export const locationKey = (raw: string | null | undefined) =>
  cleanLocation(raw).toLowerCase().replace(/["'״׳`]/g, '').replace(/[-–,]/g, ' ').replace(/\s+/g, ' ').trim();

const isPlaceholder = (key: string) => key === '' || key === 'tbd';

/**
 * Distinct locations, most used first (then alphabetical). Spellings that
 * differ only in spacing/case/punctuation count as one place, shown in its
 * most used spelling. Empty and "TBD" are dropped.
 */
export function savedLocations(rows: { location: string | null | undefined }[]): string[] {
  const byKey = new Map<string, { count: number; spellings: Map<string, number> }>();
  for (const r of rows) {
    const text = cleanLocation(r.location);
    const key = locationKey(text);
    if (isPlaceholder(key)) continue;
    const entry = byKey.get(key) ?? { count: 0, spellings: new Map<string, number>() };
    entry.count++;
    entry.spellings.set(text, (entry.spellings.get(text) ?? 0) + 1);
    byKey.set(key, entry);
  }
  return [...byKey.values()]
    .map(({ count, spellings }) => ({
      count,
      text: [...spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'he'))[0][0],
    }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'he'))
    .map((l) => l.text);
}

/** The saved locations matching what's typed (anywhere in the text). */
export function filterLocations(options: string[], query: string): string[] {
  const q = locationKey(query);
  if (!q) return options;
  return options.filter((o) => locationKey(o).includes(q));
}

/** The list plus a just-saved location, if it's a new place (else unchanged). */
export function withLocation(options: string[], saved: string | null | undefined): string[] {
  const text = cleanLocation(saved);
  const key = locationKey(text);
  if (isPlaceholder(key) || options.some((o) => locationKey(o) === key)) return options;
  return [...options, text];
}
