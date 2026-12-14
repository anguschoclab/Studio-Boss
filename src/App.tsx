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

import { GlobalThemeProvider } from "./components/Theme/GlobalThemeProvider";

const rootRoute = createRootRoute({
  component: () => (
    <GlobalThemeProvider>
      <Suspense fallback={null}>
        <Outlet />
      </Suspense>
      <Sonner />
    </GlobalThemeProvider>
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
