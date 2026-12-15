/** 버그 신고에 붙일 오류 이름. 오류 글은 파일 이름이나 채팅 글이 섞일 수 있어 아예 쓰지 않고, 정해 둔 종류 이름만 남긴다. */
const KINDS = new Set(["Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "AbortError", "TimeoutError", "DataCloneError", "QuotaExceededError", "NotAllowedError", "NotFoundError", "NetworkError", "SecurityError"]);
const CODES = new Set(["invalid_request", "invalid_params", "unknown_method", "capability_denied", "consent_required", "not_permitted", "rate_limited", "unavailable", "action_failed", "cancelled", "timeout", "conflict", "too_large"]);
export function kind(e: unknown): string {
  const err = e as { name?: unknown; code?: unknown } | null, name = typeof err?.name === "string" && KINDS.has(err.name) ? err.name : "Error";
  return typeof err?.code === "string" && CODES.has(err.code) ? `${name} (${err.code})` : name;
}
