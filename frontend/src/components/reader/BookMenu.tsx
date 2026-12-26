"use client";

import { Camera, Download, Mail, MessagesSquare, RotateCcw, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { companionApi, errorText, isComingSoon, type ExportJob, type Language, type Traits } from "@/lib/api";
import { Button, ComingSoon, Dots, ErrorNote, Kbd, Sheet } from "@/components/ui";

/** Everything that isn't on the bar lives here, one tap away and out of sight. */
export function BookMenu({
  open,
  onClose,
  bookId,
  chapter,
  languages,
  defaultLanguage,
  onTalk,
  onEnvelopes,
  onPreviously,
  onSnap,
}: {
  open: boolean;
  onClose: () => void;
  bookId: string;
  chapter: number;
  languages: Language[];
  defaultLanguage: string;
  onTalk: () => void;
  onEnvelopes: () => void;
  onPreviously: () => void;
  onSnap: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="This book" kicker="Tools">
      <ul className="-mx-2 mb-8">
        <Item icon={<MessagesSquare size={16} />} label="Talk to a character" kbd="T" onClick={onTalk} />
        <Item icon={<Mail size={16} />} label="Sealed envelopes" kbd="E" onClick={onEnvelopes} />
        <Item icon={<RotateCcw size={16} />} label="Previously in…" kbd="R" onClick={onPreviously} />
        <Item icon={<Camera size={16} />} label="Snap the paper page I'm on" kbd="P" onClick={onSnap} />
      </ul>
      <Export bookId={bookId} languages={languages} defaultLanguage={defaultLanguage} />
      <Insight bookId={bookId} chapter={chapter} />
      <section className="mt-10">
        <div className="label mb-3">Keys</div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs text-text-2">
          {[
            ["← →", "Turn the page"],
            ["A", "Ask"],
            ["B", "Book Brain"],
            ["H", "Hmm pin"],
            ["L", "Listen"],
            ["M", "Music"],
            ["Esc", "Close"],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-2">
              <dt>{v}</dt>
              <dd>
                <Kbd>{k}</Kbd>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </Sheet>
  );
}

function Item({ icon, label, kbd, onClick }: { icon: ReactNode; label: string; kbd?: string; onClick: () => void }) {
  return (
    <li>
      <button
        onClick={onClick}
        className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left text-sm text-text transition hover:bg-surface-2"
      >
        <span className="text-text-3">{icon}</span>
        <span className="flex-1">{label}</span>
        {kbd && <Kbd>{kbd}</Kbd>}
      </button>
    </li>
  );
}

function Export({
  bookId,
  languages,
  defaultLanguage,
}: {
  bookId: string;
  languages: Language[];
  defaultLanguage: string;
}) {
  const [lang, setLang] = useState(defaultLanguage === "en-IN" ? "hi-IN" : "en-IN");
  const [format, setFormat] = useState<"epub" | "pdf">("epub");
  const [job, setJob] = useState<{ id: string; status: ExportJob } | null>(null);
  const [err, setErr] = useState("");
  const [soon, setSoon] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  async function start() {
    setErr("");
    try {
      const { job_id } = await companionApi.exportBook(bookId, lang, format);
      setJob({ id: job_id, status: { status: "queued", progress: 0 } });
      timer.current = setInterval(async () => {
        try {
          const s = await companionApi.exportStatus(job_id);
          setJob({ id: job_id, status: s });
          if (["done", "ready", "complete", "completed", "failed", "error"].includes(s.status) && timer.current)
            clearInterval(timer.current);
        } catch (e) {
          setErr(errorText(e));
          if (timer.current) clearInterval(timer.current);
        }
      }, 2000);
    } catch (e) {
      if (isComingSoon(e)) setSoon(true);
      else setErr(errorText(e));
    }
  }

  const done = job && ["done", "ready", "complete", "completed"].includes(job.status.status);
  const failed = job && ["failed", "error"].includes(job.status.status);
  const p = job?.status.progress ?? 0;
  const frac = p > 1 ? p / 100 : p;

  return (
    <section className="rounded-2xl border border-line p-5">
      <div className="label mb-1">Export</div>
      <p className="mb-4 font-serif text-lg text-text">This book, in another language</p>
      {soon ? (
        <ComingSoon what="Export" />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              aria-label="Export language"
              className="rounded-lg border border-line-2 bg-ink-2 px-3 py-2 text-sm text-text"
            >
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as "epub" | "pdf")}
              aria-label="Export format"
              className="rounded-lg border border-line-2 bg-ink-2 px-3 py-2 text-sm text-text"
            >
              <option value="epub">EPUB</option>
              <option value="pdf">PDF</option>
            </select>
            <Button variant="ghost" onClick={start} disabled={!!job && !done && !failed}>
              Export
            </Button>
          </div>
          {job && !done && !failed && (
            <div className="mt-4 space-y-2">
              <div className="h-[2px] overflow-hidden rounded bg-line">
                <div className="h-full bg-glow transition-all" style={{ width: `${Math.max(frac * 100, 3)}%` }} />
              </div>
              <Dots label={`Translating… ${Math.round(frac * 100)}%`} />
            </div>
          )}
          {done && (
            <a
              href={companionApi.exportUrl(job.id)}
              className="mt-4 inline-flex items-center gap-2 text-sm text-glow hover:text-glow-2"
            >
              <Download size={14} /> Download your edition
            </a>
          )}
          {failed && <p className="mt-3 text-sm text-[#f1c9c2]">{job.status.error ?? job.status.detail ?? "Export failed."}</p>}
          {err && (
            <div className="mt-3">
              <ErrorNote>{err}</ErrorNote>
            </div>
          )}
          <p className="mt-3 text-[11px] text-text-3">For your private use only.</p>
        </>
      )}
    </section>
  );
}

function Insight({ bookId, chapter }: { bookId: string; chapter: number }) {
  const [state, setState] = useState<"idle" | "loading" | "soon" | "error">("idle");
  const [traits, setTraits] = useState<Traits | null>(null);
  const [err, setErr] = useState("");

  async function load() {
    setState("loading");
    try {
      setTraits(await companionApi.traits(bookId, chapter));
      setState("idle");
    } catch (e) {
      if (isComingSoon(e)) setState("soon");
      else {
        setErr(errorText(e));
        setState("error");
      }
    }
  }

  return (
    <section className="mt-4 rounded-2xl border border-line p-5">
      <div className="label mb-1">Why these tools?</div>
      {!traits && state === "idle" && (
        <Button variant="quiet" onClick={load} className="px-0">
          <Sparkles size={14} /> See what&apos;s switched on for this chapter
        </Button>
      )}
      {state === "loading" && <Dots label="Reading the chapter's shape…" />}
      {state === "soon" && <ComingSoon what="Chapter insight" />}
      {state === "error" && <ErrorNote onRetry={load}>{err}</ErrorNote>}
      {traits && (
        <div className="mt-2 space-y-3">
          {traits.genre && <p className="font-serif text-lg text-text capitalize">{traits.genre}</p>}
          <div className="flex flex-wrap gap-2">
            {(traits.active ?? []).map((a) => (
              <span
                key={a.feature}
                title={a.why}
                className="rounded-full border border-line-2 px-3 py-1 text-xs text-text-2"
              >
                {a.feature}
              </span>
            ))}
          </div>
          {(traits.active ?? []).filter((a) => a.why).map((a) => (
            <p key={a.feature} className="text-xs text-text-3">
              <span className="text-text-2">{a.feature}:</span> {a.why}
            </p>
          ))}
        </div>
      )}
    </section>
  );
}
