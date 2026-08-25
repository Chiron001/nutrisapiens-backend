import { loadEnv, defineConfig } from "@medusajs/framework/utils"

loadEnv(process.env.NODE_ENV || "development", process.cwd())

const isRedisConfigured = Boolean(process.env.REDIS_URL)
const isS3Configured = Boolean(
  process.env.S3_BUCKET && process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
)
const isStripeConfigured = Boolean(process.env.STRIPE_API_KEY)

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    workerMode: (process.env.MEDUSA_WORKER_MODE as "shared" | "worker" | "server") || "shared",
    redisUrl: process.env.REDIS_URL,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET,
      cookieSecret: process.env.COOKIE_SECRET,
    },
  },
  admin: {
    disable: process.env.DISABLE_MEDUSA_ADMIN === "true",
    backendUrl: process.env.MEDUSA_BACKEND_URL,
  },
  modules: [
    {
      resolve: "./src/modules/marketplace",
    },
    {
      resolve: "./src/modules/newsletter",
    },
    // Redis-backed caching, event bus, workflow engine, and distributed locking.
    // Falls back to Medusa's in-memory defaults (single-process only, fine for a
    // laptop with no Redis running) when REDIS_URL isn't set.
    ...(isRedisConfigured
      ? [
          {
            resolve: "@medusajs/medusa/caching",
            options: {
              providers: [
                {
                  resolve: "@medusajs/medusa/caching-redis",
                  id: "caching-redis",
                  is_default: true,
                  options: {
                    redisUrl: process.env.CACHE_REDIS_URL || process.env.REDIS_URL,
                  },
                },
              ],
            },
          },
          {
            resolve: "@medusajs/medusa/event-bus-redis",
            options: {
              redisUrl: process.env.REDIS_URL,
            },
          },
          {
            resolve: "@medusajs/medusa/workflow-engine-redis",
            options: {
              redis: {
                redisUrl: process.env.REDIS_URL,
              },
            },
          },
          {
            resolve: "@medusajs/medusa/locking",
            options: {
              providers: [
                {
                  resolve: "@medusajs/medusa/locking-redis",
                  id: "locking-redis",
                  is_default: true,
                  options: {
                    redisUrl: process.env.LOCKING_REDIS_URL || process.env.REDIS_URL,
                  },
                },
              ],
            },
          },
        ]
      : []),
    // Cloudflare R2 (S3-compatible) file storage. Falls back to Medusa's local
    // filesystem provider (dev-only, not durable across deploys) until R2
    // credentials are supplied.
    ...(isS3Configured
      ? [
          {
            resolve: "@medusajs/medusa/file",
            options: {
              providers: [
                {
                  resolve: "@medusajs/medusa/file-s3",
                  id: "s3",
                  options: {
                    fileUrl: process.env.S3_FILE_URL,
                    accessKeyId: process.env.S3_ACCESS_KEY_ID,
                    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
                    region: process.env.S3_REGION || "auto",
                    bucket: process.env.S3_BUCKET,
                    endpoint: process.env.S3_ENDPOINT,
                    // Required for R2 and other non-AWS S3-compatible endpoints.
                    additionalClientConfig: { forcePathStyle: true },
                  },
                },
              ],
            },
          },
        ]
      : []),
    // Stripe payments. Disabled until STRIPE_API_KEY is supplied so local dev
    // works without Stripe credentials.
    ...(isStripeConfigured
      ? [
          {
            resolve: "@medusajs/medusa/payment",
            options: {
              providers: [
                {
                  resolve: "@medusajs/medusa/payment-stripe",
                  id: "stripe",
                  options: {
                    apiKey: process.env.STRIPE_API_KEY,
                    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
                  },
                },
              ],
            },
          },
        ]
      : []),
  ],
})
