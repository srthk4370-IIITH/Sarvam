import { useState } from "react";
import { Link } from "react-router";
import { call, send } from "@/lib/api-you";
import { social } from "@/lib/api-social";
import { errorText } from "@/lib/api";
import { Button, ErrorLine, Kicker, Loaded, useLoad } from "../kit";

export type ShareKind = "duel" | "circle" | "gift";
export type InboxItem = { kind: ShareKind; code: string; book_id: string; title: string; from: string };

export const shareApi = {
  share: (kind: ShareKind, code: string, handles: string[]) => call<{ sent: string[] }>("/you/share", send("POST", { kind, code, handles })),
  inbox: (kind: ShareKind, bookId?: string) => call<InboxItem[]>(`/you/inbox?${new URLSearchParams({ kind, ...(bookId ? { book_id: bookId } : {}) })}`),
};

/** Friends instead of codes: tap a name to send it to them. */
export function SendToFriends({ kind, code, label }: { kind: ShareKind; code: string; label: string }) {
  const state = useLoad(() => social.friends(), []);
  const [sent, setSent] = useState<string[]>([]);
  const [err, setErr] = useState("");
  return (
    <div className="space-y-2">
      <Kicker>{label}</Kicker>
      <Loaded state={state} label="finding your friends…">
        {(d) =>
          !d.friends.length ? (
            <p className="text-sm text-ivory-3">
              No friends yet. <Link to="/community" className="text-maroon-3 underline">Add some in Community</Link>.
            </p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {d.friends.map((f) => {
                const handle = f.handle ?? "";
                const done = sent.includes(handle);
                return (
                  <Button
                    key={handle}
                    tone={done ? "wax" : "quiet"}
                    disabled={done}
                    onClick={() => {
                      setErr("");
                      shareApi.share(kind, code, [handle]).then(() => setSent((s) => [...s, handle])).catch((e) => setErr(errorText(e)));
                    }}
                  >
                    {done ? `Sent to @${handle}` : `@${handle}`}
                  </Button>
                );
              })}
            </div>
          )
        }
      </Loaded>
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}

/** What friends have sent you, one tap to open. */
export function FromFriends({ kind, bookId, verb, onOpen }: { kind: ShareKind; bookId?: string; verb: string; onOpen: (item: InboxItem) => void }) {
  const state = useLoad(() => shareApi.inbox(kind, bookId).catch(() => [] as InboxItem[]), [kind, bookId]);
  if (!state.data?.length) return null;
  return (
    <div className="space-y-2">
      <Kicker>From your friends</Kicker>
      {state.data.map((i) => (
        <Button key={i.code} onClick={() => onOpen(i)}>
          {verb} from {i.from}
          {bookId ? "" : `: ${i.title}`}
        </Button>
      ))}
    </div>
  );
}
