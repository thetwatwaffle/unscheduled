/** Full-screen page that hosts PROJECT: UNSCHEDULED. The engine and game code load only here. */
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { GAME_TITLE, isDevMode } from "@/games/project-unscheduled/config";
import { DevPanel } from "./DevPanel";
import { PRIVATE_FILES_RENEW_MS } from "@/components/games/private-game-files";
import { loadGameAssetUrls } from "./game-assets";

export function ProjectUnscheduledPage() {
  const host = useRef<HTMLDivElement>(null);
  const [dev] = useState(isDevMode);
  const [failed, setFailed] = useState(false);
  // During a run the game has its own pause menu with "Exit to games", so the page link steps aside for the HUD.
  const [hud, setHud] = useState(false);
  const navigate = useNavigate();
  const leave = useRef(() => undefined as void);
  leave.current = () => void navigate({ to: "/games" });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;
    let renew: number | undefined;
    // Phaser and every scene arrive in their own chunk, so no other page ever downloads them.
    // The artwork is members-only: its private addresses are fetched with this member's session before the game starts.
    Promise.all([import("@/games/project-unscheduled/createGame"), import("@/games/project-unscheduled/assetUrls"), loadGameAssetUrls()])
      .then(([{ createGame }, { setAssetUrls }, urls]) => {
        if (cancelled) return;
        setAssetUrls(urls);
        // Private addresses are short-lived: keep them fresh for music and sound that load later in the run.
        renew = window.setInterval(() => { loadGameAssetUrls().then((next) => { if (!cancelled) setAssetUrls(next); }).catch(() => undefined); }, PRIVATE_FILES_RENEW_MS);
        const game = createGame(el, { exit: () => leave.current(), hudShown: setHud });
        destroy = () => game.destroy(true);
        // Test hook, only with ?dev=1.
        if (isDevMode()) (window as unknown as { __game?: unknown }).__game = game;
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (renew !== undefined) window.clearInterval(renew);
      destroy?.();
    };
  }, []);

  // No page scroll while the game is open; restored on leave.
  useEffect(() => {
    const { documentElement: html, body } = document;
    const before = { html: html.style.overflow, body: body.style.overflow };
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    return () => {
      html.style.overflow = before.html;
      body.style.overflow = before.body;
    };
  }, []);

  return (
    <div style={{ position: "fixed", inset: 0, width: "100vw", height: "100dvh", background: "#000", overflow: "hidden", touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", overscrollBehavior: "none", zIndex: 50 }} onContextMenu={(e) => e.preventDefault()}>
      <div ref={host} data-testid="game-host" aria-label={GAME_TITLE} style={{ width: "100%", height: "100%" }} />
      {failed && <p role="alert" className="absolute inset-0 grid place-items-center p-6 text-center text-foreground">The game could not load. Please refresh the page.</p>}
      {!hud && <Link to="/games" className="absolute right-2 top-2 z-10 inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border bg-background/90 px-3 text-sm font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring" style={{ touchAction: "auto" }}>
        <ArrowLeft aria-hidden className="size-4" />Games
      </Link>}
      {dev && <DevPanel />}
    </div>
  );
}
