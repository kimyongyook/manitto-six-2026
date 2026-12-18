import { isSameOrigin } from "./http";
import type { ParticipantConfig } from "./game";

export class MemoryHttpError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export interface MemoryAccessDependencies {
  baseURL: string;
  participants: readonly ParticipantConfig[];
  getSession: (options: { headers: Headers }) => Promise<{ user: { email: string; emailVerified: boolean } } | null>;
}

/** The request's nickname, query and body never select an album owner. */
export async function memoryIdentity(request: Request, dependencies: MemoryAccessDependencies, mutation = false): Promise<ParticipantConfig> {
  if (mutation && !isSameOrigin(request, dependencies.baseURL)) throw new MemoryHttpError(403, "허용되지 않은 요청이에요.");
  const session = await dependencies.getSession({ headers: request.headers });
  const person = session?.user.emailVerified
    ? dependencies.participants.find(entry => entry.email === session.user.email.toLowerCase()) : undefined;
  if (!person) throw new MemoryHttpError(401, "기존 로그인 기기에서 이용할 수 있어요.");
  const expectedViewer = request.headers.get("X-Memory-Viewer");
  if (expectedViewer !== null && expectedViewer !== encodeURIComponent(person.name)) {
    throw new MemoryHttpError(403, "로그인한 사람이 바뀌었어요. 페이지를 새로고침해 주세요.");
  }
  return person;
}
