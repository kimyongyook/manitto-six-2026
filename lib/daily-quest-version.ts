import { createHash } from "node:crypto";

// A content version prevents a form opened before a reissue from mutating the
// replacement. It is never an authorization token; ownership is checked in SQL.
export function getQuestRevision(questId: string, missionId: string): string | undefined {
  return missionId.startsWith("v2-r3-")
    ? createHash("sha256").update(`quest-content:${questId}:${missionId}`).digest("hex").slice(0, 24)
    : undefined;
}

export function matchesQuestRevision(questId: string, missionId: string, revision: unknown): boolean {
  return revision === getQuestRevision(questId, missionId);
}
