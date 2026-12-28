import { Loading } from "@/ui/Slow";
import { motion } from "motion/react";
import { ArrowRight, AtSign, BookOpen, PenLine, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { forYouApi, loadError, nameOf, type SocialMe } from "@/lib/api-foryou";
import { abs } from "@/lib/api-you";
import { t, useT } from "@/i18n";
import { Cameo } from "@/reader/People";
import { Count } from "@/ui/fx";
import { Button, ErrorLine, softSpring } from "@/ui/kit";

/** Your public face: who readers see, what you're in the middle of. */
export function ProfileHero() {
  useT();
  const nav = useNavigate();
  const [me, setMe] = useState<SocialMe | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    setErr("");
    forYouApi.me().then(setMe).catch((e) => setErr(loadError(e, "Your profile didn't load.")));
  }, []);
  useEffect(() => {
    load();
    addEventListener("bb:me", load); // fired when a handle or profile is saved
    return () => removeEventListener("bb:me", load);
  }, [load]);

  const pickHandle = () => {
    // whoever owns handles may take this (preventDefault); otherwise go to the profile page
    if (dispatchEvent(new CustomEvent("bb:need-handle", { cancelable: true }))) nav("/u/me");
  };

  if (err) return <ErrorLine onRetry={load}>{err}</ErrorLine>;
  if (!me) return <Loading lines={2} />;
  const u = me.user;
  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={softSpring}
      className="relative overflow-hidden rounded-3xl border border-line-2 bg-[radial-gradient(120%_90%_at_10%_0%,rgba(110,18,34,0.55),rgba(14,5,8,0.9)_60%)] p-7 sm:p-9"
    >
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-maroon/30 blur-3xl" />
      {!u ? (
        <div className="relative">
          <div className="readout text-maroon-3">{t("you.no_handle", "NOT ON THE SHELF YET")}</div>
          <p className="mt-3 max-w-xl font-serif text-3xl leading-tight text-ivory">{t("you.handle_pitch", "Pick a handle, and friends can find the lines you keep.")}</p>
          <Button tone="wax" className="mt-6" onClick={pickHandle}>
            <AtSign size={14} /> {t("you.pick_handle", "Pick a handle")}
          </Button>
        </div>
      ) : (
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-start">
          {u.avatar_url ? (
            <img src={abs(u.avatar_url)} alt="" className="h-24 w-24 rounded-full object-cover ring-1 ring-maroon-3/60" />
          ) : (
            <Cameo name={u.display_name || u.handle} size={96} />
          )}
          <div className="min-w-0 flex-1">
            <h1 className="chrome chrome-sweep font-serif text-5xl leading-none tracking-tight break-words" data-text={nameOf(u)}>
              {nameOf(u)}
            </h1>
            <div className="readout mt-2">@{u.handle}</div>
            {me.bio && <p className="mt-3 max-w-xl font-serif text-lg leading-snug text-ivory-2">{me.bio}</p>}
            {u.now_reading && (
              <div className="mt-4 inline-flex max-w-full items-center gap-2 rounded-full border border-maroon-3/40 bg-maroon/15 px-4 py-1.5 text-sm text-ivory-2">
                <BookOpen size={13} className="shrink-0 text-maroon-3" />
                <span className="truncate">
                  {t("you.now_reading", "Now reading")} <span className="text-ivory">{u.now_reading.title}</span> · ch {u.now_reading.chapter}
                </span>
              </div>
            )}
            <div className="mt-5 flex flex-wrap items-center gap-5">
              <span className="inline-flex items-center gap-2 text-sm text-ivory-2">
                <Users size={14} className="text-ivory-3" />
                <Count value={me.friends_count ?? 0} className="font-mono text-lg text-ivory" /> {me.friends_count === 1 ? t("you.friend", "friend") : t("you.friends", "friends")}
              </span>
              <Link to={`/u/${u.handle}`} state={{ edit: true }} className="inline-flex items-center gap-1.5 rounded-full border border-line-2 px-4 py-1.5 text-sm text-ivory-2 hover:border-ivory-3 hover:text-ivory">
                <PenLine size={13} /> {t("you.edit", "Edit profile")} <ArrowRight size={13} />
              </Link>
            </div>
          </div>
        </div>
      )}
    </motion.section>
  );
}
