import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  accountId: "d829530bb92f7616fa9da499cd6c3159",
  worker: defineWorker({
    name: "virat-crm",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-13",
    compatibilityFlags: ["nodejs_compat"],
    placement: {
      mode: "targeted",
      region: "aws:us-east-1",
    },
    observability: {
      enabled: true,
      headSamplingRate: 1,
      logs: {
        enabled: true,
        headSamplingRate: 1,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.05,
      },
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DATABASE_URL: bindings.secret(),
      AUTH_SECRET: bindings.secret(),
      R2_ACCOUNT_ID: bindings.secret(),
      R2_ACCESS_KEY_ID: bindings.secret(),
      R2_SECRET_ACCESS_KEY: bindings.secret(),
      R2_BUCKET_NAME: bindings.secret(),
      NEXT_PUBLIC_VAPID_PUBLIC_KEY: bindings.secret(),
      VAPID_PRIVATE_KEY: bindings.secret(),
      UPSTASH_REDIS_REST_URL: bindings.secret(),
      UPSTASH_REDIS_REST_TOKEN: bindings.secret(),
    },
  }),
});
