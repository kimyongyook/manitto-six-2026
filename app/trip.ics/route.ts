import { plan, tripTime } from "@/lib/trip-plan";

const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(".000", "");
function fold(line: string) {
  let result = "", length = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (length + size > 74) { result += "\r\n "; length = 1; }
    result += char;
    length += size;
  }
  return result;
}

export function GET() {
  const out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Ensemble//Winter Day//KO", "CALSCALE:GREGORIAN",
    "X-WR-CALNAME:우리 밴드 겨울 단합회", "X-WR-TIMEZONE:Asia/Seoul"];
  plan.forEach(([time, name, desc], i) => {
    out.push("BEGIN:VEVENT", `UID:20261216-${i}@example.invalid`, "DTSTAMP:20261215T080000Z",
      "DTSTART:" + stamp(tripTime(time)),
      ...(plan[i + 1] ? ["DTEND:" + stamp(tripTime(plan[i + 1][0]))] : []),
      "SUMMARY:우리 밴드 · " + name, "DESCRIPTION:" + desc.replace(/,/g, "\\,"), "END:VEVENT");
  });
  out.push("END:VCALENDAR");
  return new Response(out.map(fold).join("\r\n") + "\r\n", { headers: {
    "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="ensemble-1216.ics"',
  } });
}
