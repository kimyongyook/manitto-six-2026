import type { GameState, ParticipantConfig } from "./game";
import { privateJson } from "./http";
import { REVEAL_AT, type PublicState } from "./shared";

interface StateDependencies {
  auth: { api: { getSession(input: { headers: Headers }): Promise<{
    user: { email: string; emailVerified: boolean };
  } | null> } };
  game: { getState(email: string | null): Promise<GameState> };
  config: { participants: readonly ParticipantConfig[] };
}

/** Identity comes only from the verified server session, never query/body/viewer headers. */
export async function readPublicState(request: Request, { auth, game, config }: StateDependencies) {
  const session = await auth.api.getSession({ headers: request.headers });
  const email = session?.user.emailVerified && config.participants.some(p => p.email === session.user.email.toLowerCase())
    ? session.user.email.toLowerCase() : null;
  const gameState = await game.getState(email);
  const state: PublicState = {
    ...gameState, configured: true, authMode: "link",
    serverNow: new Date().toISOString(), revealAt: REVEAL_AT,
  };
  return privateJson(state);
}
