import { firstPaint, Season } from "@/season27/web";
import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";

import appCss from "../styles.css?url";
import { RECOVERY_REDIRECT_SCRIPT } from "@/lib/password-reset";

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

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();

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
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      // Site-wide defaults. Individual routes override these via seo().
      { title: "RentalOS — Find a rental. Manage your property." },
      {
        name: "description",
        content:
          "RentalOS helps tenants discover rooms and rental properties, and gives landlords tools to manage rent, tenants, bills and property operations.",
      },
      { property: "og:site_name", content: "RentalOS" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#111b3d" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "RentalOS" },
      { name: "mobile-web-app-capable", content: "yes" },
    ],
    scripts: [{ children: RECOVERY_REDIRECT_SCRIPT }, {children:firstPaint}],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon-512.png?v=partner-1", type: "image/png" },
      { rel: "apple-touch-icon", href: "/icon-512.png?v=partner-1" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <style>{"html[data-veil]::after{content:'';position:fixed;inset:0;background:#04112b;z-index:2147483647}html[data-veil]{overflow:hidden}"}</style>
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
  useEffect(() => {
    const clicks = new WeakMap<Element, number>();
    function guard(event: Event) {
      if (!(event.target instanceof Element)) return;
      const target = event.type === "submit" ? event.target : event.target.closest("button");
      if (
        !target ||
        target.matches(
          '[role="switch"],[role="checkbox"],[aria-pressed],[aria-expanded],[data-repeatable]',
        )
      )
        return;
      const now = performance.now();
      if (now - (clicks.get(target) ?? -Infinity) < 550) {
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      clicks.set(target, now);
    }
    document.addEventListener("click", guard, true);
    document.addEventListener("submit", guard, true);
    return () => {
      document.removeEventListener("click", guard, true);
      document.removeEventListener("submit", guard, true);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <Season><Outlet /></Season>
      <Toaster position="top-center" richColors closeButton />
    </QueryClientProvider>
  );
}
