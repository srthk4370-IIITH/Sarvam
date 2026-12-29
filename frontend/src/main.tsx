import { StrictMode, Suspense, lazy, useEffect, useState } from "react";
import { MotionConfig } from "motion/react";
import { createRoot } from "react-dom/client";
import { Link, RouterProvider, createBrowserRouter } from "react-router";
import { Presenter } from "@/present/Presenter";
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
import { AuthGate } from "@/auth/AuthGate";
import { demoSession, initAuth } from "@/social/auth";
import { DemoHome } from "@/auth/demo";
import { HandleHost } from "@/social/HandleHost";
import { I18nProvider } from "@/i18n";
import { screens, warmOnIntent } from "@/lib/warm";
import { Broken, ErrorBoundary } from "@/ui/ErrorBoundary";
// B6: each screen loads when it's opened, so the first page is quick (and starts loading on intent)
warmOnIntent();
// the app was opened from the kept shell and a newer deploy no longer has one of its files
addEventListener("vite:preloadError", () => {
  if (sessionStorage.getItem("bb-reloaded")) return;
  sessionStorage.setItem("bb-reloaded", "1");
  location.reload();
});
const Today = lazy(() => screens.today().then((m) => ({ default: m.Today })));
const Library = lazy(() => screens.library().then((m) => ({ default: m.Library })));
const You = lazy(() => screens.you().then((m) => ({ default: m.You })));
const ReaderPage = lazy(() => screens.reader().then((m) => ({ default: m.ReaderPage })));
const BrainPage = lazy(() => import("@/brain/BrainPage").then((m) => ({ default: m.BrainPage })));
const BookPage = lazy(() => screens.book().then((m) => ({ default: m.BookPage })));
const Community = lazy(screens.community);
const CommunityWork = lazy(() => import("@/social/CommunityWork"));
const PostPage = lazy(() => import("@/social/PostPage"));
const Chats = lazy(screens.chats);
const Profile = lazy(() => import("@/social/Profile"));
const Join = lazy(() => import("@/social/Join"));
const LinePage = lazy(() => import("@/social/LinePage"));
const RoomGuide = lazy(() => import("@/moments/RoomGuide"));
const MemoryPage = lazy(() => import("@/memory/MemoryPage"));
const wait = (el: React.ReactNode) => <Suspense fallback={<div className="grid min-h-dvh place-content-center justify-items-center gap-4 p-6"><span className="readout animate-pulse">OPENING…</span><LoadingTip /></div>}>{el}</Suspense>;
import { NoteProvider } from "@/ui/kit";
import { LoadingTip } from "@/moments/Tip";

const NotFound = () => (
  <div className="mx-auto max-w-md space-y-4 p-8 text-center">
    <p className="font-serif text-2xl text-ivory">There is no page at this address.</p>
    <Link to="/" className="text-sm text-maroon-3 underline">Back to Today</Link>
  </div>
);

// set by a full page load both ways, so it can be read once
const demo = !!demoSession();

const router = createBrowserRouter([
  {
    element: demo ? <DemoHome /> : <Shell />,
    errorElement: <Broken />,
    children: [
      // a screen that breaks keeps the header and menu
      {
        errorElement: <Broken />,
        children: [
      { path: "/", element: wait(<Today />) },
      { path: "/library", element: wait(<Library />) },
      { path: "/you", element: wait(<You />) },
      { path: "/book/:gid", element: wait(<BookPage />) },
      { path: "/book/shelf/:bookId", element: wait(<BookPage />) },
      { path: "/community", element: wait(<Community />) },
      { path: "/community/:workId", element: wait(<CommunityWork />) },
      { path: "/post/:id", element: wait(<PostPage />) },
      { path: "/room-guide", element: wait(<RoomGuide />) },
      { path: "/you/memory", element: wait(<MemoryPage />) },
      // /chats stays working for old links; chats belong to Community
      { path: "/chats", element: wait(<Chats />) },
      { path: "/chats/:id", element: wait(<Chats />) },
      { path: "/u/:handle", element: wait(<Profile />) },
      { path: "/join/:code", element: wait(<Join />) },
      { path: "*", element: <NotFound /> },
        ],
      },
    ],
  },
  { path: "/read/:id", element: wait(<ReaderPage />), errorElement: <Broken /> },
  { path: "/read/:id/brain", element: demo ? <DemoHome /> : wait(<BrainPage />), errorElement: <Broken /> },
]);

// a line someone sent is read without signing in: no gate, no shell, nothing asked of the server but the line
const sentLine = location.pathname.match(/^\/l\/([^/]+)\/?$/)?.[1];

// sign-in first: set up before the first request so it carries the token
if (!sentLine) void initAuth()?.catch(() => {});

// remember the reader's mode (dark first)
{
  const saved = (localStorage.getItem("bb:mode") ?? "").replace(/"/g, "");
  document.documentElement.dataset.mode = saved === "light" || saved === "sepia" ? saved : "dark";
}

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
    <ErrorBoundary>
    {sentLine ? (
      wait(<LinePage code={sentLine} />)
    ) : (
    <NoteProvider>
      <AuthGate>
        <I18nProvider>
          <A11yRoot>
            <RouterProvider router={router} />
            {/* demo branch only: ?present walks the room feature by feature */}
            {!demo && <Presenter navigate={(to) => void router.navigate(to)} path={() => router.state.location.pathname} />}
            <ErrorBoundary fallback={null}>
              {!demo && <HandleHost />}
            </ErrorBoundary>
          </A11yRoot>
        </I18nProvider>
      </AuthGate>
    </NoteProvider>
    )}
    </ErrorBoundary>
  </StrictMode>,
);
