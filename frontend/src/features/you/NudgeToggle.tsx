import { motion } from "motion/react";
import { BellRing } from "lucide-react";
import { useEffect, useState } from "react";
import { errorText } from "@/lib/api";
import { youApi, type NudgeMessage } from "@/lib/api-you";
import { Button, ErrorLine } from "../kit";
import { Switch, useProfile } from "./common";
import { swReady } from "./sw";

function b64(s: string): Uint8Array<ArrayBuffer> {
  const raw = atob((s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** G4: at most one spoiler-free push a day. Off by default for minors; under 13 needs a guardian. */
export function NudgeToggle() {
  const { profile } = useProfile();
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<NudgeMessage | null>(null);
  const minor = profile?.policy.minor ?? false;

  useEffect(() => {
    if (!supported) return;
    void navigator.serviceWorker.getRegistration().then(async (r) => setOn(Boolean(await r?.pushManager.getSubscription())));
  }, [supported]);

  async function set(v: boolean) {
    setBusy(true);
    setError("");
    try {
      if (v) {
        if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications are blocked in this browser.");
        const reg = await swReady();
        if (!reg) throw new Error("This build can't send notifications yet.");
        const { public_key } = await youApi.pushKey();
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(public_key) }));
        await youApi.subscribe(sub.toJSON());
        if (minor) await youApi.patchProfile({ nudges: true });
      } else {
        const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
        await youApi.unsubscribe(sub?.endpoint);
        await sub?.unsubscribe();
      }
      setOn(v);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Switch
        checked={on}
        disabled={!supported || busy || !profile || profile.policy.needs_guardian}
        onChange={(v) => void set(v)}
        label="One question a day"
        hint={!supported ? "This browser can't send notifications." : profile?.policy.needs_guardian ? "Needs a parent or guardian to agree first." : minor ? "Off unless you turn it on." : "A spoiler-free reminder of something you were wondering."}
      />
      <div className="flex gap-2">
        <Button tone="quiet" onClick={() => youApi.nudgePreview().then(setPreview).catch((e) => setError(errorText(e)))}>See an example</Button>
        {on && <Button tone="quiet" onClick={() => youApi.nudgeSend().then((r) => setNote(r.sent ? "Sent." : (r.reason ?? "Nothing was sent."))).catch((e) => setError(errorText(e)))}>Send one now</Button>}
      </div>
      {preview && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3 rounded-xl border border-line-2 bg-white/[0.03] p-3">
          <BellRing size={16} className="mt-1 shrink-0 text-maroon-3" />
          <div>
            <div className="text-sm text-ivory">{preview.title}</div>
            <div className="font-serif text-[15px] text-ivory-2">{preview.body}</div>
          </div>
        </motion.div>
      )}
      {note && <p className="readout">{note}</p>}
      {error && <ErrorLine>{error}</ErrorLine>}
    </div>
  );
}
