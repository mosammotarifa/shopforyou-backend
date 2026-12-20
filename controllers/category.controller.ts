import { Request, Response, NextFunction } from "express";
import { Filter, ObjectId } from "mongodb";
import { collections } from "../config/collection.js";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware.js";
import type { Category } from "../types/category.types.js";
import { AppError } from "../utils/app-error.js";
import { sendResponse } from "../utils/api-response.js";
import { parseObjectId } from "../utils/object-id.js";

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const toSlug = (raw: string, label: string): string => {
  const slug = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  if (slug.length < 2) {
    throw new AppError(`Invalid category ${label}`, 400);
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
      throw new AppError(
        "Circular parent category relationship is not allowed",
        400
      );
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
    const adminId = (req as Partial<AuthenticatedRequest>).user?.id;
    const { name, slug, description, image, parentId } = req.body as {
      name: string;
      slug: string;
      description: string;
      image: string;
      parentId?: string;
    };

    const normalizedSlug = toSlug(slug, "slug");

    const existingCategory = await collections.categories.findOne({
      slug: normalizedSlug,
    });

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

    const now = new Date();
    const categoryData: Category = {
      name: name.trim(),
      slug: normalizedSlug,
      description: description.trim(),
      image: image.trim(),
      parentId: parentObjectId,
      isActive: true,
      ...(adminId ? { createdBy: adminId } : {}),
      createdAt: now,
      updatedAt: now,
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

export const getAdminCategories = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const querySource = (res.locals.validated?.query ?? req.query) as {
      search?: string;
      isActive?: string;
      page?: number | string;
      limit?: number | string;
    };

    const filter: Filter<Category> = {};

    if (typeof querySource.isActive === "string") {
      if (querySource.isActive === "true") {
        filter.isActive = true;
      } else if (querySource.isActive === "false") {
        filter.isActive = false;
      }
    }

    if (
      typeof querySource.search === "string" &&
      querySource.search.trim().length > 0
    ) {
      const escaped = escapeRegex(querySource.search.trim());
      filter.$or = [
        { name: { $regex: escaped, $options: "i" } },
        { slug: { $regex: escaped, $options: "i" } },
      ];
    }

    const page = Math.max(1, Number(querySource.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(querySource.limit) || 10));
    const skip = (page - 1) * limit;

    const [categories, total] = await Promise.all([
      collections.categories
        .find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .toArray(),
      collections.categories.countDocuments(filter),
    ]);

    sendResponse(res, 200, {
      success: true,
      message: "Admin categories retrieved successfully",
      data: {
        categories,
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

export const getAdminCategoryDetails = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const categoryId = parseObjectId(req.params.id, "category ID");

    const category = await collections.categories.findOne({ _id: categoryId });

    if (!category) {
      throw new AppError("Category not found", 404);
    }

    sendResponse(res, 200, {
      success: true,
      message: "Category retrieved successfully",
      data: category,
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
    const { name, slug, description, image, parentId, isActive } =
      req.body as {
        name?: string;
        slug?: string;
        description?: string;
        image?: string;
        parentId?: string | null;
        isActive?: boolean;
      };

    const updateData: Partial<Category> = {};

    if (name !== undefined) {
      updateData.name = name.trim();
    }

    if (slug !== undefined) {
      const nextSlug = toSlug(slug, "slug");

      const existingCategory = await collections.categories.findOne({
        slug: nextSlug,
        _id: { $ne: categoryId },
      });

      if (existingCategory) {
        throw new AppError("Category slug already exists", 409);
      }

      updateData.slug = nextSlug;
    }

    if (description !== undefined) {
      updateData.description = description.trim();
    }

    if (image !== undefined) {
      updateData.image = image.trim();
    }

    if (isActive !== undefined) {
      updateData.isActive = isActive;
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
    } else if (isActive === true) {
      const currentCategory = await collections.categories.findOne(
        { _id: categoryId },
        { projection: { parentId: 1 } }
      );
      if (currentCategory?.parentId) {
        const activeParent = await collections.categories.findOne({
          _id: currentCategory.parentId,
          isActive: true,
        });
        if (!activeParent) {
          throw new AppError("Cannot activate category while its parent is inactive", 400);
        }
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

    const category = await collections.categories.findOne({ _id: categoryId });

    if (!category) {
      throw new AppError("Category not found", 404);
    }

    const [childCount, productCount] = await Promise.all([
      collections.categories.countDocuments({ parentId: categoryId }),
      collections.products.countDocuments({
        categoryId,
        status: { $ne: "deleted" },
      }),
    ]);

    if (childCount > 0 || productCount > 0) {
      throw new AppError(
        "Cannot delete category while subcategories or products use it",
        400
      );
    }

    const result = await collections.categories.deleteOne({ _id: categoryId });

    if (result.deletedCount !== 1) {
      throw new AppError("Category not found", 404);
    }

    sendResponse(res, 200, {
      success: true,
      message: "Category deleted successfully",
    });
  } catch (error) {
    next(error);
  }
};
