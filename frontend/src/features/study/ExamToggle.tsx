import { useState } from "react";
import { local } from "@/lib/local";
import { Button } from "../kit";

/** Textbook "make it click" switch for the Aa sheet: stored in bb:reading-prefs.exam. */
export default function ExamToggle() {
  const [on, setOn] = useState(() => !!local.get<{ exam?: boolean }>("reading-prefs", {}).exam);
  function flip() {
    local.set("reading-prefs", { ...local.get<object>("reading-prefs", {}), exam: !on });
    setOn(!on);
    window.dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "bb:reading-prefs" } }));
  }
  return (
    <Button tone={on ? "wax" : "quiet"} aria-pressed={on} onClick={flip}>
      Exam mode: make it click {on ? "on" : "off"}
    </Button>
  );
}
