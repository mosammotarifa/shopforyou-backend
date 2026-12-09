import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import { ShipmentStatus } from "../types/shipment.types.js";
import { AppError } from "../utils/app-error.js";

export const getAllShipments = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { status, page = 1, limit = 10 } = req.query;

    const filter: { status?: ShipmentStatus } = {};

    if (typeof status === "string" && status.length > 0) {
      filter.status = status as ShipmentStatus;
    }

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 10));
    const skip = (pageNum - 1) * limitNum;

    const [shipments, total] = await Promise.all([
      collections.shipments
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .toArray(),

      collections.shipments.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        shipments,
        pagination: {
          total,
          page: pageNum,
          limit: limitNum,
          totalPages: Math.ceil(total / limitNum),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getAdminShipmentDetails = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const idParam = req.params.id;

    if (typeof idParam !== "string" || !ObjectId.isValid(idParam)) {
      throw new AppError("Invalid shipment ID", 400);
    }

    const shipment = await collections.shipments.findOne({
      _id: new ObjectId(idParam),
    });

    if (!shipment) {
      throw new AppError("Shipment not found", 404);
    }

    const [subOrder, order] = await Promise.all([
      collections.subOrders.findOne({ _id: shipment.subOrderId }),
      collections.orders.findOne({ _id: shipment.orderId }),
    ]);

    res.status(200).json({
      success: true,
      data: {
        shipment,
        subOrder,
        order,
      },
    });
  } catch (error) {
    next(error);
  }
};
