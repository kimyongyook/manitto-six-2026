export class JsonBodyError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

/** Bound actual bytes even if Content-Length is absent or dishonest. */
export async function readJsonObject(request: Request, allowedKeys: readonly string[], requiredKeys = allowedKeys, limit = 8192): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
    throw new JsonBodyError(415, "JSON 형식으로 요청해 주세요.");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(declared) || declared < 0 || declared > limit) throw new JsonBodyError(413, "요청이 너무 커요.");
  if (!request.body) throw new JsonBodyError(400, "내용을 입력해 주세요.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => undefined);
        throw new JsonBodyError(413, "요청이 너무 커요.");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let value: unknown;
  try { value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new JsonBodyError(400, "요청 내용을 확인해 주세요."); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new JsonBodyError(400, "요청 내용을 확인해 주세요.");
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some(key => !allowedKeys.includes(key)) || requiredKeys.some(key => !Object.hasOwn(body, key))) {
    throw new JsonBodyError(400, "허용되지 않은 항목이 있어요.");
  }
  return body;
}
