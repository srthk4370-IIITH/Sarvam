/** Ask at the moment it matters (R15): an envelope, only when the answer isn't known yet. */
import { memoryApi } from "@/lib/api-memory";
import { youApi } from "@/lib/api-you";
import { local } from "@/lib/local";
import { t } from "@/i18n";

export type AskKind = "city" | "reading_time" | "goal" | "talk_language";

const AGAIN_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

const ASKS: Record<AskKind, { title: string; why: string }> = {
  city: { title: "Which city are you reading from?", why: "So the next custom can be compared with where you live." },
  reading_time: { title: "When do you like to read?", why: "So your next sitting can be waiting at the right time." },
  goal: { title: "How many minutes a day feels right?", why: "Even ten is great." },
  talk_language: { title: "Which language shall we talk in?", why: "Every answer and voice will use it." },
};

export async function maybeAsk(kind: AskKind, ctx?: { bookId?: string; position?: number }): Promise<boolean> {
  const prefs = local.get<{ questions?: boolean; never?: string[] }>("moments-prefs", {});
  if (prefs.questions === false || prefs.never?.includes("memory_ask")) return false;
  const asked = local.get<Partial<Record<AskKind, number>>>("memory-asked", {});
  if (Date.now() - (asked[kind] ?? 0) < AGAIN_AFTER_MS) return false;
  try {
    const facts = await memoryApi.list();
    if (facts.some((f) => f.key === kind)) return false;
    if (kind === "talk_language" && (await youApi.profile()).talk_language !== "en-IN") return false;
  } catch {
    return false; // can't tell what is known: don't ask
  }
  local.set("memory-asked", { ...asked, [kind]: Date.now() });
  const ask = ASKS[kind];
  window.dispatchEvent(
    new CustomEvent("bb:moment", {
      detail: {
        id: `memory_ask:${kind}`,
        type: "envelope",
        kind: "memory_ask",
        who: t("memory.who", "Your reading room"),
        why: t(`memory.ask.${kind}.why`, ask.why),
        title: t(`memory.ask.${kind}.title`, ask.title),
        position: ctx?.position,
        action: {
          label: t("memory.answer", "Answer"),
          payoff: t("memory.payoff", "You can change or delete it any time."),
          href: `/you/memory?ask=${kind}`,
        },
      },
    }),
  );
  return true;
}
