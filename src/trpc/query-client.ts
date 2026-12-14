import {
  defaultShouldDehydrateQuery,
  QueryClient,
  QueryCache,
  MutationCache,
} from "@tanstack/react-query";
import SuperJSON from "superjson";

const handleGlobalError = (error: unknown) => {
  // Global error handler for tRPC queries and mutations
  console.error("Global tRPC error:", error);
};

export const createQueryClient = () =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: handleGlobalError,
    }),
    mutationCache: new MutationCache({
      onError: handleGlobalError,
    }),
    defaultOptions: {
      queries: {
        // Avoid background re-fetches waking Postgres on tab switches / focus
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        // With SSR, set staleTime above 0 to avoid immediate client refetch
        staleTime: 60 * 1000,
        gcTime: 10 * 60 * 1000,
      },
      dehydrate: {
        serializeData: SuperJSON.serialize,
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === "pending",
      },
      hydrate: {
        deserializeData: SuperJSON.deserialize,
      },
    },
  });
