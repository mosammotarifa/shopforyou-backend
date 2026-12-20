const requiredEnv = ["MONGODB_URI", "FRONTEND_URL"] as const;

for (const key of requiredEnv) {
  if (!process.env[key]) {
    throw new Error(`Missing environment variable: ${key}`);
  }
}

export const env = {
  PORT: Number(process.env.PORT) || 5000,
  MONGODB_URI: process.env.MONGODB_URI!,
  FRONTEND_URL: process.env.FRONTEND_URL!,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
  BETTER_AUTH_URL:
    process.env.BETTER_AUTH_URL ||
    `http://localhost:${Number(process.env.PORT) || 5000}`,
  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || "",
  STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET || "",
  STRIPE_CURRENCY: (process.env.STRIPE_CURRENCY || "bdt").toLowerCase(),
};
