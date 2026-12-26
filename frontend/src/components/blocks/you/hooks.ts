"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { youApi, type Accessibility, type Profile, type ProfilePatch, type ProgressResult } from "@/lib/api-you";

/** Load and patch the reader's profile. `patch` is optimistic for accessibility toggles. */
export function useProfile() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(() => {
    setError(null);
    youApi
      .profile()
      .then(setProfile)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Couldn't load your profile."));
  }, []);

  useEffect(reload, [reload]);

  const patch = useCallback(async (p: ProfilePatch) => {
    setSaving(true);
    setProfile((cur) =>
      cur ? { ...cur, ...p, accessibility: { ...cur.accessibility, ...(p.accessibility ?? {}) } } as Profile : cur,
    );
    try {
      const next = await youApi.patchProfile(p);
      setProfile(next);
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
      reload();
      return null;
    } finally {
      setSaving(false);
    }
  }, [reload]);

  return { profile, error, saving, patch, reload, setProfile };
}

/**
 * G7 heartbeat for the reader: reports {book_id, position, seconds} every `everyMs` while the tab
 * is visible and the reader is active (reading or listening), and once on unmount.
 * Mount inside the Reader:  useReadingTracker(bookId, position, { active: true, onResult })
 */
export function useReadingTracker(
  bookId: string | null,
  position: number,
  opts: { active?: boolean; everyMs?: number; onResult?: (r: ProgressResult) => void } = {},
) {
  const { active = true, everyMs = 60_000, onResult } = opts;
  const pos = useRef(position);
  const since = useRef<number>(0);
  const lastInput = useRef<number>(0);
  const cb = useRef(onResult);
  useEffect(() => {
    cb.current = onResult;
    pos.current = position;
  }, [onResult, position]);

  useEffect(() => {
    lastInput.current = Date.now();
    const bump = () => (lastInput.current = Date.now());
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    window.addEventListener("wheel", bump, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
      window.removeEventListener("wheel", bump);
    };
  }, []);

  useEffect(() => {
    if (!bookId || !active) return;
    since.current = Date.now();
    const flush = () => {
      const now = Date.now();
      // Count time only while visible; cap idle gaps (no input for 5 min = not reading).
      const idle = now - lastInput.current > 5 * 60_000;
      const secs = document.visibilityState === "visible" && !idle ? (now - since.current) / 1000 : 0;
      since.current = now;
      youApi
        .progress(bookId, pos.current, Math.min(secs, 1800))
        .then((r) => cb.current?.(r))
        .catch(() => {});
    };
    const id = window.setInterval(flush, everyMs);
    const onHide = () => document.visibilityState === "hidden" && flush();
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, [bookId, active, everyMs]);

  // Page turns report the new position straight away (no extra seconds).
  useEffect(() => {
    if (!bookId) return;
    const t = window.setTimeout(() => {
      youApi.progress(bookId, position, 0).then((r) => cb.current?.(r)).catch(() => {});
    }, 1200);
    return () => window.clearTimeout(t);
  }, [bookId, position]);
}

/**
 * PE7: apply accessibility settings to <html>. Sets data attributes the global CSS can use
 * (`data-large-text` is already styled for .prose-book) and CSS variables:
 *   --a11y-scale, --a11y-line  (multipliers), data-contrast="high", data-motion="reduce", data-font="dyslexia".
 */
export function applyAccessibility(a: Accessibility | null | undefined) {
  if (typeof document === "undefined" || !a) return;
  const el = document.documentElement;
  el.dataset.largeText = String(a.large_text || a.text_scale >= 1.25);
  el.dataset.contrast = a.high_contrast ? "high" : "normal";
  el.dataset.motion = a.reduce_motion ? "reduce" : "auto";
  el.dataset.font = a.dyslexia_font ? "dyslexia" : "default";
  el.style.setProperty("--a11y-scale", String(a.text_scale));
  el.style.setProperty("--a11y-line", String(a.line_spacing));
}

export function useAccessibility(a: Accessibility | null | undefined) {
  useEffect(() => applyAccessibility(a), [a]);
}

/** Register /sw.js (PWA, offline commute pack, push). Safe to call more than once. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  } catch {
    return null;
  }
}

/** Tell the service worker which API base to use for offline caching and push clicks. */
export async function swReady(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await registerServiceWorker());
  if (!reg) return null;
  return navigator.serviceWorker.ready;
}

export function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}
