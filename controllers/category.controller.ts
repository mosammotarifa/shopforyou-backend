import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";
import { parseObjectId } from "../utils/object-id.js";

const toSlug = (name: string): string => {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  if (!slug) {
    throw new AppError("Invalid category name", 400);
  }

  return slug;
};

const ensureNoParentCycle = async (
  categoryId: ObjectId,
  candidateParentId: ObjectId
): Promise<void> => {
  const visited = new Set<string>([categoryId.toHexString()]);
  let currentId: ObjectId | null = candidateParentId;

  while (currentId) {
    const hex = currentId.toHexString();
    if (visited.has(hex)) {
      throw new AppError("Circular parent category relationship is not allowed", 400);
    }
    visited.add(hex);

    const parent: { parentId?: ObjectId | null } | null =
      await collections.categories.findOne(
        { _id: currentId },
        { projection: { parentId: 1 } }
      );
    currentId = parent?.parentId ?? null;
  }
};

export const createCategory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { name, description, image, parentId } = req.body as {
      name: string;
      description?: string;
      image?: string;
      parentId?: string;
    };

    const slug = toSlug(name);

    const existingCategory = await collections.categories.findOne({ slug });

    if (existingCategory) {
      throw new AppError("Category already exists", 409);
    }

    let parentObjectId: ObjectId | null = null;
    if (parentId) {
      parentObjectId = parseObjectId(parentId, "parent category ID");
      const parentCategory = await collections.categories.findOne({
        _id: parentObjectId,
        isActive: true,
      });

      if (!parentCategory) {
        throw new AppError("Active parent category not found", 404);
      }
    }

    const categoryData = {
      name: name.trim(),
      slug,
      description: description?.trim() ?? "",
      image: image ?? "",
      parentId: parentObjectId,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await collections.categories.insertOne(categoryData);

    sendResponse(res, 201, {
      success: true,
      message: "Category created successfully",
      data: {
        _id: result.insertedId,
        ...categoryData,
      },
    });
  } catch (error) {
    next(error);
  }
};

export const getAllCategories = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const categories = await collections.categories
      .find({ isActive: true })
      .sort({ name: 1 })
      .toArray();

    sendResponse(res, 200, {
      success: true,
      message: "Categories retrieved successfully",
      data: categories,
    });
  } catch (error) {
    next(error);
  }
};

export const updateCategory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const categoryId = parseObjectId(req.params.id, "category ID");
    const { name, description, image, parentId } = req.body as {
      name?: string;
      description?: string;
      image?: string;
      parentId?: string | null;
    };

    const updateData: Record<string, unknown> = {};

    if (name !== undefined) {
      const slug = toSlug(name);

      const existingCategory = await collections.categories.findOne({
        slug,
        _id: { $ne: categoryId },
      });

      if (existingCategory) {
        throw new AppError("Category name already exists", 409);
      }

      updateData.name = name.trim();
      updateData.slug = slug;
    }

    if (description !== undefined) {
      updateData.description = description.trim();
    }

    if (image !== undefined) {
      updateData.image = image;
    }

    if (parentId !== undefined) {
      if (parentId === null) {
        updateData.parentId = null;
      } else {
        const parentObjectId = parseObjectId(parentId, "parent category ID");

        const parentCategory = await collections.categories.findOne({
          _id: parentObjectId,
          isActive: true,
        });

        if (!parentCategory) {
          throw new AppError("Active parent category not found", 404);
        }

        await ensureNoParentCycle(categoryId, parentObjectId);

        updateData.parentId = parentObjectId;
      }
    }

    const result = await collections.categories.updateOne(
      { _id: categoryId },
      {
        $set: {
          ...updateData,
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      throw new AppError("Category not found", 404);
    }

    const updatedCategory = await collections.categories.findOne({
      _id: categoryId,
    });

    sendResponse(res, 200, {
      success: true,
      message: "Category updated successfully",
      data: updatedCategory,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteCategory = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const categoryId = parseObjectId(req.params.id, "category ID");

    const result = await collections.categories.updateOne(
      { _id: categoryId, isActive: true },
      {
        $set: {
          isActive: false,
          updatedAt: new Date(),
        },
      }
    );

    if (result.matchedCount === 0) {
      throw new AppError("Active category not found", 404);
    }

    sendResponse(res, 200, {
      success: true,
      message: "Category deactivated successfully",
    });
  } catch (error) {
    next(error);
  }
};
