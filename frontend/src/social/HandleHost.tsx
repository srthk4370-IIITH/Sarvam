import { useEffect, useRef, useState } from "react";
import { setHandleAsker, social } from "@/lib/api-social";
import { Button } from "@/ui/kit";
import { firebaseOn, signIn } from "./auth";
import { Dialog, inputCls, socialError } from "./common";

/** "Pick your handle", with a live availability check. */
export function HandleForm({ onDone }: { onDone: () => void }) {
  const [handle, setHandle] = useState("");
  const [state, setState] = useState<"" | "checking" | "free" | "taken">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const valid = /^[a-z0-9_]{3,20}$/.test(handle);
  useEffect(() => {
    setError("");
    if (!valid) return setState("");
    setState("checking");
    let off = false;
    const t = setTimeout(() => {
      social
        .handleAvailable(handle)
        .then((r) => !off && setState(r.available ? "free" : "taken"))
        .catch((e) => {
          if (off) return;
          setState("");
          setError(socialError(e));
        });
    }, 300);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [handle, valid]);
  async function save() {
    setBusy(true);
    try {
      await social.patchMe({ handle });
      dispatchEvent(new Event("bb:me"));
      onDone();
    } catch (e) {
      setError(socialError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (state === "free") void save();
      }}
    >
      <p className="font-serif text-[15px] text-ivory-2">Friends and readers find you by it. Letters, numbers and underscores, 3 to 20.</p>
      <input autoFocus value={handle} onChange={(e) => setHandle(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20))} placeholder="your_handle" aria-label="Handle" className={inputCls} />
      <div className="readout h-4" aria-live="polite">
        {state === "checking" ? "CHECKING…" : state === "free" ? <span className="text-maroon-3">@{handle} IS FREE</span> : state === "taken" ? `@${handle} IS TAKEN` : ""}
      </div>
      {error && <p className="text-sm text-maroon-3">{error}</p>}
      <div className="flex items-center justify-between gap-2">
        <SignIn />
        <Button tone="wax" type="submit" disabled={state !== "free" || busy}>
          Take it
        </Button>
      </div>
    </form>
  );
}

export function SignIn() {
  const [error, setError] = useState("");
  if (!firebaseOn) return <span className="readout text-[9.5px]">READING AS A GUEST ON THIS DEVICE</span>;
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <Button
        type="button"
        onClick={() =>
          signIn()
            .then(() => dispatchEvent(new Event("bb:me")))
            .catch(() => setError("Sign-in didn't finish."))
        }
      >
        Sign in with Google
      </Button>
      {error && <span className="text-xs text-maroon-3">{error}</span>}
    </span>
  );
}

/** Opens when a social action comes back with "Pick a handle first.", then lets the action retry. */
export function HandleHost() {
  const [open, setOpen] = useState(false);
  const waiting = useRef<((ok: boolean) => void)[]>([]);
  const finish = (ok: boolean) => {
    setOpen(false);
    waiting.current.splice(0).forEach((r) => r(ok));
  };
  useEffect(() => {
    setHandleAsker(
      () =>
        new Promise<boolean>((resolve) => {
          waiting.current.push(resolve);
          setOpen(true);
        }),
    );
    return () => setHandleAsker(null);
  }, []);
  return (
    <Dialog open={open} onClose={() => finish(false)} title="Pick your handle">
      <HandleForm onDone={() => finish(true)} />
    </Dialog>
  );
}
