import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { social, type UserCard } from "@/lib/api-social";
import { Button, spring } from "@/ui/kit";
import { Avatar, Oops, socialError } from "./common";

export default function JoinPage() {
  const { code = "" } = useParams();
  const [friend, setFriend] = useState<UserCard | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // a dead link says so before offering Accept
  const [dead, setDead] = useState("");
  useEffect(() => {
    social.checkInvite(code).catch((e) => {
      const status = (e as { status?: number }).status;
      if (status === 400 || status === 404) setDead(socialError(e));
    });
  }, [code]);
  async function accept() {
    setBusy(true);
    setError("");
    try {
      setFriend((await social.acceptInvite(code)).friend);
    } catch (e) {
      setError(socialError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mx-auto grid max-w-md place-items-center gap-5 px-5 pt-20 pb-32 text-center">
      <motion.span initial={{ scale: 0.3, rotate: -40 }} animate={{ scale: 1, rotate: 0 }} transition={spring} className="h-16 w-16 rounded-full" style={{ background: "radial-gradient(circle at 35% 30%, #c4485a, #8e1f2f 60%, #4f0d17)" }} />
      {friend ? (
        <>
          <h1 className="font-serif text-3xl text-ivory">You and @{friend.handle} are reading friends</h1>
          <Avatar user={friend} size={56} />
          <Link to="/chats">
            <Button tone="wax">Go to chats</Button>
          </Link>
        </>
      ) : dead ? (
        <>
          <h1 className="font-serif text-3xl text-ivory">{dead}</h1>
          <Link to="/chats?tab=friends">
            <Button tone="wax">Go to friends</Button>
          </Link>
        </>
      ) : (
        <>
          <h1 className="font-serif text-3xl text-ivory">Someone wants to read alongside you</h1>
          <p className="font-serif text-ivory-2">Friends can send each other lines and voice notes. Nothing from further ahead opens before you get there.</p>
          <Button tone="wax" disabled={busy} onClick={() => void accept()}>
            {busy ? "Opening…" : "Accept the invite"}
          </Button>
        </>
      )}
      <Oops error={error} />
    </div>
  );
}
