import { privateJson } from "@/lib/http";
import { memoryContext, memoryFailure } from "@/lib/memory-http";
import { readMemoryPhoto } from "@/lib/memory-media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { person, store } = await memoryContext(request);
    const { id } = await context.params;
    // The DB checks owner/reveal permission before touching private object storage.
    const photo = await store.photo(person.email, id);
    return await readMemoryPhoto(photo) ?? privateJson({ error: "사진을 찾을 수 없어요." }, 404);
  } catch (error) { return memoryFailure(error); }
}
