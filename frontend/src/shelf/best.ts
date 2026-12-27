/** The books the app leads with: the richest experience first (improvements 30). */
export const BEST = [
  { title: "Pride and Prejudice", author: "Jane Austen", gid: 1342 },
  { title: "Alice's Adventures in Wonderland", author: "Lewis Carroll", gid: 11 },
  { title: "Macbeth", author: "William Shakespeare", gid: 1533 },
] as const;

const key = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
export const sameTitle = (a: string, b: string) => key(a) === key(b);

/** Place in the curated order; books not on it come after, in the order they were. */
export const bestRank = (title: string) => {
  const i = BEST.findIndex((b) => sameTitle(b.title, title));
  return i < 0 ? BEST.length : i;
};
