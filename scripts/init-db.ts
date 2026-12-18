import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import { getMigrations } from "better-auth/db/migration";
import { createManittoAuth } from "../lib/auth-factory";
import { readCoreConfig } from "../lib/config";
import { EVENT_ID } from "../lib/game";

async function main() {
  if (!existsSync(resolve(".vercel/project.json"))) {
    throw new Error("먼저 대상 Vercel 프로젝트를 연결하고 확인해 주세요.");
  }
  if (existsSync(resolve(".env.local"))) process.loadEnvFile(resolve(".env.local"));
  const config = readCoreConfig();
  const pool = new Pool({ connectionString: config.databaseUrl, max: 2, connectionTimeoutMillis: 10_000 });
  try {
    const auth = createManittoAuth({
      pool, baseURL: config.baseURL, secret: config.secret, participants: config.participants,
      sendCode: async () => { throw new Error("초기화 중에는 메일을 보내지 않습니다."); },
    });
    const migrations = await getMigrations(auth.options);
    await migrations.runMigrations();
    await pool.query(readFileSync(resolve("scripts/game-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/mail-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/memory-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/auth-abuse-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/village-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/adventure-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/progression-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/pranks-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/jam-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/leash-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/jobs-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/puppy-care-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/daily-quest-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/quest-memory-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/quest-feedback-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/merge-schema.sql"), "utf8"));
    await pool.query(readFileSync(resolve("scripts/pepero-schema.sql"), "utf8"));

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT id FROM manitto_events WHERE id = $1 FOR UPDATE", [EVENT_ID]);
      for (const person of config.participants) {
        await client.query(
          "INSERT INTO manitto_participants (event_id, name, email) VALUES ($1, $2, $3) ON CONFLICT (event_id, name) DO NOTHING",
          [EVENT_ID, person.name, person.email],
        );
      }
      const existing = await client.query<{ name: string; email: string }>(
        "SELECT name, email FROM manitto_participants WHERE event_id = $1", [EVENT_ID],
      );
      if (existing.rows.length !== config.participants.length || config.participants.some(p => !existing.rows.some(row => row.name === p.name && row.email === p.email))) {
        throw new Error("저장된 명단이 설정과 다릅니다. 기존 참가자와 배정은 변경하지 않았습니다.");
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
    console.log("인증 테이블과 참가자 6명을 준비했습니다. 추첨 및 이메일 발송은 실행하지 않았습니다.");
  } finally { await pool.end(); }
}

main().catch(() => {
  // Provider errors may embed credentials or email addresses; never dump them.
  console.error("초기화하지 못했습니다. Vercel 프로젝트 연결, 필수 환경변수, DB 연결 및 기존 명단 일치 여부를 확인해 주세요.");
  process.exitCode = 1;
});
