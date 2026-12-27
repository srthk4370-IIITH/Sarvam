/**
 * Character colours (Living Book pass, Sid). Every person gets one colour for the whole book: their
 * name in the text, their label in the margin while they speak, their chip in the dock. Stable per
 * name (a small hash), six hues defined per reading mode in index.css (--who-0 … --who-5).
 * The narrator has no colour: narration is the book's own voice.
 */
const NARRATOR = /^(narrator|the narrator)$/i;

// people in the order the Book Brain met them: the first six get six different colours
const seeded = new Map<string, number>();
export function seedWho(names: string[]) {
  names.forEach((n) => {
    const k = n.toLowerCase().trim();
    if (!seeded.has(k)) seeded.set(k, seeded.size % 6);
  });
}

export function whoIndex(name: string): number {
  const hit = seeded.get(name.toLowerCase().trim());
  if (hit != null) return hit;
  const key = name.toLowerCase().trim(); // titles kept: Mr. and Mrs. Bennet are two people
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 6;
}

/** CSS colour for a person, or null for the narrator. */
export function whoColor(name: string | null | undefined): string | null {
  if (!name || NARRATOR.test(name)) return null;
  return `var(--who-${whoIndex(name)})`;
}
