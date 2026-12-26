"use client";

/**
 * G4 cliffhanger nudge: subscribe this device to Web Push (VAPID). The server sends at most one
 * a day, written from a question the reader already carries (spoiler-free, no guilt). Off by
 * default for minors (PE4); under-13 needs a guardian. Needs /sw.js registered (PWA).
 *
 * Mount in the You panel: <NudgeToggle minor={profile.policy.minor} allowed={profile.policy.nudges_on || !profile.policy.needs_guardian} />
 */
import { BellRing, Eye } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { youApi, type NudgeMessage } from "@/lib/api-you";
import { swReady, urlBase64ToUint8Array } from "./hooks";
import { Alert, Btn, Switch, errorText } from "./kit";

export function NudgeToggle({ minor = false, blockedByGuardian = false }: { minor?: boolean; blockedByGuardian?: boolean }) {
  const { t } = useT();
  const [supported, setSupported] = useState(true);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<NudgeMessage | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      setSupported(false);
      return;
    }
    void swReady().then(async (reg) => {
      const sub = await reg?.pushManager.getSubscription();
      setOn(Boolean(sub));
    });
  }, []);

  async function enable() {
    setBusy(true);
    setError(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error(t("nudge.blocked"));
      const reg = await swReady();
      if (!reg) throw new Error(t("nudge.unsupported"));
      const { public_key } = await youApi.pushKey();
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(public_key) }));
      await youApi.subscribe(sub.toJSON());
      if (minor) await youApi.patchProfile({ nudges: true }); // declared choice for minors
      setOn(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const reg = await swReady();
      const sub = await reg?.pushManager.getSubscription();
      await youApi.unsubscribe(sub?.endpoint);
      await sub?.unsubscribe();
      setOn(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Switch
        checked={on}
        disabled={!supported || busy || blockedByGuardian}
        onChange={(v) => void (v ? enable() : disable())}
        label={on ? t("nudge.enabled") : t("nudge.enable")}
        hint={!supported ? t("nudge.unsupported") : minor ? t("nudge.minor_off") : t("nudge.hint")}
      />
      <div className="mt-1 flex flex-wrap gap-2">
        <Btn
          variant="quiet"
          className="!px-0"
          onClick={() =>
            youApi
              .nudgePreview()
              .then(setPreview)
              .catch((e: unknown) => setError(errorText(e)))
          }
        >
          <Eye size={14} /> {t("nudge.preview")}
        </Btn>
        {on && (
          <Btn
            variant="quiet"
            onClick={() =>
              youApi
                .nudgeSend()
                .then((r) => setNote(r.sent ? "✓" : (r.reason ?? "")))
                .catch((e: unknown) => setError(errorText(e)))
            }
          >
            <BellRing size={14} /> {t("nudge.send_now")}
          </Btn>
        )}
      </div>
      {preview && (
        <div className="mt-3 flex gap-3 rounded-2xl border border-white/[0.08] bg-[#121215] p-3.5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-glow/15 text-glow">
            <BellRing size={16} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-text">{preview.title}</div>
            <div className="text-sm leading-snug text-text-2">{preview.body}</div>
          </div>
        </div>
      )}
      {note && <p className="mt-2 text-xs text-text-3">{note}</p>}
      {error && (
        <div className="mt-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </div>
  );
}
