import { privateJson } from "@/lib/http";
import { readJsonObject } from "@/lib/json-body";
import { villageContext, villageFailure } from "@/lib/village-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 15;

export async function GET(request: Request) {
  try {
    const { person, store } = await villageContext(request);
    const kind = new URL(request.url).searchParams.get("kind");
    if (kind !== "notice" && kind !== "ideas" && kind !== "tea") return privateJson({ error: "게시판을 선택해 주세요." }, 400);
    return privateJson({ posts: await store.board(person.email, kind) });
  } catch (error) { return villageFailure(error); }
}

export async function POST(request: Request) {
  try {
    const { person, store } = await villageContext(request, true);
    const body = await readJsonObject(request, ["kind", "title", "body"]);
    if ((body.kind !== "notice" && body.kind !== "ideas" && body.kind !== "tea") || typeof body.title !== "string" || typeof body.body !== "string") {
      return privateJson({ error: "게시판과 글 내용을 확인해 주세요." }, 400);
    }
    return privateJson({ post: await store.post(person.email, { kind: body.kind, title: body.title, body: body.body }) }, 201);
  } catch (error) { return villageFailure(error); }
}
