import "server-only";
import { getRuntime } from "./server";
import { privateJson } from "./http";
import { MemoryHttpError, memoryIdentity } from "./memory-access";
import { MemoryStore, MemoryStoreError } from "./memory-store";
import { MemoryFormError } from "./memory-form";
import { PhotoError } from "./photo";
import { getIssuedDailyQuestGuidance } from "./daily-quest-issued-guidance";

export { MemoryHttpError } from "./memory-access";

export async function memoryContext(request: Request, mutation = false) {
  const runtime = getRuntime();
  const person = await memoryIdentity(request, {
    baseURL: runtime.config.baseURL, participants: runtime.config.participants,
    getSession: options => runtime.auth.api.getSession(options),
  }, mutation);
  return { person, store: new MemoryStore(runtime.pool, runtime.config.participants, { questGuidance: getIssuedDailyQuestGuidance, personalOnly: true }) };
}

export function memoryFailure(error: unknown) {
  if (error instanceof MemoryHttpError || error instanceof MemoryFormError) return privateJson({ error: error.message }, error.status);
  if (error instanceof PhotoError) return privateJson({ error: error.message }, 400);
  if (error instanceof MemoryStoreError) {
    const messages: Record<string, string> = {
      FORBIDDEN: "참여를 완료한 뒤 기록을 확인해 주세요.", NOT_FOUND: "이 기록을 찾을 수 없어요.",
      NOT_READY: "여섯 명의 상대가 배정되면 기록을 남길 수 있어요.", LIMIT_REACHED: "기록은 한 사람당 30개까지 남길 수 있어요.",
      INVALID_INPUT: "배정된 날부터 오늘까지의 날짜와 기록 내용을 확인해 주세요.",
      QUEST_NOT_AVAILABLE: "완료한 내 미션에서 기록 남기기를 다시 눌러 주세요.",
      STALE_QUEST: "미션 내용이 새로 바뀌었어요. 작성한 글은 복사해 두고, 페이지를 새로고침한 뒤 미션에서 기록 남기기를 다시 눌러 주세요.",
      QUEST_ALREADY_RECORDED: "이 미션의 폴라로이드가 이미 있어요. 앨범에서 기존 기록을 수정해 주세요.",
      QUEST_NOTE_REQUIRED: "미션을 하며 있었던 일을 한 줄 남겨 주세요.",
    };
    return privateJson({ error: messages[error.code] ?? "기록을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요." }, error.status);
  }
  return privateJson({ error: "기록을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요." }, 503);
}
