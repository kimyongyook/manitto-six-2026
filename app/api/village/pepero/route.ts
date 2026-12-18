import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { peperoContext, peperoFailure } from "@/lib/pepero-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  try {
    const { person, store } = await peperoContext(request);
    return privateJson(await store.getState(person.email));
  } catch (error) { return peperoFailure(error); }
}

export async function POST(request: Request) {
  try {
    const { person, store } = await peperoContext(request, true);
    const body = await readJsonObject(request, ["outfitId"], ["outfitId"], 128);
    return privateJson(await store.setOutfit(person.email, body));
  } catch (error) { return peperoFailure(error); }
}
