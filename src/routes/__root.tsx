import { SessionEnforcement } from "@/components/session-enforcement";
import { MemberTextManager } from "@/components/member-text-editor";
import { checkSiteAccess } from "@/lib/moderation.functions";
import { Toaster } from "@/components/ui/sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  redirect,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { AccountSessionContext, RecoverySessionContext } from "@/components/account-session";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: async ({ location }) => {
    if (location.pathname === "/" || location.pathname.startsWith("/lovable/")) return;
    try { await checkSiteAccess(); }
    catch { throw redirect({ to: "/" }); }
  },
  head: () => ({
    // Replace these placeholders with the app's name and description when first building the app.
    // Each content route, / included, must still set its own head(). Never add og:image or
    // twitter:image here: every page without its own would inherit the root's preview image.
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "The Reference Standard" },
      {
        name: "description",
        content:
          "TRS is an independent community for harm reduction, sobriety, personal accountability, and mutual support — building a stronger community together.",
      },
      { name: "author", content: "The Reference Standard" },
      { property: "og:title", content: "The Reference Standard" },
      {
        property: "og:description",
        content:
          "Harm reduction. Sobriety. Personal accountability. Mutual support. An independent community building something stronger together.",
      },
      { property: "og:type", content: "website" },
      { name: "theme-color", content: "#0a0a0f" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@TheRefStandard" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=JetBrains+Mono&display=swap" },
      { rel: "icon", href: "/favicon.png", type: "image/png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

// Runs before the first paint: a returning member's saved sign-in marks the page so the home page can
// hold the room its members-only block needs, instead of pushing everything down a moment later.
// It is only a layout hint; the real sign-in check below corrects it and nothing is shown because of it.
const MEMBER_HINT_SCRIPT = `try{for(var i=0;i<localStorage.length;i++){if(/^sb-.*-auth-token$/.test(localStorage.key(i)||"")){document.documentElement.setAttribute("data-member","");break}}}catch(e){}`;


function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MEMBER_HINT_SCRIPT }} />
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [recovery, setRecovery] = useState(false);
  // True once the saved sign-in has really been checked; until then the hint above stands in for it.
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (!checked) return;
    // After the page has redrawn for the real answer, replace the hint with it and reveal held pages.
    const root = document.documentElement;
    root.toggleAttribute("data-member", Boolean(user));
    root.setAttribute("data-member-checked", "");
  }, [checked, user]);
  useEffect(() => {
    let active = true;
    if (new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") setRecovery(true);
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") { setRecovery(true); setUser(session?.user ?? null); return; }
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      setUser(session?.user ?? null);
      setChecked(true);
      if (event === "SIGNED_OUT") setRecovery(false);
      void router.invalidate();
      if (event !== "SIGNED_OUT") void queryClient.invalidateQueries();
    });
    void supabase.auth.getUser().then(({ data }) => { if (active) { setUser(data.user); setChecked(true); } }).catch(() => { if (active) setChecked(true); });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [queryClient, router]);

  return (
    <QueryClientProvider client={queryClient}>
      <AccountSessionContext.Provider value={user}>
      <RecoverySessionContext.Provider value={recovery}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <SessionEnforcement />
      <Outlet />
      <PublicTextManager />
      <Toaster />
      </RecoverySessionContext.Provider>
      </AccountSessionContext.Provider>
    </QueryClientProvider>
  );
}

function PublicTextManager() {
  const memberPage = useRouterState({ select: state => state.matches.some(match => match.routeId === "/_authenticated") });
  return memberPage ? null : <MemberTextManager />;
}
