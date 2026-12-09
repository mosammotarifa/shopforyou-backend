import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { client } from "../config/db.js";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { createCommission } from "../services/commission.service.js";
import { syncParentOrderStatus } from "../services/order-status.service.js";
import type { Shipment, ShipmentStatus } from "../types/shipment.types.js";
import { AppError } from "../utils/app-error.js";
import { parseObjectId } from "../utils/object-id.js";

export const createShipment = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const sellerId = (req as AuthenticatedRequest).user.id;
    const { subOrderId, courierName, trackingNumber, trackingUrl } = req.body;

    if (typeof subOrderId !== "string" || !ObjectId.isValid(subOrderId)) {
      throw new AppError("Invalid suborder ID", 400);
    }

    const subOrder = await collections.subOrders.findOne({
      _id: new ObjectId(subOrderId),
      sellerId,
    });

    if (!subOrder) {
      throw new AppError("Suborder not found", 404);
    }

    if (!["processing", "shipped"].includes(subOrder.status)) {
      throw new AppError(
        "Only processing or shipped suborders can have a shipment created",
        400,
      );
    }

    const existingShipment = await collections.shipments.findOne({
      subOrderId: subOrder._id,
    });

    if (existingShipment) {
      throw new AppError("Shipment already exists", 409);
    }

    const order = await collections.orders.findOne({
      _id: subOrder.orderId,
    });

    if (!order) {
      throw new AppError("Parent order not found", 404);
    }

    const now = new Date();

    const shipment: Shipment = {
      _id: new ObjectId(),
      orderId: subOrder.orderId,
      subOrderId: subOrder._id,
      customerId: order.customerId,
      sellerId,
      courierName,
      trackingNumber,
      trackingUrl: trackingUrl || null,
      status: "processing",
      shippingAddress: order.address,
      shippedAt: null,
      deliveredAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await collections.shipments.insertOne(shipment);

    res.status(201).json({
      success: true,
      message: "Shipment created successfully",
      data: shipment,
    });
  } catch (error) {
    next(error);
  }
};

export const updateShipmentStatus = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const sellerId = (req as AuthenticatedRequest).user.id;
    const shipmentId = parseObjectId(req.params.id, "shipment ID");
    const { status } = req.body as { status: ShipmentStatus };

    const shipment = await collections.shipments.findOne({
      _id: shipmentId,
      sellerId,
    });

    if (!shipment) {
      throw new AppError("Shipment not found", 404);
    }

    const transitions: Record<string, string[]> = {
      processing: ["shipped"],
      shipped: ["in_transit"],
      in_transit: ["out_for_delivery"],
      out_for_delivery: ["delivered"],
    };

    if (!(transitions[shipment.status] ?? []).includes(status)) {
      throw new AppError("Invalid shipment status transition", 400);
    }

    const now = new Date();

    const updateFields: {
      status: ShipmentStatus;
      updatedAt: Date;
      shippedAt?: Date;
      deliveredAt?: Date;
    } = {
      status,
      updatedAt: now,
    };

    if (status === "shipped") {
      updateFields.shippedAt = now;
    }

    if (status === "delivered") {
      updateFields.deliveredAt = now;
    }

    const session = client.startSession();

    try {
      await session.withTransaction(async () => {
        const result = await collections.shipments.updateOne(
          {
            _id: shipment._id,
            sellerId,
            status: shipment.status,
          },
          {
            $set: updateFields,
          },
          { session },
        );

        if (result.modifiedCount !== 1) {
          throw new AppError("Shipment status could not be updated", 409);
        }

        if (status === "shipped") {
          const updatedSubOrder = await collections.subOrders.findOneAndUpdate(
            {
              _id: shipment.subOrderId,
              sellerId,
              status: { $in: ["processing", "shipped"] },
            },
            {
              $set: {
                status: "shipped",
                updatedAt: now,
              },
            },
            {
              returnDocument: "after",
              session,
            },
          );

          if (!updatedSubOrder) {
            throw new AppError(
              "Suborder status could not be synchronized",
              409,
            );
          }

          await syncParentOrderStatus(shipment.orderId, session);
        } else if (status === "delivered") {
          const updatedSubOrder = await collections.subOrders.findOneAndUpdate(
            {
              _id: shipment.subOrderId,
              sellerId,
              status: "shipped",
            },
            {
              $set: {
                status: "delivered",
                updatedAt: now,
              },
            },
            {
              returnDocument: "after",
              session,
            },
          );

          if (!updatedSubOrder) {
            throw new AppError(
              "Suborder status could not be synchronized",
              409,
            );
          }

          await createCommission(updatedSubOrder, session);
          await syncParentOrderStatus(shipment.orderId, session);
        }
      });
    } finally {
      await session.endSession();
    }

    res.status(200).json({
      success: true,
      message: "Shipment status updated successfully",
    });
  } catch (error) {
    next(error);
  }
};

export const getMyShipments = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;

    const shipments = await collections.shipments
      .find({ customerId })
      .sort({ createdAt: -1 })
      .toArray();

    res.status(200).json({
      success: true,
      message: "Shipments retrieved successfully",
      data: shipments,
    });
  } catch (error) {
    next(error);
  }
};

export const getShipmentDetails = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const customerId = (req as AuthenticatedRequest).user.id;
    const shipmentId = parseObjectId(req.params.id, "shipment ID");

    const shipment = await collections.shipments.findOne({
      _id: shipmentId,
      customerId,
    });

    if (!shipment) {
      throw new AppError("Shipment not found", 404);
    }

    res.status(200).json({
      success: true,
      message: "Shipment details retrieved successfully",
      data: shipment,
    });
  } catch (error) {
    next(error);
  }
};
