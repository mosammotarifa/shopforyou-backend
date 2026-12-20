import Stripe from "stripe";
import { env } from "./env.js";
import { AppError } from "../utils/app-error.js";

export const stripe: Stripe | null = env.STRIPE_SECRET_KEY
  ? new Stripe(env.STRIPE_SECRET_KEY)
  : null;

export const getStripeClient = (): Stripe => {
  if (!stripe) {
    throw new AppError("Stripe is not configured", 500);
  }

  return stripe;
};
