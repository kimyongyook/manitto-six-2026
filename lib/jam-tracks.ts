import { FAR_AWAY_BARS, FAR_AWAY_BPM } from "./jam-far-away-meta";
/** Public track metadata only. No recordings or lyrics. */
export const JAM_TRACK_IDS = ["winter-stage", "far-away-jam"] as const;
export type JamTrackId = typeof JAM_TRACK_IDS[number];
export const DEFAULT_JAM_TRACK_ID: JamTrackId = "winter-stage";
export const JAM_SCORE_VERSION = "3";
export interface JamTrack {
  id: JamTrackId;
  title: string;
  subtitle: string;
  description: string;
  bpm: number;
  bars: number;
}
export const JAM_TRACKS: readonly JamTrack[] = [
  { id: "winter-stage", title: "눈 내리는 작은 무대", subtitle: "우리 마을의 기본 곡", description: "C · Am · F · G로 이어지는 포근한 4마디 합주예요.", bpm: 104, bars: 4 },
  { id: "far-away-jam", title: "Far Away · 8비트", subtitle: "Lacuna · 함께 연주하는 한 곡", description: "베이스와 기타, 드럼 위에 보컬 멜로디를 얹어요. 첫 연주는 처음부터, 친구들은 같은 박자에 합류해요.", bpm: FAR_AWAY_BPM, bars: FAR_AWAY_BARS },
];
export function getJamTrack(id: unknown): JamTrack | null { return JAM_TRACKS.find(track => track.id === id) ?? null; }
