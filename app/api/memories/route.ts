import { privateJson } from "@/lib/http";
import { memoryContext, memoryFailure } from "@/lib/memory-http";
import { readMemoryForm } from "@/lib/memory-form";
import { deleteMemoryPhoto, uploadMemoryPhoto } from "@/lib/memory-media";
import type { PhotoInfo } from "@/lib/memory-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { person, store } = await memoryContext(request);
    return privateJson(await store.list(person.email));
  } catch (error) { return memoryFailure(error); }
}

export async function POST(request: Request) {
  let photo: PhotoInfo | null = null;
  let saved = false;
  try {
    const { person, store } = await memoryContext(request, true);
    const form = await readMemoryForm(request);
    await store.validateWrite(person.email, form.input);
    if (form.photo) photo = await uploadMemoryPhoto(form.photo);
    await store.create(person.email, form.input, photo);
    saved = true;
    return privateJson({ success: true }, 201);
  } catch (error) { return memoryFailure(error); }
  finally { if (!saved && photo) await deleteMemoryPhoto(photo.pathname); }
}
