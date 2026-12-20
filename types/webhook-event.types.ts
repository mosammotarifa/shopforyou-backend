import { ObjectId } from "mongodb";

export type WebhookEventStatus = "processing" | "processed";

export interface WebhookEvent {
  _id: ObjectId;
  eventId: string;
  type: string;
  status: WebhookEventStatus;
  createdAt: Date;
  updatedAt: Date;
  processedAt?: Date;
}
