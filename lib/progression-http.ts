import "server-only";
import { getRuntime } from "./server";
import { isSameOrigin, privateJson } from "./http";
import { JsonBodyError } from "./json-body";
import { ProgressionStore, ProgressionStoreError } from "./progression-store";

class ProgressionHttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
export async function progressionContext(request: Request, mutation = false) {
  const runtime = getRuntime();
  if (mutation && !isSameOrigin(request, runtime.config.baseURL)) throw new ProgressionHttpError(403, "ORIGIN_REJECTED", "허용되지 않은 요청이에요.");
  const session = await runtime.auth.api.getSession({ headers: request.headers });
  const person = session?.user.emailVerified ? runtime.config.participants.find(entry => entry.email === session.user.email.toLowerCase()) : undefined;
  if (!person) throw new ProgressionHttpError(401, "UNAUTHENTICATED", "기존 로그인 기기에서 이용할 수 있어요.");
  if (request.headers.get("X-Village-Viewer") !== encodeURIComponent(person.name)) throw new ProgressionHttpError(403, "VIEWER_CHANGED", "로그인한 사람이 바뀌었어요. 마을을 새로 열어 주세요.");
  return { person, store: new ProgressionStore(runtime.pool, runtime.config.participants) };
}
export function progressionFailure(error: unknown) {
  if (error instanceof ProgressionHttpError || error instanceof ProgressionStoreError) return privateJson({ error: error.message, code: error.code }, error.status);
  if (error instanceof JsonBodyError) return privateJson({ error: error.message, code: "INVALID_INPUT" }, error.status);
  return privateJson({ error: "마을 상점에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.", code: "UNAVAILABLE" }, 503);
}
