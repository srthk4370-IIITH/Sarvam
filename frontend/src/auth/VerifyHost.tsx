import { useEffect, useState } from "react";
import { Dialog } from "@/social/common";
import { checkVerified, resendVerification } from "@/social/auth";
import { Button } from "@/ui/kit";

/** The "verify your email" sheet: opens when the server turns a post away. Reading never needs it. */
export function VerifyHost() {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    const on = () => {
      setNote("");
      setOpen(true);
    };
    addEventListener("bb:verify-needed", on);
    return () => removeEventListener("bb:verify-needed", on);
  }, []);
  return (
    <Dialog open={open} onClose={() => setOpen(false)} title="Verify your email">
      <div className="space-y-3">
        <p className="font-serif text-[15px] text-ivory-2">You can read everything already. To post, open the link we emailed you, then come back.</p>
        {note && <p role="status" className="text-sm text-ivory">{note}</p>}
        <div className="flex justify-between gap-2">
          <Button type="button" onClick={() => void resendVerification().then((r) => setNote(r.error ?? "Sent. Check your inbox and spam folder."))}>
            Send it again
          </Button>
          <Button
            tone="wax"
            type="button"
            onClick={() =>
              void checkVerified()
                .then((ok) => (ok ? setOpen(false) : setNote("Not verified yet. Open the link in the email first.")))
                .catch(() => setNote("Couldn't check just now. Try again in a moment."))
            }
          >
            I've verified
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
