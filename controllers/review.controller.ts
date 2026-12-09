import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import { AppError } from "../utils/app-error.js";
import type { Review } from "../types/review.types.js";

const parseProductObjectId = (idParam: unknown): ObjectId => {
  if (typeof idParam !== "string" || !ObjectId.isValid(idParam)) {
    throw new AppError("Invalid product ID", 400);
  }

  return new ObjectId(idParam);
};

export const createReview = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = (req as AuthenticatedRequest).user.id;

    const { productId, orderId, rating, title, comment } = req.body;

    const productObjectId = new ObjectId(productId);
    const orderObjectId = new ObjectId(orderId);

    // Check whether the order belongs to this customer.
    const order = await collections.orders.findOne({
      _id: orderObjectId,
      customerId: userId,
    });

    if (!order) {
      throw new AppError("Order not found", 404);
    }

    // Check whether this product belongs to a delivered suborder.
    const deliveredSubOrder = await collections.subOrders.findOne({
      orderId: orderObjectId,
      status: "delivered",
      "items.productId": productObjectId,
    });

    if (!deliveredSubOrder) {
      throw new AppError(
        "You can only review products you have received",
        403
      );
    }

    // Prevent duplicate reviews.
    const existingReview = await collections.reviews.findOne({
      userId,
      productId: productObjectId,
    });

    if (existingReview) {
      throw new AppError("You have already reviewed this product", 409);
    }

    const now = new Date();

    const review: Review = {
      _id: new ObjectId(),
      userId,
      productId: productObjectId,
      orderId: orderObjectId,
      rating,
      title,
      comment,
      status: "pending",
      verifiedPurchase: true,
      createdAt: now,
      updatedAt: now,
    };

    await collections.reviews.insertOne(review);

    res.status(201).json({
      success: true,
      message: "Review submitted successfully. Waiting for admin approval.",
      data: review,
    });
  } catch (error) {
    next(error);
  }
};
export const getProductReviews = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const productObjectId = parseProductObjectId(req.params.productId);

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const filter = {
      productId: productObjectId,
      status: "approved" as const,
    };

    const [reviews, total] = await Promise.all([
      collections.reviews
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),

      collections.reviews.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        reviews,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    next(error);
  }
};
export const getProductRatingSummary = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const productObjectId = parseProductObjectId(req.params.productId);

    const summary = await collections.reviews
      .aggregate([
        {
          $match: {
            productId: productObjectId,
            status: "approved",
          },
        },
        {
          $group: {
            _id: "$rating",
            count: { $sum: 1 },
            totalRating: { $sum: "$rating" },
          },
        },
        {
          $sort: { _id: -1 },
        },
      ])
      .toArray();

    const distribution = {
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    };

    let totalReviews = 0;
    let totalRating = 0;

    for (const item of summary) {
      const rating = Number(item._id);
      if (rating >= 1 && rating <= 5) {
        distribution[rating as 1 | 2 | 3 | 4 | 5] = item.count;
      }
      totalReviews += item.count;
      totalRating += item.totalRating;
    }

    res.status(200).json({
      success: true,
      data: {
        averageRating:
          totalReviews > 0
            ? Number((totalRating / totalReviews).toFixed(1))
            : 0,
        totalReviews,
        distribution,
      },
    });
  } catch (error) {
    next(error);
  }
};