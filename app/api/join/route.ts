import { privateJson } from "@/lib/http";

export function POST() {
  return privateJson({ error: "참여 신청이 마감됐어요." }, 410);
}
