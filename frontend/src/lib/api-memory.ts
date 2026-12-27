/** The reader's memory (PRD 6.0): what the app has noted, editable and deletable. */
import { call, send } from "@/lib/api-you";

export type Fact = {
  id: string;
  key: string;
  label: string;
  value: string;
  group?: string;
  source?: "said" | "asked" | "settings";
  at?: number;
};

export const memoryApi = {
  list: () => call<{ facts: Fact[] }>("/memory").then((r) => r.facts),
  put: (key: string, value: string, source: "settings" | "asked" = "settings") =>
    call<Fact>(`/memory/${encodeURIComponent(key)}`, send("PUT", { value, source })),
  remove: (id: string) => call<{ deleted: string }>(`/memory/${encodeURIComponent(id)}`, { method: "DELETE" }),
};

/** Pass an AI reply through this: anything newly noted shows the undo chip. */
export function announceNoted<T>(reply: T): T {
  const facts = (reply as { noted?: Fact[] } | null)?.noted;
  if (facts?.length) window.dispatchEvent(new CustomEvent("bb:noted", { detail: { facts } }));
  return reply;
}
