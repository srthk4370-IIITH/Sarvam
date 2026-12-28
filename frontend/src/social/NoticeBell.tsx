import { Bell } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { useT } from "@/i18n";
import { social, subscribe, type Notice } from "@/lib/api-social";
import { firebaseOn, watchAccount, type Account } from "./auth";

const WHAT: Record<Notice["kind"], string> = {
  request: "sent you a friend request",
  accepted: "accepted your friend request",
  comment: "commented on your post",
  reply: "replied to you",
  post: "posted in a book community you joined",
  voice: "left you a voice note",
};

/** The notification centre (PRD 7.14). */
export function NoticeBell() {
  const t = useT();
  const [acct, setAcct] = useState<Account>(null);
  const [items, setItems] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => (firebaseOn ? watchAccount(setAcct) : undefined), []);
  useEffect(() => setOpen(false), [pathname]);
  const load = useCallback(() => social.notices().then((r) => setItems(r.items)).catch(() => {}), []);
  useEffect(() => {
    if (!acct) return;
    void load();
    return subscribe((ev) => (ev.type === "notice" || ev.type === "voice" || ev.type === "open") && void load());
  }, [acct, load]);
  if (!firebaseOn || !acct) return null;
  const unread = items.filter((n) => !n.read).length;

  const toggle = () => {
    setOpen((o) => !o);
    if (!open) void load();
    else {
      setItems((x) => x.map((n) => (n.kind === "voice" ? n : { ...n, read: true })));
      void social.noticesRead().catch(() => {});
    }
  };

  const answer = (handle: string, accept: boolean) =>
    void social.respond(handle, accept).then(() => (dispatchEvent(new Event("bb:friends")), load()), () => {});

  return (
    <div className="relative">
      <button onClick={toggle} aria-label={t("notice.title", "Notifications")} aria-expanded={open} className="relative rounded-full p-2 text-ivory-3 transition hover:bg-white/5 hover:text-ivory">
        <Bell size={16} />
        {unread > 0 && <span className="absolute top-0 right-0 min-w-4 rounded-full bg-maroon px-1 text-[10px] leading-4 text-ivory">{unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-50 max-h-[70vh] overflow-y-auto rounded-2xl border border-line-2 bg-room-2 p-2 shadow-2xl sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-80">
          {items.length === 0 && <p className="p-3 text-sm text-ivory-3">{t("notice.none", "Nothing new yet.")}</p>}
          {items.map((n) => {
            const body = (
              <>
                <span className={n.read ? "text-ivory-3" : "text-ivory"}>
                  {n.from} {t(`notice.${n.kind}`, WHAT[n.kind])}
                </span>
                {n.kind === "voice" && (
                  <span className="block text-xs text-ivory-3">{n.ready ? t("notice.open", "Open the page it was left on") : t("notice.ahead", "Read more to find out")}</span>
                )}
              </>
            );
            const row = "block rounded-xl px-3 py-2 text-sm";
            const handle = n.handle;
            if (handle)
              return (
                <div key={n.id} className={row}>
                  {body}
                  <span className="mt-1.5 flex gap-2">
                    <button type="button" onClick={() => answer(handle, true)} className="rounded-full bg-maroon px-3 py-1 text-xs text-ivory">
                      {t("notice.accept", "Accept")}
                    </button>
                    <button type="button" onClick={() => answer(handle, false)} className="px-2 py-1 text-xs text-ivory-3 hover:text-ivory">
                      {t("notice.decline", "Decline")}
                    </button>
                  </span>
                </div>
              );
            return n.url ? (
              <Link key={n.id} to={n.url} onClick={toggle} className={`${row} hover:bg-white/5`}>
                {body}
              </Link>
            ) : (
              <div key={n.id} className={row}>
                {body}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
