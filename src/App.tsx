import {
  RouterProvider,
  createRouter,
  createRoute,
  createRootRoute,
  Outlet,
} from "@tanstack/react-router";
import { Suspense, lazy } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useArchetypeTheme } from "@/hooks/useArchetypeTheme";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import TitleScreen from "./pages/TitleScreen";
import NotFound from "./pages/NotFound";

const NewGame = lazy(() => import("./pages/NewGame"));
const Dashboard = lazy(() => import("./pages/Dashboard"));

/**
 * Honest lazy-route loading state: a full-viewport restrained indicator so the
 * layout does not jump when the chunk resolves. No fabricated progress
 * theatre — just an honest "loading" in the design system's voice.
 */
const RouteLoadingFallback = () => (
  <div className="flex min-h-screen items-center justify-center bg-background">
    <p className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground">
      Loading
    </p>
  </div>
);

const rootRoute = createRootRoute({
  component: () => (
    <>
      <Suspense fallback={<RouteLoadingFallback />}>
        <Outlet />
      </Suspense>
      <Sonner />
    </>
  ),
  notFoundComponent: () => <NotFound />,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: TitleScreen,
});

const newGameRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/new-game",
  component: NewGame,
});

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard",
  component: Dashboard,
});

const routeTree = rootRoute.addChildren([indexRoute, newGameRoute, dashboardRoute]);

const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

/**
 * Main application entry point.
 * Configures the QueryClient, TooltipProvider, and Router.
 *
 * @returns The rendered App component with all global providers
 */
const App = () => {
  useArchetypeTheme();
  useKeyboardShortcuts();

  return (
    <TooltipProvider delayDuration={300}>
      <RouterProvider router={router} />
    </TooltipProvider>
  );
};

export default App;
