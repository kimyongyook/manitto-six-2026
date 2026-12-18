import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { villageContext, villageFailure } from "@/lib/village-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function POST(request: Request) {
  try {
    const { person, store } = await villageContext(request, true);
    const body = await readJsonObject(request, ["starId"]);
    if (typeof body.starId !== "string") return privateJson({ error: "가까운 별을 골라 주세요." }, 400);
    return privateJson(await store.collect(person.email, body.starId));
  } catch (error) { return villageFailure(error); }
}
