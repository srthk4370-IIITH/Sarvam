/** The Library's "add a book" sheet: upload or scan, confirm the title, watch the brain wake. */
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button, Choice } from "../kit";
import type { FeatureProps } from "../types";
import { DigitiseFlow } from "./Digitise";
import { LangPick } from "./lib";
import { MetaConfirm } from "./MetaConfirm";
import { ShelfUpload } from "./ShelfUpload";
import { WakingBrain } from "./WakingBrain";

export function AddBookSheet({ language = "en-IN", onOpen }: { language?: string; onOpen: (bookId: string) => void }) {
  const [way, setWay] = useState<"file" | "scan">("file");
  const [lang, setLang] = useState(language);
  const [added, setAdded] = useState("");
  if (added)
    return (
      <div className="space-y-5">
        <MetaConfirm bookId={added} />
        <WakingBrain bookId={added} onRead={() => onOpen(added)} />
        <Button tone="quiet" onClick={() => setAdded("")}>Add another</Button>
      </div>
    );
  return (
    <div className="space-y-4">
      <Choice id="add-way" value={way} onChange={setWay} options={[{ id: "file", label: "A file" }, { id: "scan", label: "Scan pages" }]} />
      <LangPick value={lang} onChange={setLang} label="Book is in" />
      {way === "file" ? <ShelfUpload language={lang} onOpen={onOpen} onAdded={setAdded} /> : <DigitiseFlow language={lang} onDone={setAdded} />}
    </div>
  );
}

export default function AddBook({ language, onClose }: FeatureProps) {
  const navigate = useNavigate();
  return <AddBookSheet language={language} onOpen={(id) => (onClose(), navigate(`/read/${id}`))} />;
}
