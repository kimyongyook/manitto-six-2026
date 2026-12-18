import "server-only";
import { randomUUID } from "node:crypto";
import { del, get, put } from "@vercel/blob";
import { normalizePhoto } from "./photo";
import type { PhotoInfo } from "./memory-store";

export async function uploadMemoryPhoto(file: File): Promise<PhotoInfo> {
  const image = await normalizePhoto(file);
  const pathname = `manitto-2026/${randomUUID()}.webp`;
  const blob = await put(pathname, image.bytes, {
    access: "private", addRandomSuffix: false, allowOverwrite: false,
    contentType: image.contentType, abortSignal: AbortSignal.timeout(20_000),
  });
  return { pathname: blob.pathname, contentType: image.contentType, size: image.size, width: image.width, height: image.height };
}

export async function deleteMemoryPhoto(pathname: string | null | undefined) {
  if (!pathname) return;
  try { await del(pathname, { abortSignal: AbortSignal.timeout(10_000) }); }
  catch { console.warn("Memory photo cleanup deferred."); }
}

export async function readMemoryPhoto(photo: PhotoInfo) {
  const result = await get(photo.pathname, { access: "private", abortSignal: AbortSignal.timeout(20_000) });
  if (!result || result.statusCode !== 200) return null;
  return new Response(result.stream, { headers: {
    "Content-Type": "image/webp", "Content-Disposition": 'inline; filename="memory.webp"',
    "Cache-Control": "private, no-store, max-age=0", "Vary": "Cookie",
    "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
  } });
}
