import { motion } from "motion/react";
import { BookmarkPlus, Check } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi } from "@/lib/api-fiction";
import { Scramble } from "@/ui/fx";
import { Block, BookQuote, Button, Empty, ErrorLine, Kicker, Loaded, Outside, useLoad } from "../kit";
import type { FeatureProps } from "../types";

/** C1: what a word means in this sentence, and keep it for the word bank (C6). */
export default function OldWords({ bookId, chapter, page, position, language, selection }: FeatureProps) {
  const picked = selection?.text.trim().split(/\s+/).map((w) => w.replace(/^[^\p{L}]+|[^\p{L}\p{M}]+$/gu, "")).filter(Boolean) ?? [];
  const [word, setWord] = useState(picked.length === 1 ? picked[0] : "");
  const list = useLoad(() => fictionApi.oldWords(bookId, chapter, page), [bookId, chapter, page]);
  const inLine = picked.length > 1 ? picked.filter((w) => w.length > 3) : [];
  return (
    <Block kicker="OLD WORDS" title={word ? <Scramble key={word} text={word} /> : "Which word?"}>
      {inLine.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {inLine.map((w, i) => (
            <Button key={`${w}-${i}`} tone={w === word ? "wax" : "ghost"} onClick={() => setWord(w)}>
              {w}
            </Button>
          ))}
        </div>
      )}
      {word && <Meaning key={word} bookId={bookId} word={word} position={selection?.position ?? position} language={language} />}
      <p className="text-sm text-ivory-3">To keep a word, tap it below and press Keep this word. While reading, you can also hold a line and choose Keep this word.</p>
      <Kicker>old words on this page</Kicker>
      <Loaded state={list} label="finding old words…">
        {(d) =>
          d.words.length ? (
            <div className="flex flex-wrap gap-1.5">
              {d.words.map((w, i) => (
                <motion.button
                  key={w.word}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  onClick={() => setWord(w.word)}
                  title={w.meaning}
                  className="rounded-full border border-line-2 px-3 py-1 font-serif text-[15px] text-ivory-2 hover:text-ivory"
                >
                  {w.word}
                </motion.button>
              ))}
            </div>
          ) : (
            <Empty>No old words on this page.</Empty>
          )
        }
      </Loaded>
    </Block>
  );
}

function Meaning({ bookId, word, position, language }: { bookId: string; word: string; position: number; language: string }) {
  const state = useLoad(() => fictionApi.word(bookId, word, position, language), [bookId, word, position, language]);
  const [kept, setKept] = useState<"idle" | "saving" | "kept">("idle");
  const [err, setErr] = useState("");
  return (
    <Loaded state={state} label="looking it up in this sentence…">
      {(d) => (
        <div className="space-y-2">
          <Kicker>{d.part_of_speech || "meaning"}</Kicker>
          <p className="font-serif text-xl leading-snug text-ivory">{d.meaning}</p>
          {d.modern_word && <p className="text-sm text-ivory-2">today: <span className="font-serif text-base text-ivory">{d.modern_word}</span></p>}
          {d.meaning_translated && <p className="text-sm text-ivory-2">{d.meaning_translated}</p>}
          {d.sentence && <BookQuote text={d.sentence} />}
          <div className="flex items-center justify-between gap-2">
            <Outside>DICTIONARY</Outside>
            <Button
              disabled={kept !== "idle"}
              onClick={async () => {
                setKept("saving");
                setErr("");
                try {
                  await fictionApi.addWord(bookId, word, d.meaning, d.sentence, position);
                  setKept("kept");
                } catch (e) {
                  setErr(errorText(e));
                  setKept("idle");
                }
              }}
            >
              {kept === "kept" ? <Check size={13} /> : <BookmarkPlus size={13} />} {kept === "kept" ? "Kept" : "Keep this word"}
            </Button>
          </div>
          {err && <ErrorLine>{err}</ErrorLine>}
        </div>
      )}
    </Loaded>
  );
}
