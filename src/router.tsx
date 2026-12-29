import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  Navigate,
  Outlet,
} from '@tanstack/react-router';
import type { StatsRange } from '../shared/types';
import { ApiError } from './lib/api';
import { ThemeProvider } from './hooks/useTheme';
import { ConsolePage } from './pages/ConsolePage';

const VALID_RANGES = new Set<StatsRange>(['today', 'yesterday', '24h', '7d', '30d', '90d']);

function parseRangeSearch(value: unknown): StatsRange | undefined {
  return typeof value === 'string' && VALID_RANGES.has(value as StatsRange)
    ? (value as StatsRange)
    : undefined;
}

function parseProjectIdSearch(value: unknown): number | undefined {
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) {
    return undefined;
  }
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : undefined;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, err) => {
        if (err instanceof ApiError && err.status < 500) {
          return false;
        }
        return failureCount < 2;
      },
    },
  },
});

const rootRoute = createRootRoute({
  component: () => (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <Outlet />
      </ThemeProvider>
    </QueryClientProvider>
  ),
});

export interface ConsoleSearch {
  project?: number;
  range?: StatsRange;
}

export interface ShareSearch {
  range?: StatsRange;
}

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: (search: Record<string, unknown>): ConsoleSearch => {
    const project = parseProjectIdSearch(search.project);
    const range = parseRangeSearch(search.range);
    return {
      ...(project !== undefined ? { project } : {}),
      ...(range !== undefined ? { range } : {}),
    };
  },
  component: ConsolePage,
});

const shareRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/share/$shareToken',
  validateSearch: (search: Record<string, unknown>): ShareSearch => {
    const range = parseRangeSearch(search.range);
    return range !== undefined ? { range } : {};
  },
  component: lazyRouteComponent(() => import('./pages/PublicSharePage')),
});

const routeTree = rootRoute.addChildren([indexRoute, shareRoute]);

export const router = createRouter({
  routeTree,
  defaultNotFoundComponent: () => <Navigate to="/" search={{}} replace />,
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
