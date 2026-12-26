"use client";

/** Small typed wrapper over localStorage. Only call from effects or event handlers. */

export type ReaderSpot = { chapter: number; page: number; position: number; at: number };

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export const local = {
  spot: (bookId: string) => read<ReaderSpot>(`bb:spot:${bookId}`),
  setSpot: (bookId: string, spot: ReaderSpot) => write(`bb:spot:${bookId}`, spot),
  get: <T,>(key: string, fallback: T): T => read<T>(`bb:${key}`) ?? fallback,
  set: (key: string, value: unknown) => write(`bb:${key}`, value),
};
