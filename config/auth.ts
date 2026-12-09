
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { db } from "./db.js";
import { env } from "./env.js";

const ALLOWED_SIGNUP_ROLES = ["customer", "seller"] as const;

const roleInputValidator = {
  "~standard": {
    version: 1 as const,
    vendor: "shopforyou",
    validate(value: unknown) {
      if (
        typeof value === "string" &&
        (ALLOWED_SIGNUP_ROLES as readonly string[]).includes(value)
      ) {
        return { value: value as (typeof ALLOWED_SIGNUP_ROLES)[number] };
      }

      return {
        issues: [{ message: "Role must be either 'customer' or 'seller'" }],
      };
    },
  },
};

export const auth = betterAuth({
  database: mongodbAdapter(db),

  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,

  emailAndPassword: {
    enabled: true,
  },

  user: {
    additionalFields: {
      role: {
        type: "string",
        required: true,
        defaultValue: "customer",
        input: true,
        validator: {
          input: roleInputValidator,
        },
      },
      sellerStatus: {
        type: "string",
        required: true,
        defaultValue: "none",
        input: false,
      },
      phone: {
        type: "string",
        required: false,
        input: true,
      },
    },
  },

  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          return {
            data: {
              sellerStatus: user.role === "seller" ? "pending" : "none",
            },
          };
        },
      },
    },
  },
});
