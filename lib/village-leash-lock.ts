import type { PoolClient } from "pg";
import { EVENT_ID } from "./game";

/** Always acquire this before presence locks. Only six players share this short lease. */
export async function lockVillageLeashes(client: PoolClient): Promise<void> {
  const result = await client.query("SELECT event_id FROM manitto_village_leash_world WHERE event_id = $1 FOR UPDATE", [EVENT_ID]);
  if (!result.rows.length) throw new Error("Village leash state unavailable");
}
