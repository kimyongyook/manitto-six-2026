import { privateJson } from "@/lib/http";
import { memoryContext, memoryFailure } from "@/lib/memory-http";
import { readMemoryForm } from "@/lib/memory-form";
import { deleteMemoryPhoto, uploadMemoryPhoto } from "@/lib/memory-media";
import type { PhotoInfo } from "@/lib/memory-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  let replacement: PhotoInfo | undefined;
  let saved = false;
  try {
    const { person, store } = await memoryContext(request, true);
    const { id } = await context.params;
    const form = await readMemoryForm(request);
    await store.validateWrite(person.email, form.input, id);
    if (form.photo) replacement = await uploadMemoryPhoto(form.photo);
    const updated = await store.update(person.email, id, form.input, replacement ?? (form.removePhoto ? null : undefined));
    saved = true;
    await deleteMemoryPhoto(updated.oldPhotoPath);
    return privateJson({ success: true });
  } catch (error) { return memoryFailure(error); }
  finally { if (!saved && replacement) await deleteMemoryPhoto(replacement.pathname); }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const { person, store } = await memoryContext(request, true);
    const { id } = await context.params;
    const removed = await store.remove(person.email, id);
    await deleteMemoryPhoto(removed.oldPhotoPath);
    return privateJson({ success: true });
  } catch (error) { return memoryFailure(error); }
}
