import type { ParticipantName } from "./shared";
import type { CareActivityId } from "./puppy-care";

export const JOB_REWARD = 5;
export const CLEAN_REWARD = 2;
export const FARM_ANCHOR = { x: 7, y: 13 } as const;
export const JOB_DISTANCE = 2.5;
export const CLEAN_DISTANCE = 2;
export const JOB_STEP_MS = 700;
export const JOB_TTL_MS = 5 * 60_000;
export const JOB_KINDS = ["care", "cabbage", "carrot", "wood"] as const;
export type JobKind = typeof JOB_KINDS[number];
export const JOB_CATALOG: Record<JobKind, { title: string; description: string; task: string; steps: number }> = {
  care: { title: "몽실 돌보기", description: "예뻐해 주기부터 산책과 건강 돌봄까지, 몽실와 다정한 시간을 보내요.", task: "몽실와 함께할 돌봄을 골라 주세요", steps: 3 },
  cabbage: { title: "배추밭 김매기", description: "배추 사이에 숨어 있는 잡초를 쏙쏙 뽑아요.", task: "반짝이는 칸의 잡초를 뽑아 주세요", steps: 6 },
  carrot: { title: "당근 수확", description: "잘 익은 당근을 뽑아 바구니에 담아요.", task: "반짝이는 칸의 당근을 뽑아 주세요", steps: 6 },
  wood: { title: "악기용 목재 벌목", description: "기타와 악기로 태어날 나무를 차곡차곡 모아요.", task: "표시된 나무를 톡, 목재를 모아 주세요", steps: 6 },
};
export interface JobRun {
  id: string;
  kind: JobKind;
  progress: number;
  total: number;
  target: number;
  readyAt: string;
  expiresAt: string;
  careActivity?: CareActivityId | null;
  reward: number;
}
export interface JobsState { viewer: ParticipantName; serverNow: string; coins: number; activeJob: JobRun | null }
export type JobsActionInput =
  | { action: "start"; kind: "care"; careActivity?: CareActivityId }
  | { action: "start"; kind: Exclude<JobKind, "care"> }
  | { action: "step"; jobId: string; step: number; target: number }
  | { action: "cancel"; jobId: string }
  | { action: "clean"; poopId: string };
export type JobsRequest = JobsActionInput & { requestId: string };
export interface JobsResponse { state: JobsState; outcome?: { text: string; reward: number; completedKind?: JobKind; completedCareActivity?: CareActivityId; cleanedPoopId?: string } }
