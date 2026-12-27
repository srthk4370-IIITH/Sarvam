import { StrictMode, useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createBrowserRouter } from "react-router";
import "@fontsource/eb-garamond/400.css";
import "@fontsource/eb-garamond/400-italic.css";
import "@fontsource/eb-garamond/500.css";
import "@fontsource/eb-garamond/600.css";
import "@fontsource-variable/manrope";
import "@fontsource-variable/jetbrains-mono";
import "./index.css";
import { a11y, applyAccessibility } from "./features/you/a11y";
import { youApi } from "@/lib/api-you";
import { Shell } from "@/shell/Shell";
import { Today } from "@/pages/Today";
import { Library } from "@/pages/Library";
import { You } from "@/pages/You";
import { ReaderPage } from "@/reader/ReaderPage";
import { BrainPage } from "@/brain/BrainPage";
import { NoteProvider } from "@/ui/kit";

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: "/", element: <Today /> },
      { path: "/library", element: <Library /> },
      { path: "/you", element: <You /> },
    ],
  },
  { path: "/read/:id", element: <ReaderPage /> },
  { path: "/read/:id/brain", element: <BrainPage /> },
]);

// remember the reader's mode (dark first)
document.documentElement.dataset.mode = localStorage.getItem("bb:mode") === "\"light\"" ? "light" : "dark";

/** PE7 on every route: the saved settings apply at start, and "less motion" stops JS animations too. */
function A11yRoot({ children }: { children: React.ReactNode }) {
  const [still, setStill] = useState(() => !!a11y().reduce_motion);
  useEffect(() => {
    youApi.profile().then((p) => applyAccessibility(p.accessibility)).catch(() => {});
    const on = (e: Event) => setStill(!!(e as CustomEvent<{ reduce_motion: boolean }>).detail?.reduce_motion);
    addEventListener("bb:a11y", on);
    return () => removeEventListener("bb:a11y", on);
  }, []);
  return <MotionConfig reducedMotion={still ? "always" : "user"}>{children}</MotionConfig>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <NoteProvider>
      <A11yRoot>
        <RouterProvider router={router} />
      </A11yRoot>
    </NoteProvider>
  </StrictMode>,
);
