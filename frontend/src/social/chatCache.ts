/** The newest page of each chat, fetched before it's opened so it is there at once. */
import { social, type Message } from "@/lib/api-social";

type Page = { messages: Message[]; next?: string | number | null };

const pages = new Map<string, Page>();
const asked = new Map<string, number>();
addEventListener("bb:account-changed", () => (pages.clear(), asked.clear()));

export const cachedChat = (chatId: string) => pages.get(chatId);
export const keepChat = (chatId: string, page: Page) => pages.set(chatId, page);

export function prefetchChat(chatId: string) {
  if (Date.now() - (asked.get(chatId) ?? 0) < 20_000) return;
  asked.set(chatId, Date.now());
  social
    .messages(chatId)
    .then((p) => keepChat(chatId, p))
    .catch(() => asked.delete(chatId));
}
