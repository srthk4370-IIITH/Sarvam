import { API } from "@/lib/api";
import { ApiError } from "@/lib/api";
import { announceNoted } from "@/lib/api-memory";
import { call, identityHeaders, send } from "@/lib/api-you";

/** FY1 For-you feed, CR1 characters remember you, V2 call a character. */
type Base = { id: string; book_id: string | null; book_title: string | null; at: number };
export type FeedItem = Base &
  (
    | { kind: "character_post"; character: string; text: string; chapter: number; position: number }
    | { kind: "quote_of_day"; text: string; position: number; chapter: number; chapter_title?: string }
    | { kind: "pin_answered"; question: string; position: number; answer_position: number }
    | { kind: "pin_waiting"; question: string; position: number }
    | { kind: "envelope_sealed"; question: string; guess: string; position: number }
    | { kind: "envelope_opened"; question: string; guess: string; outcome: string; correct: boolean; closeness: number }
    | { kind: "recall"; item_id: string; question: string; chapter: number; why: string | null }
    | { kind: "episode"; available: boolean; can_make: boolean; script: string | null; books: Record<string, number> }
    | { kind: "goal"; minutes: number; goal_minutes: number; goal_met: boolean; progress: number }
    | { kind: "streak"; current: number; best: number; today_done: boolean; minutes_needed_today: number; freezes: number }
  );

export type Memory = { id: string; at: number; position: number; summary: string };
export type Teachback = { character: string; question: string; audios: string[]; voice: string; language: string };
export type TeachbackAnswer = { character: string; correct: boolean; reply: string; audios: string[]; source: { position: number; chapter: number; page: number; text: string } };
export type CallTurn = { heard: string; reply: string; audios: string[]; refused_spoiler: boolean; character: string; language: string };

export const feedApi = {
  feed: (positions: Record<string, number>, limit = 24) => call<{ items: FeedItem[] }>(`/feed?limit=${limit}&positions=${encodeURIComponent(JSON.stringify(positions))}`),
  memory: (bookId: string, character: string, position: number) => call<{ character: string; memories: Memory[] }>(`/books/${bookId}/talk/memory?character=${encodeURIComponent(character)}&position=${position}`),
  teachback: (bookId: string, character: string, position: number, language: string) => call<Teachback>(`/books/${bookId}/talk/teachback`, send("POST", { character, position, language })),
  teachbackAnswer: (bookId: string, character: string, question: string, answer: string, position: number, language: string) =>
    call<TeachbackAnswer>(`/books/${bookId}/talk/teachback/answer`, send("POST", { character, question, answer, position, language })),
  async call(bookId: string, character: string, audio: Blob, position: number, language: string, history: { role: string; content: string }[]) {
    const f = new FormData();
    f.append("audio", audio, "turn.wav");
    f.append("character", character);
    f.append("position", String(position));
    f.append("language", language);
    f.append("history", JSON.stringify(history));
    const r = await fetch(`${API}/books/${bookId}/call`, { method: "POST", body: f, headers: await identityHeaders() }).catch(() => null);
    if (!r) throw new ApiError("Can't reach the server.", 0);
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(typeof d.detail === "string" ? d.detail : `Call failed (${r.status}).`, r.status);
    return announceNoted(d as CallTurn); // shows "Noted" when the character learnt something about the reader
  },
};
