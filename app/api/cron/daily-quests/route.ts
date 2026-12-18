import { privateJson } from "@/lib/http";

export function GET() {
  return privateJson({ error: "일일 미션 알림이 종료됐어요." }, 410);
}
