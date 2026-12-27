import { Camera, Check, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { readingApi, type CaptureCheck as Result } from "@/lib/api-reading";
import { Button, ErrorLine, Ink, Kicker, Reveal } from "../kit";
import { useAction } from "./lib";

/** 1.3: check a page photo (blur, light, tilt, spreads) before it costs a Vision call. */
export function CaptureCheckCard({ onAccept, acceptLabel = "Use this photo" }: { onAccept: (file: File) => void; acceptLabel?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const call = useAction<Result>();
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const check = (f: File) => void call.run(() => readingApi.captureCheck(f, f.name));
  const res = call.busy ? null : call.data;
  return (
    <div className="space-y-3">
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setFile(f);
          setPreview(URL.createObjectURL(f));
          call.setData(null);
          check(f);
        }}
      />
      {!file ? (
        <button onClick={() => input.current?.click()} className="flex w-full flex-col items-center gap-2 rounded-xl border border-dashed border-line-2 py-8 text-ivory-2 hover:border-maroon-3/60 hover:text-ivory">
          <Camera size={22} />
          <span className="font-serif text-lg">Photograph the page, or choose one</span>
          <Kicker>BLUR, LIGHT AND TILT ARE CHECKED FIRST</Kicker>
        </button>
      ) : (
        <>
          <img src={preview} alt="Your page photo" className="max-h-64 w-full rounded-xl border border-line object-contain" />
          {call.busy && <Ink label="checking the photo…" />}
          {call.error && <ErrorLine onRetry={() => check(file)}>{call.error}</ErrorLine>}
          {res && (
            <Reveal show>
              <p className="flex items-center gap-2 font-serif text-lg text-ivory">
                {res.ok ? <Check size={16} /> : <RotateCcw size={16} />} {res.ok ? "Clear enough to read." : "This one is worth retaking."}
              </p>
              {res.issues.map((i) => <p key={i.code} className="text-sm text-ivory-2">{i.message}</p>)}
              <p className="readout mt-1 text-[10px]">SHARPNESS {Math.round(res.metrics.sharpness)} · TILT {res.metrics.skew_degrees}°{res.metrics.spread ? " · 2 PAGES" : ""}</p>
            </Reveal>
          )}
          <div className="flex gap-2">
            <Button tone="ghost" onClick={() => input.current?.click()}><RotateCcw size={13} /> Retake</Button>
            {(res || call.error) && <Button tone={res?.ok ? "wax" : "quiet"} onClick={() => onAccept(file)}>{res?.ok ? acceptLabel : "Use it anyway"}</Button>}
          </div>
        </>
      )}
    </div>
  );
}
