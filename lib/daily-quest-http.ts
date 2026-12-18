import "server-only";
import { getDailyQuestRuntime } from "./daily-quest-runtime";
import { DailyQuestError } from "./daily-quest-store";
import { isSameOrigin, privateJson } from "./http";
import { JsonBodyError } from "./json-body";

export class DailyQuestHttpError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}
export async function dailyQuestContext(request: Request, mutation = false) {
  const runtime = getDailyQuestRuntime();
  if (mutation && !isSameOrigin(request, runtime.config.baseURL)) throw new DailyQuestHttpError(403, "홈페이지에서 다시 시도해 주세요.");
  const session = await runtime.auth.api.getSession({ headers: request.headers });
  const person = session?.user.emailVerified ? runtime.config.participants.find(person => person.email === session.user.email.toLowerCase()) : undefined;
  if (!person) throw new DailyQuestHttpError(401, "기존 로그인 기기에서 이용할 수 있어요.");
  if (request.headers.get("X-Daily-Quest-Viewer") !== encodeURIComponent(person.name)) throw new DailyQuestHttpError(403, "로그인한 사람이 바뀌었어요. 초대장을 다시 열어 주세요.");
  return { store: runtime.store, person };
}
export function dailyQuestFailure(error: unknown) {
  if (error instanceof DailyQuestHttpError || error instanceof JsonBodyError) return privateJson({ error: error.message }, error.status);
  if (error instanceof DailyQuestError) {
    const messages: Record<string, string> = { FORBIDDEN: "본인 초대장을 먼저 확인해 주세요.", INVALID_INPUT: "요청 내용을 확인해 주세요.", NOT_FOUND: "오늘의 내 미션을 다시 열어 주세요.", NOT_READY: "아직 오늘의 미션이 준비되지 않았어요." };
    if (error.code === "STALE_QUEST") return privateJson({ error: "미션 내용이 새로 바뀌었어요. 페이지를 새로고침하고 미션을 다시 열어 주세요." }, 409);
    return privateJson({ error: messages[error.code] ?? "미션 봉투를 준비하고 있어요. 잠시 뒤 다시 열어 주세요." }, error.status);
  }
  return privateJson({ error: "미션을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요." }, 503);
}
