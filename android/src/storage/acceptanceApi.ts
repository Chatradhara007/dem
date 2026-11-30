import type { AcceptanceInput } from '../../../shared/role2/contracts';
import { isScheduledInstant } from './role2Database';

export interface AcceptanceWrite extends AcceptanceInput {
  operationId: string;
  taskId: string;
  occurrenceId: string;
}

export type AcceptanceReply =
  | { result: 'confirmed'; scheduledAt: string }
  | { result: 'needsReview' }
  | { result: 'deferred'; httpStatus?: number };

export type AcceptanceTransport = (accountUid: string, write: AcceptanceWrite) => Promise<AcceptanceReply>;

export interface AcceptanceCredentials {
  uid: string;
  idToken: string;
  appCheckToken?: string;
}

type CommittedResponse = {
  status?: unknown;
  proposalId?: unknown;
  taskId?: unknown;
  occurrenceId?: unknown;
  scheduledAt?: unknown;
};

export function createFastApiAcceptanceTransport(options: {
  baseUrl: string;
  getCredentials: () => Promise<AcceptanceCredentials | null>;
  fetch?: typeof fetch;
}): AcceptanceTransport {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const request = options.fetch ?? fetch;

  return async (accountUid, write) => {
    const credentials = await options.getCredentials();
    if (credentials?.uid !== accountUid || !credentials.idToken) return { result: 'deferred' };
    const { circleId, proposalId, operationId, taskId, occurrenceId, scheduledAtIso, baseRevision } = write;
    const path = `/api/v1/circles/${encodeURIComponent(circleId)}/proposals/${encodeURIComponent(proposalId)}/accept`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${credentials.idToken}`,
      'Content-Type': 'application/json',
    };
    if (credentials.appCheckToken) headers['X-Firebase-AppCheck'] = credentials.appCheckToken;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const response = await request(baseUrl + path, {
        method: 'POST', headers, signal: controller.signal,
        body: JSON.stringify({ operationId, taskId, occurrenceId, scheduledAtIso, baseRevision }),
      });
      if (response.status === 409) return { result: 'needsReview' };
      if (!response.ok) return { result: 'deferred', httpStatus: response.status };

      const result = await response.json() as CommittedResponse | null;
      if ((result?.status === 'committed' || result?.status === 'already_committed')
        && result.proposalId === proposalId && result.taskId === taskId && result.occurrenceId === occurrenceId
        && typeof result.scheduledAt === 'string' && isScheduledInstant(result.scheduledAt)) {
        return { result: 'confirmed', scheduledAt: result.scheduledAt };
      }
      return { result: 'deferred', httpStatus: response.status };
    } finally {
      clearTimeout(timeout);
    }
  };
}
