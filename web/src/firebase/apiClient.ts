import { getToken } from "firebase/app-check";
import { auth, appCheck } from "./init";
import type {
  AcceptProposalRequest,
  AcceptProposalResponse,
  MemoryApprovalStatus,
  QuietHours,
  UpdateOccurrenceRequest,
  UpdateOccurrenceResponse,
} from "../../../shared/contracts/types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new ApiError(401, "User must be signed in before calling FastAPI");
  }

  const [idToken, appCheckResult] = await Promise.all([
    user.getIdToken(),
    getToken(appCheck, false),
  ]);

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
      "X-Firebase-AppCheck": appCheckResult.token,
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      body.detail || `API request failed (${res.status})`
    );
  }
  return res.json() as Promise<T>;
}

export async function checkHealth(): Promise<{ status: string }> {
  const res = await fetch(`${API_BASE}/healthz`);
  if (!res.ok) throw new ApiError(res.status, "Health check failed");
  return res.json() as Promise<{ status: string }>;
}

export function proposeMemory(
  circleId: string,
  payload: {
    recipientId: string;
    category: "person" | "place" | "routine" | "family";
    value: string;
    source: string;
    photoUrl?: string | null;
  }
) {
  return apiFetch<{
    id: string;
    approvalStatus: MemoryApprovalStatus;
    revision: number;
  }>(`/api/v1/circles/${circleId}/memories`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateMemory(
  circleId: string,
  memoryId: string,
  payload: {
    approvalStatus: Exclude<MemoryApprovalStatus, "proposed">;
    baseRevision: number;
    value?: string;
  }
) {
  return apiFetch<{
    id: string;
    approvalStatus: MemoryApprovalStatus;
    revision: number;
  }>(`/api/v1/circles/${circleId}/memories/${memoryId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function proposeVisit(
  circleId: string,
  payload: {
    recipientId: string;
    title: string;
    startDate: string;
    scheduledTime: string;
    zone: string;
    source: string;
  }
) {
  return apiFetch<{ id: string; status: "pending"; revision: number }>(
    `/api/v1/circles/${circleId}/proposals`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function acceptProposal(
  circleId: string,
  proposalId: string,
  payload: AcceptProposalRequest
) {
  return apiFetch<AcceptProposalResponse>(
    `/api/v1/circles/${circleId}/proposals/${proposalId}/accept`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export function rejectProposal(
  circleId: string,
  proposalId: string,
  baseRevision: number
) {
  return apiFetch<{ proposalId: string; status: "rejected"; revision: number }>(
    `/api/v1/circles/${circleId}/proposals/${proposalId}/reject`,
    {
      method: "POST",
      body: JSON.stringify({ baseRevision }),
    }
  );
}

export function updateOccurrence(
  circleId: string,
  occurrenceId: string,
  payload: UpdateOccurrenceRequest
) {
  return apiFetch<UpdateOccurrenceResponse>(
    `/api/v1/circles/${circleId}/occurrences/${occurrenceId}`,
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    }
  );
}

export function setCheckInTimes(
  circleId: string,
  recipientId: string,
  payload: {
    mode: "fixed" | "interval";
    times?: string[];
    intervalMinutes?: number | null;
    zone: string;
    quietHours: QuietHours;
    enabled: boolean;
    baseRevision: number;
  }
) {
  return apiFetch<{ id: string; revision: number; enabled: boolean }>(
    `/api/v1/circles/${circleId}/preferences/${recipientId}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}