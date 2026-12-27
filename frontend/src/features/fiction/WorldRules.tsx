import { AnimatePresence, motion } from "motion/react";
import { Plus, ScanLine, Trash2 } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type RuleFlag } from "@/lib/api-fiction";
import { Block, Button, Card, Empty, ErrorLine, Field, Ink, Kicker, Loaded, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";

/** FS3: the reader's rules for this world, held up against the page they're on. */
export default function WorldRules({ bookId, position, chapter, page }: FeatureProps) {
  const state = useLoad(() => fictionApi.rules(bookId, position), [bookId, position]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [flags, setFlags] = useState<RuleFlag[] | null>(null);
  const [err, setErr] = useState("");

  async function add() {
    if (text.trim().length < 2 || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fictionApi.addRule(bookId, text.trim(), position);
      state.setData([...(state.data ?? []), r]);
      setText("");
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function check() {
    setChecking(true);
    setFlags(null);
    setErr("");
    try {
      setFlags((await fictionApi.checkRules(bookId, chapter, page)).flags);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setChecking(false);
    }
  }
  async function remove(id: string) {
    try {
      await fictionApi.deleteRule(bookId, id);
      state.setData((state.data ?? []).filter((r) => r.id !== id));
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <Loaded state={state} label="opening your notebook…">
      {(rules) => (
        <Block
          kicker="RULES NOTEBOOK"
          title="How this world works"
          aside={
            rules.length > 0 && (
              <Button onClick={() => void check()} disabled={checking}>
                <ScanLine size={14} /> Check this page
              </Button>
            )
          }
        >
          {checking && <Ink label="holding this page up against your rules…" />}
          <AnimatePresence>
            {flags && (
              <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="space-y-2">
                {flags.length ? (
                  flags.map((f) => (
                    <div key={f.rule_id} className="rounded-xl border border-maroon-3/60 bg-maroon/15 p-3">
                      <p className="font-serif text-lg text-ivory">{f.prompt}</p>
                      <p className="font-serif text-sm text-ivory-2 italic">“{f.rule}”</p>
                      <Kicker>{`${Math.round(f.probability * 100)}% sure`}</Kicker>
                    </div>
                  ))
                ) : (
                  <p className="font-serif text-[15px] text-ivory-2">Nothing on this page bends your rules.</p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
          {err && <ErrorLine>{err}</ErrorLine>}
          {!rules.length && <Empty>Write a rule the moment you notice one: “Magic always costs a memory.”</Empty>}
          <ol className="space-y-2">
            {rules.map((r, i) => (
              <li key={r.id}>
                <Card i={i} tone="yours">
                  <div className="flex items-start gap-3">
                    <span className="readout pt-1">§{i + 1}</span>
                    <div className="flex-1">
                      <p className="font-serif text-[16px] text-ivory">{r.text}</p>
                      {r.breaks.length > 0 && <p className="readout mt-1">BENT {r.breaks.length}× · CH {r.breaks.map((b) => b.chapter).join(", ")}</p>}
                    </div>
                    <button aria-label="Delete rule" onClick={() => void remove(r.id)} className="text-ivory-3 hover:text-ivory">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </Card>
              </li>
            ))}
          </ol>
          <Field value={text} onChange={setText} placeholder="A rule of this world, in your words" onSubmit={() => void add()} />
          <Button tone="wax" disabled={busy || text.trim().length < 2} onClick={() => void add()}>
            <Plus size={14} /> Write it down
          </Button>
        </Block>
      )}
    </Loaded>
  );
}
