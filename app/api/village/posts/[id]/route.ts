import { privateJson } from "@/lib/http";
import { villageContext, villageFailure } from "@/lib/village-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { person, store } = await villageContext(request, true);
    const { id } = await context.params;
    await store.removePost(person.email, id);
    return privateJson({ success: true });
  } catch (error) { return villageFailure(error); }
}
