/** One voice at a time: plays a base64 clip, a data URL or a server file (which needs X-User). */
import { fileUrl } from "@/lib/api-you";

let current: HTMLAudioElement | null = null;
let ticket = 0;

export function stopClip() {
  ticket++;
  current?.pause();
  if (current?.src.startsWith("blob:")) URL.revokeObjectURL(current.src);
  current = null;
}

export async function playClip(src: string, onEnd?: () => void): Promise<void> {
  stopClip();
  const mine = ticket;
  const isPath = /^(https?:|\/(books|social|feed|forum|audio|media)\/)/.test(src);
  const url = src.startsWith("data:") ? src : isPath ? await fileUrl(src) : `data:audio/wav;base64,${src}`;
  if (mine !== ticket) return;
  const a = new Audio(url);
  current = a;
  a.onended = () => onEnd?.();
  await a.play();
}
