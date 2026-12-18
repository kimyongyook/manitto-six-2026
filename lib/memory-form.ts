import type { MemoryInput } from "./memories";
import { MAX_UPLOAD_BYTES } from "./photo";

export class MemoryFormError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

const MAX_REQUEST_BYTES = 2 * 1024 * 1024;

export async function readMemoryForm(request: Request): Promise<{ input: MemoryInput; photo: File | null; removePhoto: boolean }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data;")) throw new MemoryFormError("기록 형식을 확인해 주세요.");
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_REQUEST_BYTES) throw new MemoryFormError("사진 용량이 너무 커요.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new MemoryFormError("기록 내용을 입력해 주세요.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > MAX_REQUEST_BYTES) {
        await reader.cancel();
        throw new MemoryFormError("사진 용량이 너무 커요.", 413);
      }
      chunks.push(part.value);
    }
  } finally { reader.releaseLock(); }
  let form: FormData;
  try {
    form = await new Response(new Uint8Array(Buffer.concat(chunks)), { headers: { "Content-Type": contentType } }).formData();
  } catch { throw new MemoryFormError("기록을 읽지 못했어요. 다시 시도해 주세요."); }
  const allowed = new Set(["title", "note", "happenedOn", "photo", "removePhoto", "questId", "questRevision"]);
  for (const key of form.keys()) {
    if (!allowed.has(key) || form.getAll(key).length !== 1) throw new MemoryFormError("기록 형식을 확인해 주세요.");
  }
  const title = form.get("title");
  const note = form.get("note") ?? "";
  const happenedOn = form.get("happenedOn");
  const questId = form.get("questId");
  const questRevision = form.get("questRevision");
  if (questRevision !== null && (questId === null || typeof questRevision !== "string" || !/^[a-f0-9]{24}$/.test(questRevision))) throw new MemoryFormError("연결할 미션을 다시 열어 주세요.");
  if (questId !== null && (typeof questId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(questId))) {
    throw new MemoryFormError("연결할 미션을 다시 열어 주세요.");
  }
  if (typeof title !== "string" || !title.trim() || title.trim().length > 80 ||
      typeof note !== "string" || note.trim().length > 1200 ||
      typeof happenedOn !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(happenedOn)) {
    throw new MemoryFormError("제목, 날짜, 메모 길이를 확인해 주세요.");
  }
  const file = form.get("photo");
  if (file !== null && !(file instanceof File)) throw new MemoryFormError("사진 파일을 다시 선택해 주세요.");
  const photo = file instanceof File && file.size > 0 ? file : null;
  if (photo && photo.size > MAX_UPLOAD_BYTES) throw new MemoryFormError("사진 용량이 너무 커요.", 413);
  const remove = form.get("removePhoto");
  if (remove !== null && remove !== "true" && remove !== "false") throw new MemoryFormError("사진 설정을 확인해 주세요.");
  if (photo && remove === "true") throw new MemoryFormError("사진을 지우거나 새로 선택해 주세요.");
  return { input: { title: title.trim(), note: note.trim(), happenedOn, ...(questId === null ? {} : { questId }), ...(questRevision === null ? {} : { questRevision: questRevision as string }) }, photo, removePhoto: remove === "true" };
}
