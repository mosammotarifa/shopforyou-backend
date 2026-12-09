import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";

export const updateProductRating = async (
  productId: ObjectId
): Promise<void> => {
  const result = await collections.reviews
    .aggregate<{
      averageRating: number;
      totalReviews: number;
    }>([
      {
        $match: {
          productId,
          status: "approved",
        },
      },
      {
        $group: {
          _id: null,
          averageRating: { $avg: "$rating" },
          totalReviews: { $sum: 1 },
        },
      },
    ])
    .toArray();

  const ratingSummary = {
    averageRating: Number((result[0]?.averageRating ?? 0).toFixed(1)),
    totalReviews: result[0]?.totalReviews ?? 0,
  };

  await collections.products.updateOne(
    { _id: productId },
    {
      $set: {
        averageRating: ratingSummary.averageRating,
        reviewCount: ratingSummary.totalReviews,
        ratingSummary,
        updatedAt: new Date(),
      },
    }
  );
};
