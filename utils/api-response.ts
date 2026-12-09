
import { Response } from "express";

interface ApiResponseOptions<T> {
  success: boolean;
  message: string;
  data?: T;
}

export const sendResponse = <T>(
  res: Response,
  statusCode: number,
  options: ApiResponseOptions<T>
): Response => {
  return res.status(statusCode).json({
    success: options.success,
    message: options.message,
    ...(options.data !== undefined && {
      data: options.data,
    }),
  });
};
