
import { Db, MongoClient } from "mongodb";
import { env } from "./env.js";

const DB_NAME = "shopforyou";

export const client = new MongoClient(env.MONGODB_URI);
export const db: Db = client.db(DB_NAME);

let isConnected = false;

export const connectDB = async (): Promise<void> => {
  try {
    await client.connect();
    isConnected = true;

    console.log(`MongoDB connected: ${DB_NAME}`);
  } catch (error) {
    console.error("MongoDB connection failed:", error);
    process.exit(1);
  }
};

export const getDB = (): Db => {
  if (!isConnected) {
    throw new Error("Database is not connected");
  }

  return db;
};
