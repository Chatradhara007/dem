// Normalises errors from FastAPI (Role 1's ApiError) and from fixtures into one message for the UI.

export class AppApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function friendlyError(err: unknown): string {
  const e = err as { status?: number; code?: string; message?: string };
  switch (e?.code) {
    case "CONFLICT_REVISION_MISMATCH":
      return "Someone changed this in the meantime. The latest version is shown — please check and try again.";
    case "FORBIDDEN_ROLE":
      return "This account isn't allowed to do that in this family circle.";
    case "UNAUTHENTICATED":
      return "Please sign in again.";
    case "APP_CHECK_FAILED":
      return "This app couldn't be verified (App Check). Reload the page; in development, register the debug token.";
    case "INVALID_TRANSITION":
      return "That change isn't possible from the current state.";
    case "VALIDATION_ERROR":
      return e.message || "Some details are missing.";
    case "NOT_FOUND":
      return "That item no longer exists.";
  }
  if (/app.?check/i.test(e?.message ?? "")) {
    return "This browser isn't verified by App Check yet. In development: copy the debug token from the browser console into Firebase → App Check → Manage debug tokens, then reload.";
  }
  if (e instanceof TypeError || /fetch/i.test(e?.message ?? "")) {
    return "Can't reach the Anchor server. Check your connection; nothing was sent.";
  }
  return e?.message || "Something went wrong.";
}
