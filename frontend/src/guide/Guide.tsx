import { ArrowRight, ArrowUp, Check, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { t, useT } from "@/i18n";
import { errorText } from "@/lib/api";
import { catalogueApi } from "@/lib/api-catalogue";
import { fictionApi } from "@/lib/api-fiction";
import { Mic } from "@/reader/Mic";
import { demoSession } from "@/social/auth";
import { Button, ErrorLine, Ink, Panel, cx } from "@/ui/kit";
import { guideApi, type Chapter, type Found, type GuideView, type Path } from "./api";

const chip = "min-h-9 rounded-full border border-line-2 px-3.5 py-1.5 text-sm text-ivory-2 hover:border-maroon-3 hover:text-ivory disabled:opacity-50";

/** The one question box, typed or spoken. */
function AskBox({ language, busy, onAsk }: { language: string; busy: boolean; onAsk: (need: string) => void }) {
  useT();
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const placeholder = t("guide.placeholder", "Here for something specific? Ask what to read");
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (q.trim()) onAsk(q.trim());
        }}
        className="flex items-center gap-2 rounded-full border border-line-2 bg-room-2/60 py-1 pr-1 pl-4 focus-within:border-maroon-3"
      >
        <input value={q} maxLength={300} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-ivory placeholder:text-ivory-3 focus:outline-none" />
        <Mic size={34} language={language} onText={(text) => (setQ(text), onAsk(text))} onError={setErr} />
        <button type="submit" disabled={busy || !q.trim()} aria-label="Ask" className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-full bg-maroon text-ivory disabled:opacity-40">
          <ArrowUp size={15} />
        </button>
      </form>
      {err && <p role="alert" className="mt-2 text-xs text-maroon-3">{err}</p>}
    </>
  );
}

/** For one story chapter: warned every time, shown only until it is closed. */
function Reveal({ bookId, chapter }: { bookId: string; chapter: number }) {
  const [state, setState] = useState<{ step: "warn" } | { step: "busy" } | { step: "shown"; text: string } | { step: "failed"; text: string } | null>(null);
  const show = () => {
    setState({ step: "busy" });
    guideApi
      .reveal(bookId, chapter)
      .then((r) => setState({ step: "shown", text: r.happens }))
      .catch((e) => setState({ step: "failed", text: errorText(e) }));
  };
  if (!state) return <button type="button" onClick={() => setState({ step: "warn" })} className="mt-1.5 text-xs text-ivory-3 underline hover:text-ivory">Show what happens in this chapter</button>;
  if (state.step === "busy") return <div className="mt-2"><Ink label="Reading the chapter…" /></div>;
  if (state.step === "warn")
    return (
      <div role="alert" className="mt-2 rounded-xl border border-maroon-2/50 bg-maroon/15 p-3">
        <p className="text-sm text-ivory">Spoiler. This tells you what happens in this chapter.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={show} className={chip}>Show it</button>
          <button type="button" autoFocus onClick={() => setState(null)} className={chip}>Not now</button>
        </div>
      </div>
    );
  return (
    <div className="mt-2">
      <p className={cx("text-sm", state.step === "shown" ? "font-serif text-ivory-2" : "text-maroon-3")}>{state.text}</p>
      <button type="button" onClick={() => setState(null)} className="mt-1 text-xs text-ivory-3 underline hover:text-ivory">Hide</button>
    </div>
  );
}

function Row({ title, minutes, onOpen, tag, done, children }: { title: string; minutes: number; onOpen: () => void; tag?: string; done?: boolean; children?: ReactNode }) {
  return (
    <li className="border-t border-line py-3">
      <button type="button" onClick={onOpen} className="group flex w-full items-baseline gap-3 text-left">
        <span className="min-w-0 flex-1 font-serif text-lg leading-snug break-words text-ivory group-hover:text-maroon-3">
          {done && <Check size={14} aria-label="Read" className="mr-1.5 inline text-maroon-3" />}
          {title}
        </span>
        {tag && <span className={cx("readout shrink-0 rounded-full border px-2 py-0.5 text-[8.5px] uppercase", tag === "read" ? "border-maroon-3 text-maroon-3" : "border-line-2 text-ivory-3")}>{tag}</span>}
        <span className="shrink-0 text-xs text-ivory-3 tabular-nums">{minutes} min</span>
      </button>
      {children}
    </li>
  );
}

const about = (c: Chapter) => (c.mood ? `${c.mood[0].toUpperCase()}${c.mood.slice(1)}, ${c.pace}` : (c.gives ?? ""));

