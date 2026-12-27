import { AnimatePresence, motion } from "motion/react";
import { LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { spring } from "@/ui/kit";
import { firebaseOn, signOutNow, watchAccount, type Account } from "./auth";

/** Header account control: the avatar, with sign out (PRD 7.14 SO0). */
export function AccountButton() {
  const [acct, setAcct] = useState<Account>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => (firebaseOn ? watchAccount(setAcct) : undefined), []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    addEventListener("mousedown", close);
    return () => removeEventListener("mousedown", close);
  }, [open]);
  if (!firebaseOn || !acct) return null;

  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-label="Your account" aria-expanded={open} className="block rounded-full ring-1 ring-maroon-3/50 transition hover:ring-maroon-3">
        {acct.photo ? (
          <img src={acct.photo} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full object-cover" />
        ) : (
          <span className="grid h-8 w-8 place-items-center rounded-full bg-maroon text-sm text-ivory">{(acct.name ?? acct.email ?? "?").slice(0, 1).toUpperCase()}</span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6 }} transition={spring} className="absolute top-11 right-0 z-50 w-60 rounded-2xl border border-line-2 bg-room-2/95 p-4 shadow-[0_30px_60px_-20px_rgba(0,0,0,1)] backdrop-blur-xl">
            <div className="truncate font-serif text-lg text-ivory">{acct.name ?? "Signed in"}</div>
            <div className="readout mt-0.5 truncate text-[9px]">{acct.email}</div>
            <button
              onClick={async () => {
                setOpen(false);
                await signOutNow();
              }}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-line-2 py-1.5 text-sm text-ivory-2 hover:border-maroon-3 hover:text-ivory"
            >
              <LogOut size={13} /> Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
