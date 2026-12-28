import { ArrowRight, MessageSquare, Users } from "lucide-react";
import { Link } from "react-router";
import { nameOf, type NewFeedItem, type UserCard } from "@/lib/api-foryou";
import { t, useT } from "@/i18n";
import { Cover } from "@/ui/Cover";
import { Cameo } from "@/reader/People";
import { FavouriteButton } from "./FavouriteButton";
import { Sealed } from "./Sealed";

function Who({ user, line }: { user: UserCard; line: string }) {
  return (
    <div className="flex items-center gap-3">
      <Cameo name={nameOf(user).replace(/^@/, "")} size={36} />
      <div className="min-w-0">
        <Link to={`/u/${user.handle}`} className="font-serif text-lg text-ivory hover:text-maroon-3">
          {nameOf(user)}
        </Link>
        <div className="readout truncate text-[9px] uppercase">{line}</div>
      </div>
    </div>
  );
}

export function SocialCard({ it }: { it: NewFeedItem }) {
  useT();
  switch (it.kind) {
    case "friend_progress":
      if (it.sealed) return <Sealed chapter={it.chapter} about={`${nameOf(it.user)} · ${it.work?.title ?? ""}`} />;
      return (
        <div>
          <Who user={it.user} line={it.finished ? t("card.finished", "finished a book") : t("card.reading", "is reading")} />
          <p className="mt-3 font-serif text-[20px] leading-snug text-ivory-2">
            {it.finished ? t("card.closed", "Closed the last page of") : t("card.reached", "Reached chapter {n} of").replace("{n}", String(it.chapter))}{" "}
            <span className="text-ivory italic">{it.work.title}</span>.
          </p>
        </div>
      );
    case "friend_line":
      if (it.sealed) return <Sealed chapter={it.chapter} about={`A line from ${nameOf(it.user)} · ${it.work?.title ?? ""}`} />;
      return (
        <div>
          <Who user={it.user} line={`kept a line · ${it.work.title} · ch ${it.chapter}`} />
          <p className="mt-3 font-serif text-[22px] leading-snug text-ivory italic">“{it.text}”</p>
          {it.note && <p className="mt-2 border-l-2 border-maroon-3/60 pl-3 font-serif text-[16px] text-ivory-2">{it.note}</p>}
          <div className="mt-2 flex justify-end">
            <FavouriteButton kind="line" refId={it.line_id} bookId={it.book_id ?? undefined} workId={it.work.work_id} chapter={it.chapter} text={it.text} title={it.work.title} />
          </div>
        </div>
      );
    case "forum_post": {
      const p = it.post;
      if (it.sealed || p.sealed)
        return (
          <Link to={`/post/${p.id}`} className="block">
            <Sealed chapter={p.chapter} about={`A discussion${it.work?.title ? ` · ${it.work.title}` : ""}`} />
          </Link>
        );
      return (
        <div>
          <div className="readout inline-flex items-center gap-1.5 text-maroon-3 uppercase">
            <MessageSquare size={11} /> {p.flair?.replace("_", " ") ?? "discussion"} · ch {p.chapter}
          </div>
          <Link to={`/post/${p.id}`} className="group mt-2 block">
            {(!p.untitled || (!p.body && !p.line)) && <p className="font-serif text-[21px] leading-snug text-ivory group-hover:text-maroon-3">{p.title}</p>}
            {p.line && <p className="mt-1.5 line-clamp-3 font-serif text-[17px] text-ivory italic">“{p.line.text}”</p>}
            {p.body && <p className="mt-1.5 line-clamp-3 font-serif text-[16px] leading-relaxed text-ivory-2">{p.body}</p>}
          </Link>
          <div className="mt-3 flex items-center justify-between border-t border-line pt-2">
            <span className="readout text-[9px]">
              {nameOf(p.author).toUpperCase()} · {p.score ?? 0} UP · {p.comments ?? 0} REPLIES
            </span>
            <FavouriteButton kind="post" refId={p.id} workId={p.work_id} chapter={p.chapter} text={p.body} title={p.title} />
          </div>
        </div>
      );
    }
    case "discover_book":
      return (
        <div className="flex gap-4">
          <Cover bookId={it.book_id ?? undefined} title={it.work.title} author={it.work.author} small className="aspect-[2/3] w-24 shrink-0 self-start shadow-[0_24px_40px_-16px_rgba(0,0,0,1)]" />
          <div className="min-w-0">
            <div className="readout text-maroon-3">{t("card.step_into", "YOU MIGHT STEP INTO")}</div>
            <p className="mt-1.5 font-serif text-2xl leading-tight text-ivory">{it.work.title}</p>
            <p className="mt-2 font-serif text-[16px] leading-snug text-ivory-2 line-clamp-4">{(it as { blurb?: string | null }).blurb || it.reason}</p>
            {!!it.readers && (
              <div className="readout mt-2 inline-flex items-center gap-1.5 text-[9px]">
                <Users size={10} /> {it.readers} {t("card.readers", "READING")}
              </div>
            )}
            <Link to={it.book_id ? `/read/${it.book_id}` : "/library"} className="mt-3 flex items-center gap-1.5 text-sm text-maroon-3 hover:underline">
              {it.book_id ? t("card.start", "Start reading") : t("card.find", "Find it in the library")} <ArrowRight size={13} />
            </Link>
          </div>
        </div>
      );
  }
}