/** The guide to one book: ask, then a path; every chapter listed underneath. */
export function GuidePanel({ bookId, need, language = "en-IN", open = false, position, onOpen }: { bookId: string; need?: string; language?: string; open?: boolean; position?: number; onOpen: (start: number) => void }) {
  const [view, setView] = useState<GuideView | null>(null);
  const [path, setPath] = useState<Path | null>(null);
  const [asking, setAsking] = useState("");
  const [all, setAll] = useState(open);
  const [err, setErr] = useState("");
  // chapters the reader has named carry that name in the list
  const [names, setNames] = useState<Record<number, string>>({});
  useEffect(() => {
    if (position == null) return;
    fictionApi
      .contents(bookId, position)
      .then((d) => setNames(Object.fromEntries(d.chapters.flatMap((c) => (c.yours ? [[c.index, c.yours]] : [])))))
      .catch(() => {});
    // once per opening: a name is given at a chapter's end, never in this panel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId]);
  const turn = useRef(0); // a newer ask, or leaving, drops the older one

  const load = useCallback(() => guideApi.view(bookId).then((v) => (setView(v), v)), [bookId]);

  // ask for the path, and keep the list filling in while the chapters are being read
  const ask = useCallback(
    async (text: string) => {
      const mine = ++turn.current;
      setAsking(text);
      setErr("");
      setPath(null);
      setAll(true);
      try {
        for (;;) {
          const r = await guideApi.path(bookId, text, language);
          if (mine !== turn.current) return;
          if (r.ready) {
            setPath(r);
            setAll(open);
            break;
          }
          let v: GuideView;
          do {
            await new Promise((done) => setTimeout(done, 2500));
            v = await load();
            if (mine !== turn.current) return;
          } while (v.progress.running);
        }
        await load();
      } catch (e) {
        if (mine === turn.current) setErr(errorText(e, "Couldn't work out what to read."));
      }
      if (mine === turn.current) setAsking("");
    },
    [bookId, language, load, open],
  );

  useEffect(() => {
    setView(null);
    setPath(null);
    load()
      .then((v) => (need ? void ask(need) : setPath(v.path)))
      .catch((e) => setErr(errorText(e, "The guide didn't load.")));
    return () => void turn.current++;
  }, [load, need, ask]);

  // "Describe the chapters": fill the list without asking for anything in particular
  const [filling, setFilling] = useState(false);
  useEffect(() => {
    if (!filling) return;
    const timer = setInterval(() => void load().then((v) => !v.progress.running && setFilling(false)).catch(() => setFilling(false)), 2500);
    return () => clearInterval(timer);
  }, [filling, load]);
  const fill = () =>
    void guideApi
      .prepare(bookId)
      .then((r) => setFilling(r.running))
      .catch((e) => setErr(errorText(e)));

  const leave = () => {
    turn.current++;
    setPath(null);
    setAsking("");
    void guideApi.leave(bookId).catch(() => {});
  };

  if (!view) return err ? <ErrorLine>{err}</ErrorLine> : <Ink />;
  const { progress } = view;
  return (
    <div>
      {!view.demo && <AskBox language={language} busy={!!asking} onAsk={(q) => void ask(q)} />}
      {view.suggested.length > 0 && !path && (
        <div className="mt-3 flex flex-wrap gap-2">
          {view.suggested.map((s) => (
            <button key={s} type="button" disabled={!!asking} onClick={() => void ask(s)} className={chip}>{s}</button>
          ))}
        </div>
      )}
      {asking && (
        <div role="status" className="mt-4">
          <Ink label={progress.done < progress.total ? `Reading the chapters, ${progress.done} of ${progress.total}` : "Choosing your chapters…"} />
        </div>
      )}
      {(err || progress.error) && <div className="mt-4"><ErrorLine>{err || progress.error}</ErrorLine></div>}

      {path && (
        <div className="mt-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-serif text-2xl text-ivory">{path.total_minutes} min</p>
            <button type="button" onClick={leave} className="inline-flex items-center gap-1 text-sm text-ivory-3 hover:text-ivory"><X size={13} /> Leave this path</button>
          </div>
          <p className="text-sm text-ivory-3 italic">{path.need}</p>
          {!path.covered && <p className="mt-2 text-sm text-ivory-2">This book does not really cover that.{path.items.length > 0 && " These chapters come closest."}</p>}
          <ol className="mt-3">
            {path.items.map((i) => (
              <Row key={i.chapter} title={i.title} minutes={i.minutes} tag={i.verdict} done={path.done?.includes(i.chapter)} onOpen={() => onOpen(i.start)}>
                <p className="mt-1 text-sm text-ivory-2">{i.why}</p>
                {i.bridge && <p className="mt-1 border-l-2 border-maroon-3/60 pl-3 text-sm text-ivory-3">From what you skip: {i.bridge}</p>}
                {view.guarded && <Reveal bookId={bookId} chapter={i.chapter} />}
              </Row>
            ))}
          </ol>
        </div>
      )}

      {!all && (
        <button type="button" onClick={() => setAll(true)} className="mt-4 text-sm text-ivory-3 underline hover:text-ivory">All chapters</button>
      )}
      {all && (
        <div className="mt-5">
          {!view.demo && !asking && progress.done < progress.total && (
            <button type="button" onClick={fill} disabled={filling} className={cx(chip, "mb-3")}>{filling ? `Reading the chapters, ${progress.done} of ${progress.total}` : "Describe the chapters"}</button>
          )}
          <ol>
            {view.chapters.map((c) => (
              <Row key={c.chapter} title={names[c.chapter] ?? c.title} minutes={c.minutes} onOpen={() => onOpen(c.start)}>
                {c.ready && <p className="mt-1 text-sm text-ivory-2">{about(c)}</p>}
                {c.quote && <p className="mt-1 line-clamp-2 font-serif text-sm text-ivory-3 italic">“{c.quote.text}”</p>}
                {view.guarded && <Reveal bookId={bookId} chapter={c.chapter} />}
              </Row>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

/** The guide as a side panel: the reader's contents list. */
export function GuideSheet({ bookId, open, language, position, onClose, onJump }: { bookId: string; open: boolean; position?: number; language?: string; onClose: () => void; onJump: (start: number) => void }) {
  return (
    <Panel open={open} onClose={onClose} title="Contents">
      <GuidePanel bookId={bookId} language={language} position={position} open onOpen={(start) => (onClose(), onJump(start))} />
    </Panel>
  );
}

/** At a chapter's end, when a path is set: where it goes next. */
export function NextOnPath({ bookId, chapter, onJump }: { bookId: string; chapter: number; onJump: (start: number) => void }) {
  const [path, setPath] = useState<Path | null>(null);
  useEffect(() => {
    let off = false;
    setPath(null);
    // ticking off the chapter returns the path; nothing comes back when there is none
    guideApi
      .view(bookId)
      .then(async (v) => {
        const at = v.path?.items.findIndex((i) => i.chapter === chapter) ?? -1;
        if (at < 0) return null;
        return (await guideApi.done(bookId, chapter)).path;
      })
      .then((p) => !off && setPath(p))
      .catch(() => {});
    return () => void (off = true);
  }, [bookId, chapter]);
  if (!path) return null;
  const next = path.items[path.items.findIndex((i) => i.chapter === chapter) + 1];
  const leave = () => (setPath(null), void guideApi.leave(bookId).catch(() => {}));
  return (
    <div className="mx-auto mt-10 max-w-md text-center">
      {next?.bridge && <p className="mb-3 text-sm text-ivory-3">From what you skip: {next.bridge}</p>}
      <div className="flex flex-wrap items-center justify-center gap-3">
        {next ? (
          <button type="button" onClick={() => onJump(next.start)} className={cx(chip, "inline-flex items-center gap-2")}>
            Next on your path: {next.title} <ArrowRight size={14} />
          </button>
        ) : (
          <p className="text-sm text-ivory-2">That was the last chapter on your path.</p>
        )}
        <button type="button" onClick={leave} className="text-sm text-ivory-3 underline hover:text-ivory">Leave path</button>
      </div>
    </div>
  );
}

/** Asked outside a book (Today, Library): a few books that fit, and each opens its own path. */
export function FindByNeed({ className, language = "en-IN" }: { className?: string; language?: string }) {
  const nav = useNavigate();
  const [need, setNeed] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [book, setBook] = useState<{ id: string; title: string } | null>(null);
  if (demoSession()) return null; // choosing a book needs the model
  const ask = (text: string) => {
    setNeed(text);
    setBusy(true);
    setErr("");
    setFound(null);
    guideApi
      .find(text, language)
      .then(setFound)
      .catch((e) => setErr(errorText(e, "Couldn't look for books.")))
      .finally(() => setBusy(false));
  };
  const add = async (gid: number, title: string) => {
    setBusy(true);
    setErr("");
    try {
      setBook({ id: (await catalogueApi.add(gid)).id, title });
    } catch (e) {
      setErr(errorText(e, "Couldn't add this book."));
    } finally {
      setBusy(false);
    }
  };
  const picks = found
    ? [
        ...found.shelf.map((b) => ({ key: b.book_id, ...b, open: () => setBook({ id: b.book_id, title: b.title }), note: "On your shelf" })),
        ...found.catalogue.map((b) => ({ key: String(b.gutenberg_id), ...b, open: () => void add(b.gutenberg_id, b.title), note: "Adds it to your shelf" })),
      ]
    : [];
  return (
    <div className={className}>
      <AskBox language={language} busy={busy} onAsk={ask} />
      {busy && <div className="mt-3"><Ink label="Looking…" /></div>}
      {err && <div className="mt-3"><ErrorLine>{err}</ErrorLine></div>}
      {found && picks.length === 0 && <p className="mt-3 text-sm text-ivory-3">Nothing here fits that yet.</p>}
      {picks.length > 0 && (
        <ul className="mt-3">
          {picks.map((b) => (
            <li key={b.key} className="flex flex-wrap items-center gap-3 border-t border-line py-3">
              <div className="min-w-0 flex-1">
                <p className="font-serif text-lg break-words text-ivory">{b.title}</p>
                <p className="text-sm text-ivory-2">{b.why}</p>
              </div>
              <Button onClick={b.open} disabled={busy} title={b.note}>Open</Button>
            </li>
          ))}
        </ul>
      )}
      <Panel open={!!book} onClose={() => setBook(null)} title={book?.title}>
        {book && <GuidePanel bookId={book.id} need={need} language={language} onOpen={(start) => nav(`/read/${book.id}?at=${start}`)} />}
      </Panel>
    </div>
  );
}
