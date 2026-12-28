import { useState } from "react";
import { useT } from "@/i18n";
import { local } from "@/lib/local";
import { RANK, useTurn } from "@/moments/stage";
import { NudgeToggle } from "./NudgeToggle";

/** G4: asked once, on Today, after a book has been started. Nothing is turned on without a tap. */
export function NudgeAsk() {
  const t = useT();
  const [done, setDone] = useState(() => local.get<boolean>("nudgeAsked", false));
  const want = !done && "PushManager" in window && "Notification" in window && Notification.permission === "default" && Object.keys(localStorage).some((k) => k.includes("spot"));
  const turn = useTurn("nudge-ask", RANK.voice, want);
  if (!want || !turn) return null;
  const close = () => {
    local.set("nudgeAsked", true);
    setDone(true);
  };
  return (
    <div data-moment className="fixed inset-x-3 bottom-20 z-40 rounded-2xl border border-line-2 bg-room-2 p-4 shadow-2xl sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-96">
      <NudgeToggle />
      <button type="button" onClick={close} className="mt-2 text-xs text-ivory-3 hover:text-ivory">
        {t("nudge.close", "Close")}
      </button>
    </div>
  );
}
