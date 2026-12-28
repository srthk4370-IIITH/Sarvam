import { useState } from "react";
import { useT } from "@/i18n";
import { cx } from "@/ui/kit";
import { randomTip } from "./nudges";

/** One thing worth knowing, while a screen loads. */
export function LoadingTip({ className }: { className?: string }) {
  const t = useT();
  const [tip] = useState(randomTip);
  if (!tip) return null;
  return (
    <p className={cx("mx-auto max-w-sm text-center font-serif text-[15px] text-ivory-3 italic", className)}>
      <span className="text-maroon-3">{t(`nudge.${tip.id}.title`, tip.title)}</span> {t(`nudge.${tip.id}.text`, tip.text)}
    </p>
  );
}
