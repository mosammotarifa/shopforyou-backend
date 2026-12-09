import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

export interface InitiateSSLCommerzRefundInput {
  bankTransactionId: string;
  refundTransactionId: string;
  amount: number; // Amount in poisha
  reason: string;
}

export interface SSLCommerzRefundResponse {
  APIConnect: string;
  bank_tran_id: string;
  tran_id?: string;
  refund_ref_id?: string;
  status: string;
  errorReason?: string;
}

export interface SSLCommerzRefundStatusResponse {
  APIConnect: string;
  bank_tran_id?: string;
  tran_id?: string;
  refund_ref_id?: string;
  status: string;
  initiated_on?: string;
  refunded_on?: string;
  errorReason?: string;
}

export type CheckedRefundOutcome = "completed" | "processing" | "failed";

export interface CheckedSSLCommerzRefundStatus {
  outcome: CheckedRefundOutcome;
  gatewayStatus: string;
  refundRefId: string;
  bankTransactionId?: string;
  initiatedOn?: string;
  refundedOn?: string;
  errorReason?: string;
  raw: SSLCommerzRefundStatusResponse;
}

const requestSSLCommerzRefundApi = async <T extends { APIConnect?: string; errorReason?: string }>(
  queryParams: Record<string, string>,
  errorMessage: string,
): Promise<T> => {
  const baseUrl = env.SSLCOMMERZ_IS_LIVE
    ? "https://securepay.sslcommerz.com"
    : "https://sandbox.sslcommerz.com";

  const params = new URLSearchParams({
    ...queryParams,
    store_id: env.SSLCOMMERZ_STORE_ID,
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD,
    v: "1",
    format: "json",
  });

  const response = await fetch(
    `${baseUrl}/validator/api/merchantTransIDvalidationAPI.php?${params}`,
    { signal: AbortSignal.timeout(15000) },
  );

  if (!response.ok) {
    throw new AppError(`${errorMessage} (HTTP ${response.status})`, 502);
  }

  let data: T;
  try {
    data = (await response.json()) as T;
  } catch {
    throw new AppError(`${errorMessage} (invalid gateway response)`, 502);
  }

  if (data.APIConnect && data.APIConnect.toUpperCase() !== "DONE") {
    throw new AppError(data.errorReason || errorMessage, 502);
  }

  return data;
};

export const initiateSSLCommerzRefund = async (
  input: InitiateSSLCommerzRefundInput,
): Promise<SSLCommerzRefundResponse> => {
  if (!input.bankTransactionId) {
    throw new AppError("Bank transaction ID is required for SSLCOMMERZ refund", 400);
  }

  if (!input.refundTransactionId) {
    throw new AppError("Refund transaction ID is required for SSLCOMMERZ refund", 400);
  }

  const refundAmountBDT = (input.amount / 100).toFixed(2);

  if (Number(refundAmountBDT) <= 0) {
    throw new AppError("Refund amount must be greater than zero", 400);
  }

  return requestSSLCommerzRefundApi<SSLCommerzRefundResponse>(
    {
      refund_amount: refundAmountBDT,
      refund_remarks: input.reason,
      bank_tran_id: input.bankTransactionId,
      refe_id: input.refundTransactionId,
    },
    "SSLCOMMERZ refund request failed",
  );
};

export const checkSSLCommerzRefundStatus = async (
  refundRefId: string,
): Promise<CheckedSSLCommerzRefundStatus> => {
  if (!refundRefId) {
    throw new AppError("Refund reference ID is required", 400);
  }

  const result = await requestSSLCommerzRefundApi<SSLCommerzRefundStatusResponse>(
    {
      refund_ref_id: refundRefId,
    },
    "SSLCOMMERZ refund status query failed",
  );

  const gatewayStatus = (result.status ?? "").trim().toLowerCase();

  let outcome: CheckedRefundOutcome = "processing";
  if (gatewayStatus === "refunded") {
    outcome = "completed";
  } else if (gatewayStatus === "cancelled" || gatewayStatus === "failed") {
    outcome = "failed";
  }

  return {
    outcome,
    gatewayStatus,
    refundRefId: result.refund_ref_id ?? refundRefId,
    bankTransactionId: result.bank_tran_id,
    initiatedOn: result.initiated_on,
    refundedOn: result.refunded_on,
    errorReason: result.errorReason,
    raw: result,
  };
};
