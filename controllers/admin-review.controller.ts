import type { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import { updateProductRating } from "../services/review.service.js";
import { ReviewStatus } from "../types/review.types.js";
import { AppError } from "../utils/app-error.js";
import { parseObjectId } from "../utils/object-id.js";

const ALLOWED_REVIEW_STATUSES: readonly ReviewStatus[] = [
  "pending",
  "approved",
  "rejected",
];

export const getAllReviews = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { status } = req.query;

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 10));
    const skip = (page - 1) * limit;

    const filter: { status?: ReviewStatus } = {};

    if (typeof status === "string" && status.length > 0) {
      if (!ALLOWED_REVIEW_STATUSES.includes(status as ReviewStatus)) {
        throw new AppError("Invalid review status filter", 400);
      }
      filter.status = status as ReviewStatus;
    }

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

export const updateReviewStatus = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const reviewId = parseObjectId(req.params.id, "review ID");
    const { status } = req.body as { status: "approved" | "rejected" };

    const review = await collections.reviews.findOne({
      _id: reviewId,
      status: "pending",
    });

    if (!review) {
      throw new AppError("Pending review not found", 404);
    }

    const result = await collections.reviews.updateOne(
      {
        _id: review._id,
        status: "pending",
      },
      {
        $set: {
          status,
          updatedAt: new Date(),
        },
      }
    );

    if (result.modifiedCount !== 1) {
      throw new AppError("Review status could not be updated", 409);
    }

    if (status === "approved") {
      await updateProductRating(review.productId);
    }

    res.status(200).json({
      success: true,
      message: `Review ${status} successfully`,
    });
  } catch (error) {
    next(error);
  }
};
