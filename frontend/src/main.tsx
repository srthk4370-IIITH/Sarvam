import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider, createBrowserRouter } from "react-router";
import "@fontsource/eb-garamond/400.css";
import "@fontsource/eb-garamond/400-italic.css";
import "@fontsource/eb-garamond/500.css";
import "@fontsource/eb-garamond/600.css";
import "@fontsource-variable/manrope";
import "@fontsource-variable/jetbrains-mono";
import "./index.css";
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

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <NoteProvider>
      <RouterProvider router={router} />
    </NoteProvider>
  </StrictMode>,
);
