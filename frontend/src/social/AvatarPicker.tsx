/** Your picture: choose one, move and zoom it inside the circle, or take the Google one. */
import { useEffect, useRef, useState } from "react";
import { social, type UserCard } from "@/lib/api-social";
import { Button, useNote } from "@/ui/kit";
import { watchAccount } from "./auth";
import { Avatar, Dialog, useAct } from "./common";

const BOX = 256; // the circle on screen, and the square sent up

export function AvatarPicker({ user }: { user: UserCard }) {
  const [url, setUrl] = useState(user.avatar_url ?? null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const act = useAct();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => watchAccount((a) => setPhoto(a?.photo ?? null)), []);
  const saved = (next: string | null) => {
    setUrl(next);
    dispatchEvent(new Event("bb:me"));
  };
  return (
    <div className="flex items-center gap-4">
      <Avatar user={{ ...user, avatar_url: url }} size={64} link={false} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => input.current?.click()}>
          Choose a picture
        </Button>
        {photo && photo !== url && (
          <Button type="button" tone="quiet" onClick={() => void act(async () => (await social.patchMe({ avatar_url: photo }), saved(photo)))}>
            Use my Google photo
          </Button>
        )}
        {url && (
          <Button type="button" tone="quiet" onClick={() => void act(async () => (await social.removeAvatar(), saved(null)))}>
            Remove
          </Button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />
      <Dialog open={!!file} onClose={() => setFile(null)} title="Your picture">
        {file && (
          <Crop
            file={file}
            onDone={(next) => {
              setFile(null);
              saved(next);
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function Crop({ file, onDone }: { file: File; onDone: (url: string) => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [at, setAt] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  const act = useAct();
  const say = useNote();
  useEffect(() => {
    const src = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => say("That picture couldn't be read.", "wax");
    i.src = src;
    return () => URL.revokeObjectURL(src);
  }, [file, say]);

  const scale = img ? (BOX / Math.min(img.width, img.height)) * zoom : 1;
  // the picture can never leave a gap inside the circle
  const clamp = (p: { x: number; y: number }) => {
    if (!img) return p;
    const mx = (img.width * scale - BOX) / 2;
    const my = (img.height * scale - BOX) / 2;
    return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
  };
  const pos = clamp(at);
  useEffect(() => {
    const g = canvas.current?.getContext("2d");
    if (!g || !img) return;
    const w = img.width * scale;
    const h = img.height * scale;
    g.clearRect(0, 0, BOX, BOX);
    g.drawImage(img, (BOX - w) / 2 + pos.x, (BOX - h) / 2 + pos.y, w, h);
  }, [img, scale, pos.x, pos.y]);

  return (
    <div className="space-y-4">
      <canvas
        ref={canvas}
        width={BOX}
        height={BOX}
        tabIndex={0}
        aria-label="Drag or use the arrow keys to move the picture"
        className="mx-auto block cursor-grab touch-none rounded-full border border-line-2"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          from.current = { x: e.clientX - pos.x, y: e.clientY - pos.y };
        }}
        onPointerMove={(e) => from.current && setAt(clamp({ x: e.clientX - from.current.x, y: e.clientY - from.current.y }))}
        onPointerUp={() => (from.current = null)}
        onKeyDown={(e) => {
          const d = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
          if (!d) return;
          e.preventDefault();
          setAt(clamp({ x: pos.x + d[0], y: pos.y + d[1] }));
        }}
      />
      <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} aria-label="Zoom" className="w-full accent-[#b02a40]" />
      <div className="flex justify-end">
        <Button
          type="button"
          tone="wax"
          disabled={!img || busy}
          onClick={() => {
            setBusy(true);
            canvas.current?.toBlob(async (blob) => {
              const r = blob && (await act(() => social.setAvatar(blob)));
              setBusy(false);
              if (r) onDone(r.avatar_url);
            }, "image/png");
          }}
        >
          {busy ? "Saving…" : "Use this"}
        </Button>
      </div>
    </div>
  );
}
