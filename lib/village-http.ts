import "server-only";
import { getRuntime } from "./server";
import { isSameOrigin, privateJson } from "./http";
import { JsonBodyError } from "./json-body";
import { VillageStore, VillageStoreError } from "./village-store";

export class VillageHttpError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export async function villageContext(request: Request, mutation = false) {
  const runtime = getRuntime();
  if (mutation && !isSameOrigin(request, runtime.config.baseURL)) throw new VillageHttpError(403, "허용되지 않은 요청이에요.");
  const session = await runtime.auth.api.getSession({ headers: request.headers });
  const person = session?.user.emailVerified
    ? runtime.config.participants.find(p => p.email === session.user.email.toLowerCase()) : undefined;
  if (!person) throw new VillageHttpError(401, "기존 로그인 기기에서 이용할 수 있어요.");
  return { person, store: new VillageStore(runtime.pool, runtime.config.participants) };
}

export function villageFailure(error: unknown) {
  if (error instanceof VillageHttpError || error instanceof JsonBodyError) return privateJson({ error: error.message }, error.status);
  if (error instanceof VillageStoreError) {
    const messages: Record<string, string> = {
      FORBIDDEN: "참여를 완료한 뒤 마을에 들어와 주세요.",
      INVALID_INPUT: "글자 수와 입력 내용을 확인해 주세요.",
      NOT_FOUND: "이 기록을 찾을 수 없어요.",
      NOT_NEAR: "가까이 다가간 뒤 다시 눌러 주세요.",
      NOT_IN_ROOM: "먼저 마을에 들어와 주세요. 연결이 끊겼다면 다시 입장해 주세요.",
      LIMIT_REACHED: "게시글은 한 사람당 30개까지 보관해요. 소식·합주의 새 글은 합쳐 하루 30개까지 남길 수 있어요.",
      RATE_LIMITED: "잠시 쉬었다가 다시 시도해 주세요.",
      STALE_CONTROLLER: "다른 창에서 마을을 이용하고 있어요. 이 창에서 이어하려면 다시 연결해 주세요.",
      LEASH_TARGET_ONLINE: "친구가 접속 중이거나 아직 연결을 정리 중이에요. 잠시 뒤 다시 연결해 주세요.",
      LEASH_BUSY: "한 번에 한 친구와 산책해요. 이미 연결된 목줄을 먼저 풀어 주세요.",
      LEASH_IN_JAM: "합주실에 있는 동안에는 목줄을 연결할 수 없어요.",
    };
    const response = privateJson({ error: messages[error.code] ?? "마을에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.", code: error.code }, error.status);
    if (error.status === 429) response.headers.set("Retry-After", String(error.retryAfter ?? 2));
    return response;
  }
  return privateJson({ error: "마을에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요." }, 503);
}
