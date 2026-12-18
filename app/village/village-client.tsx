"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { NAMES, type ParticipantName } from "@/lib/shared";
import { BOARDS, EMOTE_TTL_MS, MAX_SYNC_DISTANCE, MOVEMENT_TILES_PER_SECOND, SPAWNS, STARS, WORLD_HEIGHT, WORLD_WIDTH, canStand, tileDistance, type BoardKind, type BoardPost, type Direction, type Emote, type RoomMessage, type RoomPlayer, type VillageSnapshot } from "@/lib/village";
import { LEASH_ATTACH_DISTANCE } from "@/lib/village-leash";
import { LeashLines, OfflineFriendCard } from "./leash-art";
import { LeashMotionLayer } from "./leash-motion-layer";
import { useMergeGame } from "./use-merge-game";
import { MergePanel } from "./merge-panel";
import { MergeCartArt } from "./merge-art";
import "./merge-game.css";
import { BoardSprite, StarSprite, WinterGround, WinterSprite } from "./sprites";
import { NPC_RADIUS, VILLAGE_NPCS, nearestNpc, villageNpcsAt, type NpcId } from "@/lib/village-npcs";
import { NpcSprite } from "./npc-sprites";
import { PeperoProvider, usePeperoEvent } from "./pepero-context";
import { PeperoVillageDecor } from "./pepero-art";
import { PEPERO_NPC_DIALOGUES } from "@/lib/pepero-dialogue";
import { peperoWeaponFor } from "@/lib/pepero-event";
import { useVillageRealtime } from "./use-village-realtime";
import { acceptMotion, mergeMessages, mergePlayers, type MotionCache } from "./realtime-state";
import { ADVENTURE_KEY, CELLAR_ANCHOR, KEY_DISTANCE, CELLAR_DISTANCE, RAID_DISTANCE, type AdventureAction } from "@/lib/adventure";
import { useAdventure } from "./use-adventure";
import { AdventureMarker, AdventurePanel } from "./adventure-panel";
import { MonsterSprite } from "./adventure-art";
import { CombatEffects } from "./combat-effects";
import { FieldRaidControls } from "./field-raid-controls";
import { BOSS_CATALOG, getBoss, SHOP_ANCHOR, SHOP_DISTANCE, SHOP_KEY_ANCHOR, SHOP_KEY_DISTANCE, type BossId, type ProgressionActionInput, type PublicAppearance } from "@/lib/progression-catalog";
import { useProgression } from "./use-progression";
import { ShopKeySprite } from "./equipment-art";
import { ShopKeyDialog, WardrobeShop } from "./wardrobe-shop";
import { BONK_DISTANCE, type PranksActionInput } from "@/lib/pranks";
import { usePranks } from "./use-pranks";
import { BonkEffects, PoopDecorations } from "./pranks-art";
import { JAM_ANCHOR, JAM_DISTANCE, type JamActionInput } from "@/lib/jam";
import { useJam } from "./use-jam";
import { useJamAudio } from "./use-jam-audio";
import { JamRoom } from "./jam-room";
import { RehearsalEntranceSprite } from "./jam-art";
import { CLEAN_DISTANCE, CLEAN_REWARD, FARM_ANCHOR, JOB_DISTANCE, type JobsActionInput } from "@/lib/jobs";
import { useJobs } from "./use-jobs";
import { JobsPanel } from "./jobs-panel";
import { FarmWorkSprite } from "./jobs-art";
import { useVillageCamera } from "./use-village-camera";
import { VILLAGE_PAN_THRESHOLD, type VillageCameraFrame } from "@/lib/village-camera";
import { VillageMinimap } from "./village-minimap";
import { chooseCleanTarget, chooseRaidTarget } from "@/lib/village-targeting";
import { villageTileAtPoint, villageWalkPath } from "@/lib/village-path";
import { resolveVillageKey, villageKeyId } from "@/lib/village-keyboard";
import { GameIcon, SkillButton, GameHudToolbar, GameSkillBar, GameHudPanel, GameHudChat } from "./game-hud";
import "./jobs-entry.css";
import "./jam-entry.css";
import "./pranks.css";
import "./equipment.css";
import "./npc.css";
import "./adventure.css";
import "./game-layout.css";
import "./pepero-event.css";
import "./pepero-ui.css";
import "./village-mobile.css";

type Pose = { x: number; y: number; direction: Direction };
type Connection = "connecting" | "online" | "offline" | "paused";
type Notice = { kind: "success" | "error"; text: string } | null;
const MERGE_ANCHOR = { x: 3, y: 6 };
const SYNC_MS = 2000;
const IDLE_MS = 10 * 60 * 1000;
const CHAT_TIME = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hour12: false });
const POST_DATE = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric" });
const DIRECTIONS: Record<Direction, { dx: number; dy: number; label: string; symbol: string }> = { up: { dx: 0, dy: -1, label: "위로 이동", symbol: "↑" }, down: { dx: 0, dy: 1, label: "아래로 이동", symbol: "↓" }, left: { dx: -1, dy: 0, label: "왼쪽으로 이동", symbol: "←" }, right: { dx: 1, dy: 0, label: "오른쪽으로 이동", symbol: "→" } };

class VillageError extends Error {
  constructor(message: string, readonly status: number, readonly retryMs = 0, readonly code = "") { super(message); }
}

async function readResponse<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const retry = response.headers.get("Retry-After");
    const retryMs = retry ? /^\d+(\.\d+)?$/.test(retry) ? Number(retry) * 1000 : Math.max(0, Date.parse(retry) - Date.now()) : 3000;
    const serverMessage = typeof data.error === "string" ? data.error : typeof data.message === "string" ? data.message : "";
    throw new VillageError(/[가-힣]/.test(serverMessage) ? serverMessage : response.status === 429 ? "너무 서두르지 않아도 괜찮아요. 잠시 뒤 다시 해 주세요." : response.status === 401 || response.status === 403 ? "초대장을 다시 확인해 주세요." : "잠시 연결이 어려워요. 조금 뒤 다시 시도해 주세요.", response.status, Number.isFinite(retryMs) ? retryMs : 3000, typeof data.code === "string" ? data.code : "");
  }
  return data as T;
}

function failureText(error: unknown) { return error instanceof VillageError ? error.message : "연결이 잠시 어려워요. 조금 뒤 다시 시도해 주세요."; }
function isAuthError(error: unknown) { return error instanceof VillageError && (error.status === 401 || error.status === 403); }
function retryDelay(error: unknown) { return error instanceof VillageError && error.status === 429 ? Math.max(2000, error.retryMs) : 0; }
async function post<T = { success: boolean }>(path: string, body: unknown, signal?: AbortSignal) {
  return readResponse<T>(await fetch(path, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal }));
}
function boardDate(iso: string) { return POST_DATE.format(new Date(iso)); }

function VillageActor({ player, position, own, emotion, message, raisedStatus, appearance, bonkId, onSelect, selected, leashOwner, smoothed = false, walking = false }: { player: RoomPlayer; position: Pose; own: boolean; emotion: Emote | null; message?: RoomMessage; raisedStatus: boolean; appearance?: PublicAppearance; bonkId?: string; onSelect?: () => void; selected?: boolean; leashOwner?: ParticipantName; smoothed?: boolean; walking?: boolean }) {
  const [target, setTarget] = useState({ x: position.x, y: position.y, teleport: false });
  if (target.x !== position.x || target.y !== position.y) setTarget({ x: position.x, y: position.y, teleport: !own && Math.abs(target.x - position.x) + Math.abs(target.y - position.y) >= 2 });
  const status = player.online ? "온라인" : "오프라인";
  return <div className={`village-player ${own ? "is-you" : ""} ${player.online ? "is-online" : "is-offline"} ${raisedStatus ? "has-raised-status" : ""} ${target.teleport ? "is-teleporting" : ""} ${bonkId ? "is-bonked" : ""} ${selected ? "is-selected-friend" : ""} ${leashOwner ? "is-leashed" : ""} ${smoothed ? "is-leash-smoothed" : ""} ${walking ? "is-leash-walking" : ""}`}  style={{ left: `${(position.x + .5) / WORLD_WIDTH * 100}%`, top: `${(position.y + 1) / WORLD_HEIGHT * 100}%`, zIndex: 20 + position.y }} aria-label={`${player.name}${own ? ", 나" : ""}, ${status}`}>
    <span className="player-presence" title={status} aria-label={status}><i aria-hidden="true"/><span aria-hidden="true">{player.online ? "ON" : "OFF"}</span></span>
    {message ? <div className="player-bubble">{message.text}</div> : emotion && player.online ? <span className="player-emote" aria-label={emotion === "heart" ? "하트" : "손 흔들기"}>{emotion === "heart" ? "♥" : "✋"}</span> : null}<WinterSprite key={bonkId ?? "resting"} name={player.name} direction={position.direction} wave={player.online && emotion === "wave"} appearance={appearance}/><span className="player-name">{player.name}{own ? <i>나</i> : null}</span>
    {leashOwner ? <span className="player-leash-tag">{leashOwner}와 산책</span> : null}
    {onSelect ? <button type="button" className="player-friend-target" aria-label={`${player.name}, 오프라인 친구 산책`} aria-pressed={selected} onClick={onSelect}/> : null}
  </div>;
}

function NpcConversation({ id, onClose, onActivity, onWalk, onAdventure, onCare }: { id: NpcId; onClose: () => void; onActivity: () => void; onWalk: (direction: Direction) => void; onAdventure?: () => void; onCare?: () => void }) {
  const festival = usePeperoEvent();
  const original = VILLAGE_NPCS.find((resident) => resident.id === id)!;
  const npc = festival.active ? { ...original, ...PEPERO_NPC_DIALOGUES[id] } : original;
  const [line, setLine] = useState(0);
  const card = useRef<HTMLElement>(null);
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, []);
  const shownLine = Math.min(line, npc.lines.length - 1);
  const last = shownLine >= npc.lines.length - 1;
  return <section ref={card} className={`npc-conversation npc-theme-${id}`} tabIndex={-1} aria-labelledby="npc-conversation-name" onKeyDown={(event) => { if (event.nativeEvent.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return; const intent = resolveVillageKey(event.nativeEvent); const direction = intent?.type === "move" ? intent.direction : null; if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); } else if (direction) { event.preventDefault(); event.stopPropagation(); onWalk(direction); } }}>
    <div className="npc-conversation-portrait" aria-hidden="true"><span/><NpcSprite id={id}/></div>
    <div className="npc-conversation-copy"><div className="npc-conversation-heading"><div><span>{npc.role}</span><h2 id="npc-conversation-name">{npc.name}<small>마을 주민</small></h2></div><button type="button" className="npc-close" aria-label={`${npc.name}와 대화 닫기`} onClick={onClose}>×</button></div>
      <p className="npc-dialogue-line" aria-live="polite" aria-atomic="true">{npc.lines[shownLine]}</p>
      {getBoss(id) && onAdventure ? <button type="button" className="village-small-button npc-raid-invite" onClick={onAdventure}>괴롭히기 · 오늘의 레이드 ↗</button> : null}
      {id === "puppy" && onCare ? <button type="button" className="village-small-button npc-care-invite" onClick={onCare}>몽실 돌봄·재롱 · +3~16코인 ♡</button> : null}
      <div className="npc-conversation-actions"><span aria-label={`전체 ${npc.lines.length}개 이야기 중 ${shownLine + 1}번째`}>{String(shownLine + 1).padStart(2, "0")} <i>/</i> {String(npc.lines.length).padStart(2, "0")}</span><button type="button" onClick={() => { onActivity(); if (last) onClose(); else setLine((current) => current + 1); }}>{last ? "다시 걸을게" : "다음 이야기"}<span aria-hidden="true">{last ? "↗" : "→"}</span></button></div>
    </div>
  </section>;
}

function VillageDialog({ children, titleId, onClose, busy = false }: { children: ReactNode; titleId: string; onClose: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); const previous = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { dialog?.close(); document.body.style.overflow = previous; }; }, []);
  return <dialog ref={ref} className="village-dialog" aria-labelledby={titleId} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}><button type="button" className="village-dialog-close" aria-label="게시판 닫기" onClick={onClose} disabled={busy}>×</button>{children}</dialog>;
}

function BoardPanel({ kind, name, canWrite, startWriting, now, onClose, onActivity, onSessionLost, onSaved }: { kind: BoardKind; name: ParticipantName; canWrite: boolean; startWriting: boolean; now: number; onClose: () => void; onActivity: () => void; onSessionLost: () => void; onSaved: () => void }) {
  const [posts, setPosts] = useState<BoardPost[] | null>(null);
  const [writing, setWriting] = useState(startWriting && canWrite);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const active = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const mutating = useRef(false);
  const blocked = busy || now < cooldown;

  const load = useCallback(async () => {
    active.current?.abort(); const controller = new AbortController(); active.current = controller;
    try {
      const data = await readResponse<{ posts: BoardPost[] }>(await fetch(`/api/village/posts?kind=${kind}`, { credentials: "same-origin", cache: "no-store", signal: controller.signal }));
      if (!controller.signal.aborted && mounted.current) { setPosts(data.posts); return true; }
    } catch (error) {
      if (controller.signal.aborted || !mounted.current) return false;
      if (isAuthError(error)) { onSessionLost(); return false; }
      setCooldown(Date.now() + retryDelay(error)); setNotice({ kind: "error", text: failureText(error) });
    }
    return false;
  }, [kind, onSessionLost]);

  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; active.current?.abort(); }; }, [load]);

  function close() { if (busy) return; if (writing && (title.trim() || body.trim())) setDiscarding(true); else onClose(); }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (blocked || !canWrite || mutating.current) return;
    if (!title.trim() || !body.trim()) { setNotice({ kind: "error", text: "제목과 이야기를 함께 적어 주세요." }); return; }
    mutating.current = true; setBusy(true); setNotice(null); onActivity();
    try { await post("/api/village/posts", { kind, title: title.trim(), body: body.trim() }); if (!mounted.current) return; onSaved(); setTitle(""); setBody(""); setWriting(false); const loaded = await load(); if (mounted.current) setNotice({ kind: "success", text: kind !== "ideas" ? "이야기를 붙였어요. 오늘의 강화 기회가 5회 늘었어요!" : loaded ? "게시판에 이야기를 붙였어요." : "글을 남겼어요. 목록은 다시 불러와 주세요." }); }
    catch (error) { if (isAuthError(error)) onSessionLost(); else if (mounted.current) { setCooldown(Date.now() + retryDelay(error)); setNotice({ kind: "error", text: failureText(error) }); } }
    finally { mutating.current = false; if (mounted.current) setBusy(false); }
  }
  async function remove(id: string) {
    if (blocked || mutating.current) return;
    mutating.current = true; setBusy(true); setNotice(null); onActivity();
    try { await readResponse(await fetch(`/api/village/posts/${encodeURIComponent(id)}`, { method: "DELETE", credentials: "same-origin", cache: "no-store" })); if (!mounted.current) return; setDeleteId(null); const loaded = await load(); if (mounted.current) setNotice({ kind: "success", text: loaded ? "내 글을 게시판에서 내렸어요." : "글을 삭제했어요. 목록은 다시 불러와 주세요." }); }
    catch (error) { if (isAuthError(error)) onSessionLost(); else if (mounted.current) { setCooldown(Date.now() + retryDelay(error)); setNotice({ kind: "error", text: failureText(error) }); } }
    finally { mutating.current = false; if (mounted.current) setBusy(false); }
  }

  return <VillageDialog titleId="village-board-title" onClose={close} busy={busy}><div className="board-dialog-heading"><span className="eyebrow">{kind === "ideas" ? "LITTLE IDEAS, BIG SMILES" : "NOTES FROM THE NEIGHBORHOOD"}</span><h2 id="village-board-title">{BOARDS[kind].label}<span aria-hidden="true">{kind === "ideas" ? "✧" : "✳"}</span></h2><p>{kind === "ideas" ? "해 보고 싶은 놀이, 마을에 있었으면 하는 것. 작은 생각을 나눠요." : "안부도, 약속도, 별것 아닌 이야기도. 우리끼리 편하게 남겨요."}</p></div>
    {kind !== "ideas" ? <p className="board-enhancement-hint">새 글 하나마다 오늘의 강화 기회 +5회 · 한국시간 자정까지 사용 · 소식·합주 게시판 합쳐 하루 30개까지</p> : null}
    <div className="board-mode-bar"><span>{canWrite ? "게시판 앞에 도착했어요." : `${kind === "ideas" ? "오른쪽" : kind === "tea" ? "중앙 합주실 오른쪽" : "왼쪽"} 게시판 앞으로 걸어가면 글을 쓸 수 있어요.`}</span><button type="button" className="village-small-button" disabled={!canWrite || blocked} onClick={() => { onActivity(); setWriting(true); }}>글 남기기 +</button></div>
    <div className="village-notice-area" aria-live="polite">{notice ? <p className={`village-notice ${notice.kind}`}>{notice.text}</p> : null}</div>
    {writing ? <form className="board-composer" onSubmit={(event) => void save(event)}><div className="board-field"><label htmlFor="board-title">제목 <span>{Array.from(title).length}/40</span></label><input id="board-title" autoFocus value={title} maxLength={40} required disabled={blocked || !canWrite} placeholder="어떤 이야기를 붙일까요?" onChange={(event) => { setTitle(Array.from(event.target.value).slice(0, 40).join("")); onActivity(); }}/></div><div className="board-field"><label htmlFor="board-body">이야기 <span>{Array.from(body).length}/500</span></label><textarea id="board-body" value={body} maxLength={500} rows={5} required disabled={blocked || !canWrite} placeholder={kind === "ideas" ? "우리 마을에서 함께 해 보고 싶은 놀이가 있나요?" : "오늘의 안부를 들려 주세요."} onChange={(event) => { setBody(Array.from(event.target.value).slice(0, 500).join("")); onActivity(); }}/></div><div className="board-compose-actions"><span>초대된 여섯 명에게만 보여요.</span><button type="submit" className="village-primary" disabled={blocked || !canWrite}>{busy ? "붙이는 중…" : now < cooldown ? "잠시 기다려 주세요" : "게시판에 붙이기"}</button></div></form> : null}
    {posts === null ? <div className="board-loading"><p>{notice?.kind === "error" ? "게시판을 가져오지 못했어요." : "붙여 둔 이야기들을 읽고 있어요."}</p>{notice?.kind === "error" ? <button className="village-text-button" disabled={blocked} onClick={() => void load()}>다시 불러오기</button> : <span className="village-spinner"/>}</div> : posts.length === 0 ? <div className="board-empty"><span aria-hidden="true">✎</span><h3>아직 아무도 적지 않은 첫 쪽지</h3><p>{canWrite ? "가장 먼저 이야기를 붙여 볼까요?" : "게시판 앞으로 걸어와 첫 이야기를 남겨 주세요."}</p></div> : <ul className="board-posts">{posts.map((entry) => <li key={entry.id} className={`board-post ${entry.kind}`}><span className="board-post-pin" aria-hidden="true"/><div className="board-post-meta"><strong>{entry.name}</strong><time dateTime={entry.createdAt}>{boardDate(entry.createdAt)}</time></div><h3>{entry.title}</h3><p>{entry.body}</p>{entry.name === name ? deleteId === entry.id ? <div className="board-delete-confirm"><span>이 글을 내릴까요? 되돌릴 수 없어요.</span><button type="button" disabled={blocked} onClick={() => setDeleteId(null)}>그대로 두기</button><button type="button" disabled={blocked} onClick={() => void remove(entry.id)}>삭제하기</button></div> : <button type="button" className="board-delete-button" disabled={blocked} aria-label={`${entry.title} 내 글 삭제`} onClick={() => setDeleteId(entry.id)}>내 글 삭제</button> : null}</li>)}</ul>}
    {discarding ? <div className="board-discard" role="alert"><p>작성 중인 쪽지를 닫을까요? 아직 저장하지 않은 내용은 사라져요.</p><div><button type="button" className="village-small-button" onClick={() => setDiscarding(false)}>계속 쓰기</button><button type="button" className="village-text-button" onClick={onClose}>저장하지 않고 닫기</button></div></div> : null}
  </VillageDialog>;
}

export default function VillageClient({ name, onSessionLost }: { name: ParticipantName; onSessionLost: () => void }) {
  return <PeperoProvider name={name} onSessionLost={onSessionLost}><VillageGame name={name} onSessionLost={onSessionLost}/></PeperoProvider>;
}

function VillageGame({ name, onSessionLost }: { name: ParticipantName; onSessionLost: () => void }) {
  const festival = usePeperoEvent();
  const [pose, setPose] = useState<Pose>({ ...SPAWNS[name], direction: "down" });
  const [snapshot, setSnapshot] = useState<VillageSnapshot | null>(null);
  const [livePlayers, setLivePlayers] = useState<MotionCache>({});
  const [liveMessages, setLiveMessages] = useState<RoomMessage[]>([]);
  const [realtimeAllowed, setRealtimeAllowed] = useState(false);
  const [superseded, setSuperseded] = useState(false);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [focused, setFocused] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [board, setBoard] = useState<{ kind: BoardKind; writing: boolean } | null>(null);
  const [talkingTo, setTalkingTo] = useState<NpcId | null>(null);
  const [adventureMode, setAdventureMode] = useState<"key" | "cellar" | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [raidFeedback, setRaidFeedback] = useState<string | null>(null);
  const [selectedBoss, setSelectedBoss] = useState<BossId>("momonga");
  const [wardrobeMode, setWardrobeMode] = useState<"wardrobe" | "shop" | "shop-key" | null>(null);
  const [selectedPoopId, setSelectedPoopId] = useState<string | null>(null);
  const [selectedFriend, setSelectedFriend] = useState<ParticipantName | null>(null);
  const [bonkTarget, setBonkTarget] = useState<ParticipantName | null>(null);
  const [jobsMode, setJobsMode] = useState<"farm" | "care" | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [hudPanel, setHudPanel] = useState<"menu" | "raid" | "updates" | null>(null);
  const [emotesOpen, setEmotesOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [cameraDragging, setCameraDragging] = useState(false);
  const [walkTarget, setWalkTarget] = useState<{ x: number; y: number } | null>(null);
  const gameRef = useRef<HTMLDivElement>(null);
  const camera = useVillageCamera(pose);
  const setMapViewport = useCallback((node: HTMLDivElement | null) => { mapRef.current = node; camera.viewportRef(node); }, [camera.viewportRef]);
  const [chat, setChat] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatUntil, setChatUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [localEmote, setLocalEmote] = useState<{ kind: Emote; until: number } | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const walkRoute = useRef<{ x: number; y: number }[]>([]);
  const mapPress = useRef<{ id: number; x: number; y: number; frame: VillageCameraFrame; dragged: boolean; interactive: boolean } | null>(null);
  const suppressMapClickUntil = useRef(0);
  const chatInput = useRef<HTMLInputElement>(null);
  const chatLog = useRef<HTMLDivElement>(null);
  const chatPinned = useRef(true);
  const chatWasOpen = useRef(false);
  const poseRef = useRef(pose);
  const alive = useRef(false);
  const online = useRef(false);
  const idle = useRef(false);
  const panelOpen = useRef(false);
  const restoreMapFocus = useRef(false);
  const actionActive = useRef(false);
  const chatActive = useRef(false);
  const composing = useRef(false);
  const lastActivity = useRef(Date.now());
  const lastMove = useRef(0);
  const moveSerial = useRef(0);
  const ackSerial = useRef(0);
  const held = useRef(new Map<string, Direction>());
  const queuedEmote = useRef<Emote | null>(null);
  const serverOffset = useRef(0);
  const scheduleSync = useRef<() => void>(() => {});
  const waiters = useRef<{ serial: number; resolve: (state: VillageSnapshot | null) => void }[]>([]);
  const sessionLost = useRef(onSessionLost);
  const realtimeApi = useRef<ReturnType<typeof useVillageRealtime> | null>(null);
  const supersededRef = useRef(false);
  const sessionRevoked = useRef(false);
  const controllerGeneration = useRef(0);
  const urgentSync = useRef(false);
  sessionLost.current = onSessionLost;

  const cancelWalk = useCallback(() => { walkRoute.current = []; setWalkTarget(null); mapPress.current = null; setCameraDragging(false); }, []);
  const clearKeys = useCallback(() => { held.current.clear(); cancelWalk(); }, [cancelWalk]);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    update(); preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  const touch = useCallback(() => { lastActivity.current = Date.now(); }, []);
  const closeBoard = useCallback(() => { restoreMapFocus.current = true; setBoard(null); panelOpen.current = false; touch(); }, [touch]);
  const closeConversation = useCallback(() => { setTalkingTo(null); touch(); mapRef.current?.focus({ preventScroll: true }); }, [touch]);
  const loseSession = useCallback(() => { sessionRevoked.current = true; controllerGeneration.current++; realtimeApi.current?.stop(); online.current = false; clearKeys(); setSnapshot(null); setLivePlayers({}); setLiveMessages([]); setBoard(null); setTalkingTo(null); setAdventureMode(null); setWardrobeMode(null); setJobsMode(null); setMergeOpen(false); setSelectedPoopId(null); setHudPanel(null); setChatOpen(false); setChat(""); setNotice(null); waiters.current.splice(0).forEach((waiter) => waiter.resolve(null)); sessionLost.current(); }, [clearKeys]);
  const suspendForOtherWindow = useCallback(() => {
    supersededRef.current = true; controllerGeneration.current++; online.current = false; clearKeys(); panelOpen.current = false;
    setSuperseded(true); setBoard(null); setTalkingTo(null); setAdventureMode(null); setWardrobeMode(null); setJobsMode(null); setMergeOpen(false); setSelectedPoopId(null); setHudPanel(null); setChatOpen(false); setActionBusy(false); setLocalEmote(null);
    waiters.current.splice(0).forEach((waiter) => waiter.resolve(null));
  }, [clearKeys]);
  const adventure = useAdventure({ name, enabled: connection === "online" && !superseded, onSessionLost: loseSession });
  const progression = useProgression({ name, enabled: connection === "online" && !superseded, onSessionLost: loseSession });
  useEffect(() => {
    progression.receiveWeapon(adventure.state?.weapon ?? null);
  }, [adventure.state?.weapon, progression.receiveWeapon]);
  const pranks = usePranks({ name, enabled: connection === "online" && !superseded, onSessionLost: loseSession });
  const jam = useJam({ name, enabled: connection === "online" && !superseded, onSessionLost: loseSession });
  const inJam = Boolean(jam.state?.inside) && !superseded;
  const jobs = useJobs({ name, enabled: connection === "online" && !superseded && !inJam, onSessionLost: loseSession, onReward: () => { progression.refresh(); pranks.refresh(); }, onActionError: (message, input) => { setNotice({ kind: "error", text: message }); if (input.action === "clean") pranks.refresh(); } });
  const mergeGame = useMergeGame({ name, enabled: mergeOpen && connection === "online" && !superseded && !inJam, onSessionLost: loseSession, onReward: progression.refresh });
  const wasInJam = useRef(false);
  const jamAudio = useJamAudio({ state: jam.state, active: inJam && connection === "online", clockOffsetMs: jam.clockOffsetMs });
  const playingInJam = Boolean(jam.state?.members.some(member => member.name === name && member.playing));
  useEffect(() => {
    panelOpen.current = inJam || Boolean(board || wardrobeMode || adventureMode || jobsMode || mergeOpen || hudPanel);
    clearKeys();
    if (wasInJam.current && !inJam && !board && !wardrobeMode && !adventureMode && !jobsMode && !mergeOpen) mapRef.current?.focus({ preventScroll: true });
    wasInJam.current = inJam;
  }, [inJam, board, wardrobeMode, adventureMode, jobsMode, mergeOpen, hudPanel, clearKeys]);
  useEffect(() => {
    if (!inJam) return;
    const timer = setInterval(() => { if (!document.hidden && (jamAudio.enabled || playingInJam)) touch(); }, 5000);
    return () => clearInterval(timer);
  }, [inJam, jamAudio.enabled, playingInJam, touch]);
  const automaticBoss = chooseRaidTarget({ pose, raids: adventure.state?.raids ?? [], range: adventure.state?.weapon?.range ?? 0, selectedBoss });
  const combatBoss = hudPanel === "raid" ? selectedBoss : automaticBoss ?? selectedBoss;
  useEffect(() => { if (!hudPanel && !inJam && automaticBoss && automaticBoss !== selectedBoss) setSelectedBoss(automaticBoss); }, [automaticBoss, selectedBoss, hudPanel, inJam]);
  const selectedRaid = adventure.state?.raids.find(raid => raid.bossId === combatBoss);
  const selectedAdventure = adventure.state && selectedRaid ? { ...adventure.state, raid: selectedRaid } : null;
  const selectedBossDefinition = getBoss(combatBoss)!;
  const realtime = useVillageRealtime({
    name, enabled: realtimeAllowed && connection !== "paused" && !superseded,
    onSessionLost: loseSession, onSuperseded: suspendForOtherWindow,
    onAdventure: adventure.refresh,
    onProgression: progression.refresh,
    onPranks: pranks.refresh,
    onLeashes: () => { urgentSync.current = true; scheduleSync.current(); },
    onJam: jam.refresh,
    onAdventureHit: adventure.receiveHit,
    onReady: (player, serverNow) => {
      if (sessionRevoked.current || supersededRef.current) return;
      controllerGeneration.current++; clearKeys(); adventure.resync(); progression.refresh(); pranks.resync(); jam.refresh(); jobs.refresh();
      const authoritative = { x: player.x, y: player.y, direction: player.direction };
      poseRef.current = authoritative; setPose(authoritative); moveSerial.current = 0; ackSerial.current = 0; queuedEmote.current = null;
      serverOffset.current = Date.parse(serverNow) - Date.now(); urgentSync.current = true;
      waiters.current.splice(0).forEach((waiter) => waiter.resolve(null)); scheduleSync.current();
    },
    onMotion: (player, serverNow) => {
      if (sessionRevoked.current || supersededRef.current || player.name === name) return;
      setLivePlayers((current) => acceptMotion(current, { player, serverAt: Date.parse(serverNow) }));
    },
    onChat: (message) => {
      if (sessionRevoked.current || supersededRef.current) return;
      setLiveMessages((current) => mergeMessages(current, [message], Date.now() + serverOffset.current));
    },
  });
  realtimeApi.current = realtime;

  useEffect(() => {
    if (board || !restoreMapFocus.current) return;
    restoreMapFocus.current = false;
    mapRef.current?.focus({ preventScroll: true });
  }, [board]);

  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let controller: AbortController | null = null;
    let inFlight = false;
    let lastSent = 0;
    let retryAt = 0;
    let failures = 0;
    let first = true;
    let disposed = false;

    const resolveWaiters = (state: VillageSnapshot | null, serial = Infinity) => {
      const ready = waiters.current.filter((waiter) => waiter.serial <= serial);
      waiters.current = waiters.current.filter((waiter) => waiter.serial > serial);
      ready.forEach((waiter) => waiter.resolve(state));
    };
    const interval = () => realtimeApi.current?.isLive() && !urgentSync.current && !waiters.current.length && Date.now() - lastMove.current > 1500 ? 5000 : SYNC_MS;
    const schedule = (minimum = 0) => {
      if (timer) clearTimeout(timer);
      if (disposed || !alive.current || sessionRevoked.current || supersededRef.current || document.hidden || idle.current) return;
      const delay = Math.max(minimum, lastSent + interval() - Date.now(), retryAt - Date.now(), 0);
      timer = setTimeout(() => void sync(), delay);
    };
    async function sync() {
      if (disposed || !alive.current || sessionRevoked.current || supersededRef.current || inFlight || document.hidden || idle.current) return;
      if (Date.now() - lastActivity.current >= IDLE_MS) { idle.current = true; online.current = false; clearKeys(); setConnection("paused"); resolveWaiters(null); return; }
      if (!navigator.onLine) { online.current = false; setConnection("offline"); clearKeys(); resolveWaiters(null); schedule(5000); return; }
      if (realtimeApi.current?.isConnecting()) { schedule(250); return; }
      if (Date.now() < retryAt || Date.now() < lastSent + interval()) { schedule(); return; }
      inFlight = true;
      const sentGeneration = controllerGeneration.current;
      const sentTransportGeneration = realtimeApi.current?.getGeneration();
      const sentEmote = queuedEmote.current;
      const checkpoint = await realtimeApi.current?.checkpoint({ ...poseRef.current, serial: moveSerial.current, ...(sentEmote ? { emote: sentEmote } : {}) });
      if (disposed || !alive.current || sessionRevoked.current || supersededRef.current || document.hidden || sentGeneration !== controllerGeneration.current || sentTransportGeneration !== realtimeApi.current?.getGeneration()) { inFlight = false; schedule(); return; }
      if (!checkpoint) { inFlight = false; schedule(500); return; }
      const { input: sent, serial: sentSerial } = checkpoint;
      lastSent = Date.now(); urgentSync.current = false;
      controller = new AbortController();
      const thisController = controller;
      const timeout = setTimeout(() => thisController.abort(), 10_000);
      try {
        const next = await post<VillageSnapshot>("/api/village/sync", sent, thisController.signal);
        if (disposed || !alive.current || sessionRevoked.current || supersededRef.current || document.hidden) return;
        if (sentGeneration !== controllerGeneration.current || sentTransportGeneration !== realtimeApi.current?.getGeneration() || sent.controllerEpoch !== realtimeApi.current?.getController()?.controllerEpoch) { urgentSync.current = true; return; }
        if (next.viewer.name !== name) { resolveWaiters(null); loseSession(); return; }
        const accepted = next.viewer.x === sent.x && next.viewer.y === sent.y;
        if (first || !accepted || moveSerial.current === sentSerial) {
          const authoritative = { x: next.viewer.x, y: next.viewer.y, direction: next.viewer.direction };
          poseRef.current = authoritative; setPose(authoritative);
          if (!accepted) clearKeys();
        }
        ackSerial.current = first || !accepted ? moveSerial.current : sentSerial;
        first = false;
        if (queuedEmote.current === sentEmote) queuedEmote.current = null;
        serverOffset.current = Date.parse(next.serverNow) - Date.now();
        setSnapshot(current => current && Date.parse(current.serverNow) > Date.parse(next.serverNow) ? current : next); setNow(Date.now()); setRealtimeAllowed(true); online.current = true; setConnection("online"); failures = 0; retryAt = 0;
        resolveWaiters(next, sentSerial);
      } catch (error) {
        if (disposed || !alive.current || sessionRevoked.current || supersededRef.current || document.hidden) return;
        if (isAuthError(error)) { resolveWaiters(null); loseSession(); return; }
        if (sentGeneration !== controllerGeneration.current || sentTransportGeneration !== realtimeApi.current?.getGeneration() || sent.controllerEpoch !== realtimeApi.current?.getController()?.controllerEpoch) { urgentSync.current = true; return; }
        if (error instanceof VillageError && error.code === "STALE_CONTROLLER") {
          const current = realtimeApi.current?.getController();
          if (realtimeApi.current?.isConnecting() || current && current.controllerEpoch === sent.controllerEpoch && current.controllerSeq > (sent.controllerSeq ?? -1)) { urgentSync.current = true; return; }
          resolveWaiters(null); realtimeApi.current?.supersede(); return;
        }
        online.current = false; setConnection("offline"); clearKeys();
        failures++; retryAt = Date.now() + Math.max(retryDelay(error), Math.min(30_000, 2000 * 2 ** Math.min(failures - 1, 4)));
        resolveWaiters(null);
      } finally {
        clearTimeout(timeout); inFlight = false;
        if (controller === thisController) controller = null;
        schedule();
      }
    }
    const wake = () => { if (!disposed && alive.current && !idle.current && !supersededRef.current) schedule(); };
    const visibility = () => { clearKeys(); setFocused(false); if (document.hidden) { if (timer) clearTimeout(timer); controller?.abort(); resolveWaiters(null); } else if (Date.now() - lastActivity.current >= IDLE_MS) { idle.current = true; online.current = false; setConnection("paused"); } else wake(); };
    const wentOffline = () => { online.current = false; clearKeys(); setConnection("offline"); controller?.abort(); resolveWaiters(null); schedule(5000); };
    scheduleSync.current = wake;
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("online", wake);
    window.addEventListener("offline", wentOffline);
    window.addEventListener("blur", clearKeys);
    schedule();
    return () => { disposed = true; alive.current = false; online.current = false; clearKeys(); if (timer) clearTimeout(timer); controller?.abort(); resolveWaiters(null); document.removeEventListener("visibilitychange", visibility); window.removeEventListener("online", wake); window.removeEventListener("offline", wentOffline); window.removeEventListener("blur", clearKeys); scheduleSync.current = () => {}; };
  }, [name, clearKeys, loseSession]);

  const move = useCallback((direction: Direction) => {
    if (!online.current || idle.current || supersededRef.current || panelOpen.current || actionActive.current || document.hidden || Date.now() - lastMove.current < 1000 / MOVEMENT_TILES_PER_SECOND) return;
    touch(); lastMove.current = Date.now(); setSelectedFriend(null); setTalkingTo(null); setRaidFeedback(null);
    const current = poseRef.current;
    const { dx, dy } = DIRECTIONS[direction];
    const canMove = moveSerial.current - ackSerial.current < MAX_SYNC_DISTANCE && canStand(current.x + dx, current.y + dy);
    const next = { x: current.x + (canMove ? dx : 0), y: current.y + (canMove ? dy : 0), direction };
    if (canMove) moveSerial.current++;
    poseRef.current = next; setPose(next); realtimeApi.current?.sendMove({ ...next, serial: moveSerial.current }); scheduleSync.current();
    return canMove;
  }, [touch]);

  useEffect(() => {
    const timer = setInterval(() => {
      const values = [...held.current.values()];
      if (values.length) { move(values[values.length - 1]); return; }
      const next = walkRoute.current[0];
      if (!next) return;
      const current = poseRef.current;
      const dx = next.x - current.x, dy = next.y - current.y;
      if (Math.abs(dx) + Math.abs(dy) !== 1 || !canStand(next.x, next.y)) { cancelWalk(); return; }
      const direction = dx > 0 ? "right" : dx < 0 ? "left" : dy > 0 ? "down" : "up";
      if (move(direction)) {
        walkRoute.current.shift();
        if (!walkRoute.current.length) cancelWalk();
      }
    }, 40);
    const clock = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 200);
    return () => { clearInterval(timer); clearInterval(clock); };
  }, [move, cancelWalk]);

  function beginMapPress(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) { mapPress.current = null; setCameraDragging(false); return; }
    if (panelOpen.current || actionActive.current || supersededRef.current) return;
    const interactive = event.target instanceof Element && Boolean(event.target.closest("button, input, textarea, a, [role=button]"));
    clearKeys(); touch();
    if (!interactive) mapRef.current?.focus({ preventScroll: true });
    mapPress.current = { id: event.pointerId, x: event.clientX, y: event.clientY, frame: camera.camera, dragged: false, interactive };
  }
  function moveMapPress(event: ReactPointerEvent<HTMLDivElement>) {
    const press = mapPress.current;
    if (!press || press.id !== event.pointerId || panelOpen.current) return;
    const dx = event.clientX - press.x, dy = event.clientY - press.y;
    if (!press.dragged && Math.hypot(dx, dy) < VILLAGE_PAN_THRESHOLD) return;
    press.dragged = true; setCameraDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault(); camera.panFrom(press.frame, dx, dy); touch();
  }
  function endMapPress(event: ReactPointerEvent<HTMLDivElement>) {
    const press = mapPress.current;
    if (!press || press.id !== event.pointerId) return;
    mapPress.current = null; setCameraDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (press.dragged) { suppressMapClickUntil.current = Date.now() + 400; return; }
    if (press.interactive || !worldRef.current || !online.current || panelOpen.current || actionActive.current || idle.current || supersededRef.current || document.hidden) return;
    const target = villageTileAtPoint(event.clientX, event.clientY, worldRef.current.getBoundingClientRect());
    if (!target) return;
    const path = villageWalkPath(poseRef.current, target);
    walkRoute.current = path; setWalkTarget(path.at(-1) ?? null);
    camera.recenter(); setSelectedFriend(null); setTalkingTo(null); setRaidFeedback(null); touch();
  }

  async function syncForAction() {
    if (!online.current || idle.current || supersededRef.current || document.hidden) return null;
    return new Promise<VillageSnapshot | null>((resolve) => { waiters.current.push({ serial: moveSerial.current, resolve }); scheduleSync.current(); });
  }
  function openAdventure(mode: "key" | "cellar") {
    if (!online.current || idle.current || actionActive.current) return;
    touch(); clearKeys(); setTalkingTo(null); setBoard(null); setHudPanel(null); setEmotesOpen(false); adventure.clearOutcome();
    panelOpen.current = true; setAdventureMode(mode); adventure.refresh();
  }
  function closeAdventure() {
    if (actionActive.current || adventure.busy) return;
    setAdventureMode(null); panelOpen.current = false; touch(); mapRef.current?.focus({ preventScroll: true });
  }
  async function adventureAction(action: AdventureAction, expectedWeaponRevision?: number, bossId?: BossId) {
    if (!alive.current || !online.current || idle.current || supersededRef.current || sessionRevoked.current || document.hidden || actionActive.current || adventure.busy) return;
    const generation = controllerGeneration.current;
    touch(); clearKeys(); actionActive.current = true; setActionBusy(true);
    try {
      const savedRecently = snapshot && moveSerial.current === ackSerial.current && Date.now() + serverOffset.current - Date.parse(snapshot.serverNow) < 8000;
      const synced = savedRecently ? snapshot : await syncForAction();
      if (!synced || !alive.current || !online.current || idle.current || document.hidden || sessionRevoked.current || supersededRef.current || generation !== controllerGeneration.current) return;
      return await adventure.act(action, expectedWeaponRevision, bossId);
    } finally { actionActive.current = false; if (alive.current) setActionBusy(false); }
  }
  function focusRaid() {
    if (panelOpen.current || actionActive.current) return;
    touch(); clearKeys(); setTalkingTo(null); setNotice(null);
    mapRef.current?.focus({ preventScroll: true });
  }
  async function fieldRaidAction(action: "attack" | "open-raid", bossId: BossId = combatBoss) {
    if (!alive.current || !online.current || idle.current || supersededRef.current || sessionRevoked.current || document.hidden || panelOpen.current || actionActive.current || adventure.busy) return;
    const state = adventure.state;
    const raid = state?.raids.find(raid => raid.bossId === bossId);
    const boss = getBoss(bossId);
    if (!state || !raid || !boss) return;
    setSelectedBoss(bossId);
    touch(); setTalkingTo(null); setNotice(null); setRaidFeedback(null); jobs.clearOutcome(); pranks.clearOutcome();
    mapRef.current?.focus({ preventScroll: true });
    if (action === "attack" && raid.status !== "active") return;
    if (action === "open-raid" && raid.status !== "sleeping") return;
    if (!state.weapon) { setRaidFeedback("우체국 지하실에서 무기를 먼저 받아 주세요."); return; }
    const range = action === "attack" ? state.weapon.range : RAID_DISTANCE;
    if (tileDistance(poseRef.current, boss) > range) { setRaidFeedback(`${boss.name} ${range}칸 안으로 다가와 주세요.`); return; }
    const readyAt = raid.attackReadyAt ? Date.parse(raid.attackReadyAt) : 0;
    if (action === "attack" && Date.now() + adventure.serverOffset < readyAt) return;
    const result = await adventureAction(action, undefined, bossId);
    if (!alive.current || sessionRevoked.current || supersededRef.current) return;
    if (result && !result.ok) setRaidFeedback(result.message);
  }
  function openWardrobe(mode: "wardrobe" | "shop" | "shop-key") {
    if (!online.current || idle.current || panelOpen.current || actionActive.current) return;
    touch(); clearKeys(); setTalkingTo(null); progression.clearOutcome();
    panelOpen.current = true; setWardrobeMode(mode); progression.refresh();
  }
  function closeWardrobe() {
    if (actionActive.current || progression.busy) return;
    setWardrobeMode(null); panelOpen.current = false; touch(); mapRef.current?.focus({ preventScroll: true });
  }
  async function progressionAction(input: ProgressionActionInput) {
    if (!online.current || idle.current || actionActive.current || progression.busy || supersededRef.current || document.hidden) return;
    const generation = controllerGeneration.current;
    touch(); clearKeys(); actionActive.current = true; setActionBusy(true);
    try {
      const synced = await syncForAction();
      if (!synced || !alive.current || !online.current || idle.current || document.hidden || sessionRevoked.current || supersededRef.current || generation !== controllerGeneration.current) return;
      await progression.act(input);
    } finally { actionActive.current = false; if (alive.current) setActionBusy(false); }
  }
  async function prankAction(input: PranksActionInput) {
    if (!alive.current || !online.current || idle.current || actionActive.current || pranks.busy || panelOpen.current || supersededRef.current || sessionRevoked.current || document.hidden) return;
    const generation = controllerGeneration.current;
    touch(); clearKeys(); setTalkingTo(null); setNotice(null); actionActive.current = true; setActionBusy(true);
    mapRef.current?.focus({ preventScroll: true });
    try {
      const synced = await syncForAction();
      if (!synced || !alive.current || !online.current || idle.current || document.hidden || sessionRevoked.current || supersededRef.current || generation !== controllerGeneration.current) return;
      await pranks.act(input);
    } finally { actionActive.current = false; if (alive.current) setActionBusy(false); }
  }
  async function leashAction(action: "attach" | "release", target?: ParticipantName) {
    if (!alive.current || !online.current || idle.current || actionActive.current || panelOpen.current || supersededRef.current || sessionRevoked.current || document.hidden) return;
    const generation = controllerGeneration.current;
    touch(); clearKeys(); setTalkingTo(null); setNotice(null); actionActive.current = true; setActionBusy(true);
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const synced = await syncForAction();
      if (!synced || !alive.current || !online.current || idle.current || document.hidden || sessionRevoked.current || supersededRef.current || generation !== controllerGeneration.current) return;
      timeout = setTimeout(() => controller.abort(), 12_000);
      const result = await readResponse<VillageSnapshot>(await fetch("/api/village/leash", {
        method: "POST", credentials: "same-origin", cache: "no-store", signal: controller.signal,
        headers: { "Content-Type": "application/json", "X-Village-Viewer": encodeURIComponent(name) },
        body: JSON.stringify({ action, ...(action === "attach" ? { target } : {}), ...(synced.viewer.controllerEpoch ? { controllerEpoch: synced.viewer.controllerEpoch } : {}) }),
      }));
      if (!alive.current || sessionRevoked.current || supersededRef.current || generation !== controllerGeneration.current) return;
      if (result.viewer.name !== name) { loseSession(); return; }
      setSnapshot(current => current && Date.parse(current.serverNow) > Date.parse(result.serverNow) ? current : result);
      setSelectedFriend(null); setNotice({ kind: "success", text: action === "attach" ? `${target}에게 목줄을 연결했어요. 함께 걸어 볼까요?` : "목줄을 풀었어요. 친구는 여기서 쉬어요." });
      urgentSync.current = true; scheduleSync.current();
      mapRef.current?.focus({ preventScroll: true });
    } catch (error) {
      if (!alive.current || sessionRevoked.current || supersededRef.current || generation !== controllerGeneration.current) return;
      if (isAuthError(error)) loseSession();
      else { setNotice({ kind: "error", text: failureText(error) }); urgentSync.current = true; scheduleSync.current(); }
    } finally { if (timeout) clearTimeout(timeout); actionActive.current = false; if (alive.current) setActionBusy(false); }
  }
  function selectOfflineFriend(friend: ParticipantName) {
    if (!online.current || idle.current || panelOpen.current || actionActive.current) return;
    touch(); clearKeys(); setTalkingTo(null); setEmotesOpen(false); setSelectedFriend(friend); mapRef.current?.focus({ preventScroll: true });
  }
  function openMerge() {
    if (!online.current || idle.current || panelOpen.current || actionActive.current) return;
    touch(); clearKeys(); setTalkingTo(null); setSelectedFriend(null); setNotice(null); setChatOpen(false); setEmotesOpen(false);
    panelOpen.current = true; setMergeOpen(true);
  }
  function closeMerge() {
    touch(); setMergeOpen(false); panelOpen.current = false;
    requestAnimationFrame(() => mapRef.current?.focus({ preventScroll: true }));
  }
  function openJobs(mode: "farm" | "care") {
    if (!online.current || idle.current || panelOpen.current || actionActive.current) return;
    touch(); clearKeys();
    const anchor = mode === "farm" ? FARM_ANCHOR : { x: 4.5, y: 12.5 };
    if (tileDistance(poseRef.current, anchor) > JOB_DISTANCE) {
      setNotice({ kind: "success", text: mode === "farm" ? "7시 방향의 텃밭과 목공소 가까이로 걸어와 주세요. 작은 알바가 기다려요." : "마을 왼쪽 아래 몽실 곁으로 와 주세요. 함께 놀고 돌봐 주면 활동별로 3~16코인을 받아요." });
      mapRef.current?.focus({ preventScroll: true }); return;
    }
    setTalkingTo(null); setNotice(null); jobs.clearOutcome(); jobs.refresh();
    panelOpen.current = true; setJobsMode(mode);
  }
  function closeJobs() {
    // Pending work stays in useJobs; closing must also work when connection is lost.
    setJobsMode(null); panelOpen.current = false; touch(); mapRef.current?.focus({ preventScroll: true });
  }
  async function jobsAction(input: JobsActionInput) {
    if (!alive.current || !online.current || idle.current || actionActive.current || jobs.busy || supersededRef.current || sessionRevoked.current || document.hidden) return;
    if (input.action === "clean") {
      if (panelOpen.current) return;
      const poop = pranks.state?.poops.find(item => item.id === input.poopId);
      if (!poop) { setNotice({ kind: "success", text: "이미 치워진 흔적이에요." }); pranks.refresh(); return; }
      setSelectedPoopId(poop.id);
      if (tileDistance(poseRef.current, poop) > CLEAN_DISTANCE) {
        setNotice({ kind: "success", text: "치우려는 똥의 두 칸 이내로 걸어와 주세요." }); return;
      }
    }
    const generation = controllerGeneration.current;
    touch(); clearKeys(); setTalkingTo(null); setNotice(null); actionActive.current = true; setActionBusy(true);
    try {
      setRaidFeedback(null);
      // Flush movement only when beginning a task. Mini-game steps use the normal heartbeat.
      if (input.action === "start" || input.action === "clean") {
        const synced = await syncForAction();
        if (!synced) { setNotice({ kind: "error", text: "위치를 확인하지 못했어요. 연결된 뒤 다시 눌러 주세요." }); return; }
      }
      if (!alive.current || !online.current || idle.current || document.hidden || sessionRevoked.current || supersededRef.current || generation !== controllerGeneration.current) return;
      const result = await jobs.act(input);
      if (result?.outcome?.cleanedPoopId) {
        pranks.removePoop(result.outcome.cleanedPoopId);
        setSelectedPoopId(current => current === result.outcome!.cleanedPoopId ? null : current);
        setNotice({ kind: "success", text: result.outcome.text });
        pranks.refresh();
      }
    } finally { actionActive.current = false; if (alive.current) setActionBusy(false); }
  }
  async function enterJam() {
    if (!online.current || idle.current || panelOpen.current || actionActive.current || jam.busy) return;
    touch(); clearKeys(); setTalkingTo(null);
    if (tileDistance(poseRef.current, JAM_ANCHOR) > JAM_DISTANCE) { setNotice({ kind: "success", text: "마을 중앙의 작은 합주실 문 가까이로 걸어와 주세요. 악기 하나를 가지고 Enter를 누르면 입장해요." }); return; }
    if (!progression.state) { progression.refresh(); setNotice({ kind: "success", text: "가지고 있는 악기를 확인하고 있어요. 잠시 뒤 다시 눌러 주세요." }); return; }
    if (!progression.state.instruments.length) { setNotice({ kind: "success", text: "합주실에는 내 악기가 하나 필요해요. 5시 방향 악기점에서 먼저 악기를 구해 주세요." }); return; }
    const generation = controllerGeneration.current;
    actionActive.current = true; setActionBusy(true); setNotice(null);
    try {
      const synced = await syncForAction();
      if (!synced || !alive.current || !online.current || document.hidden || sessionRevoked.current || supersededRef.current || generation !== controllerGeneration.current) return;
      await jam.act({ action: "enter", instrumentId: progression.state.equippedInstrumentId ?? progression.state.instruments[0].id });
    } finally { actionActive.current = false; if (alive.current) setActionBusy(false); }
  }
  async function jamAction(input: JamActionInput) { touch(); await jam.act(input); }
  async function exitJam() { jamAudio.disable(); touch(); await jam.act({ action: "leave" }); }
  function emote(kind: Emote) {
    if (!online.current || idle.current || panelOpen.current) return;
    touch(); queuedEmote.current = kind; setLocalEmote({ kind, until: Date.now() + EMOTE_TTL_MS }); realtimeApi.current?.sendMove({ ...poseRef.current, emote: kind, serial: moveSerial.current }); urgentSync.current = true; scheduleSync.current();
  }
  async function openBoard(kind: BoardKind, preferWriting = false) {
    if (actionActive.current) return;
    touch(); clearKeys(); setTalkingTo(null); setHudPanel(null); setEmotesOpen(false);
    let near = tileDistance(poseRef.current, BOARDS[kind]) <= 2;
    if (near && online.current) {
      actionActive.current = true; setActionBusy(true);
      const synced = await syncForAction();
      actionActive.current = false; if (!alive.current) return; setActionBusy(false);
      if (!synced) { setNotice({ kind: "error", text: "연결을 확인한 뒤 게시판을 다시 열어 주세요." }); return; }
      near = tileDistance(synced.viewer, BOARDS[kind]) <= 2;
    }
    if (!alive.current) return;
    panelOpen.current = true; setBoard({ kind, writing: preferWriting && near });
  }
  async function collect(starId: string) {
    if (actionActive.current || !online.current || idle.current) return;
    const star = STARS.find((entry) => entry.id === starId);
    if (!star || snapshot?.stars.collected.includes(starId)) return;
    touch(); clearKeys(); setTalkingTo(null);
    if (tileDistance(poseRef.current, star) > 1.5) { setNotice({ kind: "error", text: "반짝이는 별 가까이로 걸어가 주세요." }); return; }
    actionActive.current = true; setActionBusy(true); setNotice(null);
    try {
      const synced = await syncForAction();
      if (!synced) throw new Error("offline");
      if (tileDistance(synced.viewer, star) > 1.5) { setNotice({ kind: "error", text: "별에 조금 더 가까이 가 볼까요?" }); return; }
      await post("/api/village/collect", { starId });
      if (!alive.current) return;
      const refreshed = await syncForAction();
      if (alive.current) setNotice({ kind: "success", text: refreshed ? "겨울 별 하나를 주머니에 담았어요!" : "별을 주웠어요. 연결되면 별 주머니에 반영돼요." });
    } catch (error) { if (isAuthError(error)) loseSession(); else if (alive.current) setNotice({ kind: "error", text: failureText(error) }); }
    finally { actionActive.current = false; if (alive.current) setActionBusy(false); }
  }
  function interact() {
    if (!online.current || idle.current || panelOpen.current) return;
    if (selectedOfflineFriend) { if (ownLeash?.target === selectedOfflineFriend.name) void leashAction("release"); else if (canAttachLeash) void leashAction("attach", selectedOfflineFriend.name); return; }
    const cleanable = chooseCleanTarget({ pose: poseRef.current, poops: pranks.state?.poops ?? [], now: Date.now() + pranks.serverOffset, selectedId: selectedPoopId });
    if (cleanable) { void jobsAction({ action: "clean", poopId: cleanable.id }); return; }
    if (tileDistance(poseRef.current, MERGE_ANCHOR) <= 1.8) { openMerge(); return; }
    if (tileDistance(poseRef.current, FARM_ANCHOR) <= JOB_DISTANCE) { openJobs("farm"); return; }
    if (tileDistance(poseRef.current, JAM_ANCHOR) <= JAM_DISTANCE) { void enterJam(); return; }
    if (progression.state && !progression.state.shop.key.claimedBy && tileDistance(poseRef.current, SHOP_KEY_ANCHOR) <= SHOP_KEY_DISTANCE) { openWardrobe("shop-key"); return; }
    if (tileDistance(poseRef.current, SHOP_ANCHOR) <= 2) { openWardrobe("shop"); return; }
    const nearbyBoard = (Object.keys(BOARDS) as BoardKind[]).find((kind) => tileDistance(poseRef.current, BOARDS[kind]) <= 2);
    const nearbyStar = STARS.find((star) => !snapshot?.stars.collected.includes(star.id) && tileDistance(poseRef.current, star) <= 1.5);
    const nearbyNpc = nearestNpc(poseRef.current, villageNpcsAt(reducedMotion ? 0 : Date.now() + serverOffset.current).map(npc => { const boss = getBoss(npc.id); return boss && adventure.state?.raids.some(raid => raid.bossId === boss.id && raid.status === "active") ? { ...npc, x: boss.x, y: boss.y, moving: false } : npc; }));
    if (adventure.state && !adventure.state.key.claimedBy && tileDistance(poseRef.current, ADVENTURE_KEY) <= KEY_DISTANCE) openAdventure("key");
    else if (nearbyBoard) void openBoard(nearbyBoard, true);
    else if (nearbyStar) void collect(nearbyStar.id);
    else if (nearbyNpc) talkToNpc(nearbyNpc.id);
    else openChat();
  }
  function talkToNpc(id: NpcId) {
    if (!online.current || idle.current || panelOpen.current || actionActive.current) return;
    const boss = getBoss(id);
    if (boss) setSelectedBoss(boss.id);
    if (boss && adventure.state?.raids.some(raid => raid.bossId === boss.id && raid.status === "active")) { focusRaid(); return; }
    const npc = villageNpcsAt(reducedMotion ? 0 : Date.now() + serverOffset.current).find((resident) => resident.id === id);
    if (!npc) return;
    touch(); clearKeys();
    if (tileDistance(poseRef.current, npc) > NPC_RADIUS) { setNotice({ kind: "success", text: `${npc.name}에게 조금 더 가까이 다가가 주세요. 곁에 서면 이야기를 나눌 수 있어요.` }); mapRef.current?.focus({ preventScroll: true }); return; }
    setNotice(null); setChatOpen(false); setEmotesOpen(false); setTalkingTo(id);
  }
  async function sendChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (composing.current || chatActive.current || !online.current || idle.current || !chat.trim() || Date.now() < chatUntil) return;
    chatInput.current?.focus({ preventScroll: true });
    chatPinned.current = true;
    chatActive.current = true; setChatBusy(true); touch(); setNotice(null);
    try { const result = await post<{ message: RoomMessage }>("/api/village/chat", { text: chat.trim() }); if (!alive.current || sessionRevoked.current || supersededRef.current) return; if (result.message.name !== name) { loseSession(); return; } setLiveMessages((current) => mergeMessages(current, [result.message], Date.now() + serverOffset.current)); setChat(""); setChatUntil(Date.now() + 2000); scheduleSync.current(); }
    catch (error) { if (isAuthError(error)) loseSession(); else if (alive.current) { setChatUntil(Date.now() + Math.max(2000, retryDelay(error))); setNotice({ kind: "error", text: failureText(error) }); } }
    finally { chatActive.current = false; if (alive.current) setChatBusy(false); }
  }
  function resume() { idle.current = false; touch(); setConnection("connecting"); scheduleSync.current(); mapRef.current?.focus({ preventScroll: true }); }
  function reclaimWindow() {
    supersededRef.current = false; controllerGeneration.current++; idle.current = false; touch(); clearKeys(); urgentSync.current = true;
    setSuperseded(false); setRealtimeAllowed(true); setConnection("connecting"); realtime.reclaim(); scheduleSync.current(); mapRef.current?.focus({ preventScroll: true });
  }

  const active = connection === "online" && !superseded;
  const realtimeLabel = realtime.status === "live" ? "실시간 연결" : realtime.status === "fallback" ? "연결 복구 중" : realtime.status === "connecting" ? "연결 중" : null;
  const nearBoard = (Object.keys(BOARDS) as BoardKind[]).find((kind) => tileDistance(pose, BOARDS[kind]) <= 2);
  const nearStar = STARS.find((star) => !snapshot?.stars.collected.includes(star.id) && tileDistance(pose, star) <= 1.5);
  const collected = snapshot?.stars.collected ?? [];
  const serverNow = now + serverOffset.current;
  const attackRange = selectedRaid?.status === "active" ? adventure.state?.weapon?.range ?? RAID_DISTANCE : RAID_DISTANCE;
  const residents = villageNpcsAt(reducedMotion ? 0 : serverNow).map(npc => { const boss = getBoss(npc.id); return boss && (adventure.state?.raids.some(raid => raid.bossId === boss.id && raid.status === "active") || adventure.celebratingBossId === boss.id) ? { ...npc, x: boss.x, y: boss.y, moving: false } : npc; });
  const nearShopKey = Boolean(progression.state && !progression.state.shop.key.claimedBy && tileDistance(pose, SHOP_KEY_ANCHOR) <= SHOP_KEY_DISTANCE);
  const nearShop = tileDistance(pose, SHOP_ANCHOR) <= 2;
  const nearJam = tileDistance(pose, JAM_ANCHOR) <= JAM_DISTANCE;
  const nearMerge = tileDistance(pose, MERGE_ANCHOR) <= 1.8;
  const nearFarm = tileDistance(pose, FARM_ANCHOR) <= JOB_DISTANCE;
  const nearbyPoop = chooseCleanTarget({ pose, poops: pranks.state?.poops ?? [], now: now + pranks.serverOffset, selectedId: selectedPoopId });
  const cleanupLabel = nearbyPoop ? nearbyPoop.name === name ? "내 똥 치우기 · 보상 없음" : `${nearbyPoop.name}의 똥 치우기 · ${CLEAN_REWARD}코인` : "똥의 두 칸 안으로 다가가면 청소할 수 있어요";
  const jamNames = new Set(jam.state?.members.map(member => member.name) ?? []);
  const appearances = new Map(progression.state?.appearances.map(entry => [entry.name, entry]));
  const nearNpc = nearestNpc(pose, residents);
  const mergedPlayers = mergePlayers(snapshot?.players ?? [], snapshot ? Date.parse(snapshot.serverNow) : 0, livePlayers, serverNow, name, (snapshot?.leashes ?? []).map(leash => leash.target))
    .map(player => player.name === name ? { ...player, ...pose, online: active } : player);
  const leashes = (snapshot?.leashes ?? []).filter(leash => mergedPlayers.some(player => player.name === leash.owner && player.online) && mergedPlayers.some(player => player.name === leash.target && !player.online) && !jamNames.has(leash.owner) && !jamNames.has(leash.target));
  const players = mergedPlayers;
  const ownLeash = leashes.find(leash => leash.owner === name);
  const selectedOfflineFriend = selectedFriend ? players.find(player => player.name === selectedFriend && !jamNames.has(player.name)) : undefined;
  const friendLeash = leashes.find(leash => leash.target === selectedFriend);
  const canAttachLeash = Boolean(selectedOfflineFriend && !selectedOfflineFriend.online && !friendLeash && !ownLeash && tileDistance(pose, selectedOfflineFriend) <= LEASH_ATTACH_DISTANCE);
  const nearbyFriends = players.filter(player => player.name !== name && player.online && !jamNames.has(player.name) && tileDistance(pose, player) <= BONK_DISTANCE)
    .sort((a, b) => tileDistance(pose, a) - tileDistance(pose, b) || NAMES.indexOf(a.name) - NAMES.indexOf(b.name));
  const selectedBonkTarget = nearbyFriends.find(player => player.name === bonkTarget)?.name ?? nearbyFriends[0]?.name ?? null;
  const activeBonks = new Map(pranks.bonks.map(bonk => [bonk.target, bonk.id]));
  const onlineCount = players.filter(player => player.online).length;
  const messages = mergeMessages(snapshot?.messages ?? [], liveMessages, serverNow);
  const latestMessages = new Map(messages.filter((message) => serverNow - Date.parse(message.createdAt) < 8000).map((message) => [message.name, message]));
  useLayoutEffect(() => {
    const log = chatLog.current;
    if (!chatOpen || inJam || !log) { chatWasOpen.current = false; return; }
    // Open at the latest message. Once someone scrolls back, keep their place;
    // returning to the bottom or sending a message resumes following the chat.
    if (!chatWasOpen.current) chatPinned.current = true;
    chatWasOpen.current = true;
    const scrollToLatest = () => { if (chatPinned.current) log.scrollTop = log.scrollHeight; };
    scrollToLatest();
    const frame = requestAnimationFrame(scrollToLatest);
    const resize = new ResizeObserver(scrollToLatest);
    resize.observe(log);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); };
  }, [chatOpen, inJam, messages.length, messages.at(-1)?.id]);
  const nearKey = adventure.state && !adventure.state.key.claimedBy && tileDistance(pose, ADVENTURE_KEY) <= KEY_DISTANCE;
  const interactionLabel = selectedOfflineFriend ? ownLeash?.target === selectedOfflineFriend.name ? `${selectedOfflineFriend.name} 목줄 풀기` : `${selectedOfflineFriend.name} 목줄 채우기 · 두 칸 안에서 Enter` : nearbyPoop ? cleanupLabel : automaticBoss ? `${getBoss(automaticBoss)!.name} 자동 선택 · Space로 공격` : nearMerge ? "몽실의 선물 공방 · 머지게임" : nearFarm ? "텃밭과 목공소 알바" : nearJam ? "합주실 들어가기" : nearShopKey ? "악기점 열쇠 줍기" : nearShop ? "악기점 들어가기" : nearKey ? "숨겨진 열쇠 살펴보기" : nearBoard ? `${BOARDS[nearBoard].label}에 글 남기기` : nearStar ? "가까운 별 줍기" : nearNpc && adventure.state?.raids.some(raid => raid.bossId === nearNpc.id && raid.status === "active") ? "사거리 안으로 다가가면 Space로 공격" : nearNpc ? `${nearNpc.name}에게 말 걸기` : "친구들에게 말 걸기";

  const controlsBlocked = !active || actionBusy || Boolean(board || adventureMode || wardrobeMode || jobsMode || mergeOpen || hudPanel);
  const prankNow = Math.max(now + pranks.serverOffset, pranks.state ? Date.parse(pranks.state.serverNow) : 0);
  const secondsUntil = (value?: string | null, clock = prankNow) => value ? Math.max(0, Math.ceil((Date.parse(value) - clock) / 1000)) : 0;
  const bonkWait = secondsUntil(pranks.state?.bonkReadyAt);
  const ownPoops = pranks.state?.poops.filter(poop => poop.name === name && Date.parse(poop.expiresAt) > prankNow).length ?? 0;
  const canPoop = !controlsBlocked && Boolean(pranks.state) && !pranks.busy;
  const canBonk = !controlsBlocked && Boolean(pranks.state) && !pranks.busy && !bonkWait && Boolean(selectedBonkTarget);
  const attackWait = secondsUntil(selectedRaid?.attackReadyAt, now + adventure.serverOffset);
  const canAttack = !controlsBlocked && !adventure.busy && selectedRaid?.status === "active" && selectedRaid.hp > 0 && Boolean(adventure.state?.weapon) && !attackWait && tileDistance(pose, selectedBossDefinition) <= attackRange;
  const canClean = !controlsBlocked && !jobs.busy && Boolean(nearbyPoop);
  const closeHud = (restoreFocus = true) => { setHudPanel(null); setEmotesOpen(false); panelOpen.current = false; touch(); if (restoreFocus) requestAnimationFrame(() => mapRef.current?.focus({ preventScroll: true })); };
  function fromHud(action: () => void) { closeHud(false); action(); }
  function openChat() { touch(); clearKeys(); setTalkingTo(null); setChatOpen(true); requestAnimationFrame(() => chatInput.current?.focus({ preventScroll: true })); }
  function useSlot(slot: number) {
    if (controlsBlocked) return;
    clearKeys();
    if (slot === 1) { if (attackWait || adventure.busy) return; if (canAttack) void fieldRaidAction("attack"); else setRaidFeedback(selectedRaid?.status === "active" ? !adventure.state?.weapon ? "우체국 지하실에서 무기를 받아 주세요." : `${selectedBossDefinition.name}에게 더 가까이 다가가 주세요.` : "NPC와 대화해 레이드를 열면 공격할 수 있어요."); }
    else if (slot === 2) interact();
    else if (slot === 3 && canBonk && selectedBonkTarget) void prankAction({ action: "bonk", target: selectedBonkTarget });
    else if (slot === 4 && canPoop) void prankAction({ action: "poop" });
    else if (slot === 5 && canClean && nearbyPoop) void jobsAction({ action: "clean", poopId: nearbyPoop.id });
    else if (slot === 6) { clearKeys(); setEmotesOpen(value => !value); touch(); }
  }
  // A single listener keeps controls working after clicking HUD buttons. Text
  // fields, native dialogs, IME composition and browser shortcuts own their keys.
  const keyboardHandler = useRef<(event: globalThis.KeyboardEvent) => void>(() => {});
  keyboardHandler.current = event => {
    if (inJam || document.hidden || composing.current || document.querySelector("dialog[open]")) return;
    const intent = resolveVillageKey(event);
    if (!intent) return;
    if (intent.type === "escape") {
      if (chatOpen || hudPanel || talkingTo || selectedFriend || emotesOpen || walkTarget) { event.preventDefault(); clearKeys(); setChatOpen(false); setTalkingTo(null); setSelectedFriend(null); closeHud(); }
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], [role="combobox"], [role="log"]') || composing.current || controlsBlocked) return;
    if ((intent.type === "attack" || intent.type === "interact") && target?.closest('button, a[href], summary, [role="button"]')) return;
    event.preventDefault(); touch();
    if (intent.type === "move") { camera.recenter(); cancelWalk(); mapRef.current?.focus({ preventScroll: true }); held.current.set(intent.keyId, intent.direction); if (!event.repeat) move(intent.direction); }
    else if (intent.type === "attack") { clearKeys(); if (selectedRaid?.status === "active") { if (canAttack) void fieldRaidAction("attack"); } else emote(event.shiftKey ? "heart" : "wave"); }
    else if (intent.type === "interact") { clearKeys(); interact(); }
    else if (intent.type === "slot") useSlot(intent.slot);
  };
  useEffect(() => {
    const down = (event: globalThis.KeyboardEvent) => keyboardHandler.current(event);
    const up = (event: globalThis.KeyboardEvent) => held.current.delete(villageKeyId(event));
    const focus = (event: FocusEvent) => { if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="log"]')) clearKeys(); };
    document.addEventListener("keydown", down); document.addEventListener("keyup", up); document.addEventListener("focusin", focus);
    return () => { document.removeEventListener("keydown", down); document.removeEventListener("keyup", up); document.removeEventListener("focusin", focus); clearKeys(); };
  }, [clearKeys]);
  useEffect(() => {
    if (inJam) return;
    const resize = () => {
      const viewport = window.visualViewport;
      if (gameRef.current) { gameRef.current.style.height = `${viewport?.height ?? window.innerHeight}px`; gameRef.current.style.setProperty("--game-visible-height", `${viewport?.height ?? window.innerHeight}px`); gameRef.current.style.top = `${viewport?.offsetTop ?? 0}px`; }
      setKeyboardOpen(Boolean(viewport && window.innerHeight - viewport.height > 160));
    };
    resize(); window.visualViewport?.addEventListener("resize", resize); window.visualViewport?.addEventListener("scroll", resize); window.addEventListener("resize", resize);
    return () => { window.visualViewport?.removeEventListener("resize", resize); window.visualViewport?.removeEventListener("scroll", resize); window.removeEventListener("resize", resize); };
  }, [inJam]);
  const systemText = notice?.text || raidFeedback || jam.error || adventure.error || pranks.error || jobs.error || (!jobsMode && jobs.outcome?.text) || pranks.outcome;
  const statusText = superseded ? "다른 창에서 접속 중" : active ? `온라인 ${onlineCount} · 쉬는 중 ${players.length - onlineCount}` : connection === "paused" ? "잠시 쉬는 중" : "연결 확인 중";

  if (inJam && jam.state && progression.state) return <div className={`village-shell jam-shell ${festival.active ? "is-pepero-day" : ""}`}>
    {!active ? <div className="jam-connection-recovery" role="status"><p>연결을 확인하는 동안 연주를 쉬고 있어요.</p><button type="button" onClick={resume}>다시 연결하기</button></div> : null}
    <JamRoom name={name} state={jam.state} progression={progression.state} busy={jam.busy || !active} error={jam.error} clockOffsetMs={jam.clockOffsetMs} audio={jamAudio} onAction={jamAction} onExit={() => void exitJam()} onActivity={touch}/>
  </div>;

  return <div ref={gameRef} className={`village-game ${festival.active ? "is-pepero-day" : ""} ${keyboardOpen ? "has-keyboard" : ""}`}>
    <h1 className="sr-only">마니또의 작은 마을</h1>
    <div ref={setMapViewport} className={`game-world-viewport ${focused ? "is-focused" : ""} ${cameraDragging ? "is-panning" : ""}`} tabIndex={0} role="group" aria-label="겨울 마을 이동 영역" aria-roledescription="터치와 키보드로 걷는 작은 마을" aria-describedby="village-map-help" onFocus={event => { if (event.target === event.currentTarget) { setFocused(true); touch(); } }} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) { clearKeys(); setFocused(false); } }} onPointerDownCapture={beginMapPress} onPointerMove={moveMapPress} onPointerUp={endMapPress} onPointerCancel={cancelWalk} onClickCapture={event => { if (Date.now() < suppressMapClickUntil.current) { event.preventDefault(); event.stopPropagation(); } }}>
      <div ref={worldRef} className="village-map game-world" style={camera.worldStyle}>
      <WinterGround/>{festival.active ? <PeperoVillageDecor/> : null}
      {walkTarget ? <span className="village-walk-target" aria-hidden="true" style={{ left: `${(walkTarget.x + .5) / WORLD_WIDTH * 100}%`, top: `${(walkTarget.y + .5) / WORLD_HEIGHT * 100}%` }}>⌖</span> : null}
      <button type="button" className={`village-jam-building ${nearJam ? "is-near" : ""}`} style={{ left: `${(JAM_ANCHOR.x + .5) / WORLD_WIDTH * 100}%`, top: `${(JAM_ANCHOR.y + 1) / WORLD_HEIGHT * 100}%` }} aria-label="중앙의 겨울 합주실 들어가기" disabled={!active || actionBusy || jam.busy} onClick={() => void enterJam()}><RehearsalEntranceSprite/><span>합주실 ♪<small>{jam.state?.members.length ? `${jam.state.members.length}명 합주 중` : "악기를 들고 와요"}</small></span></button>
      <button type="button" className={`village-farm-building ${nearFarm ? "is-near" : ""}`} style={{ left: `${(FARM_ANCHOR.x + .5) / WORLD_WIDTH * 100}%`, top: `${(FARM_ANCHOR.y + 1) / WORLD_HEIGHT * 100}%` }} aria-label="7시 방향 텃밭과 목공소 알바하기" disabled={!active || actionBusy} onClick={() => openJobs("farm")}><FarmWorkSprite/><span>텃밭과 목공소<small>알바 한 번 +5코인</small></span></button>
      <button type="button" className={`village-merge-cart ${nearMerge ? "is-near" : ""}`} style={{ left: `${(MERGE_ANCHOR.x + .5) / WORLD_WIDTH * 100}%`, top: `${(MERGE_ANCHOR.y + 1) / WORLD_HEIGHT * 100}%` }} aria-label="몽실의 선물 공방 머지게임 열기" disabled={controlsBlocked} onClick={openMerge}><MergeCartArt/><span>몽실의 선물 공방<small>같은 재료 둘을 합쳐요</small></span></button>
      <PoopDecorations poops={pranks.state?.poops ?? []} now={now + pranks.serverOffset} viewer={name} selectedId={nearbyPoop?.id ?? selectedPoopId} onSelect={id => { setSelectedPoopId(id); touch(); }} disabled={!active || actionBusy || jobs.busy || Boolean(board || adventureMode || wardrobeMode || jobsMode || mergeOpen || hudPanel)} onClean={poopId => void jobsAction({ action: "clean", poopId })}/>
      <button type="button" className="village-cellar-building" aria-label="왼쪽 우체국의 숨겨진 지하실 열기" disabled={!active || actionBusy} onClick={() => openAdventure("cellar")}/>
      {progression.state && !progression.state.shop.key.claimedBy ? <div className="village-adventure-marker marker-shop-key" style={{ left: `${(SHOP_KEY_ANCHOR.x + .5) / WORLD_WIDTH * 100}%`, top: `${(SHOP_KEY_ANCHOR.y + .5) / WORLD_HEIGHT * 100}%` }}><button type="button" className="adventure-marker adventure-marker-key" disabled={!active || actionBusy} onClick={() => openWardrobe("shop-key")} aria-label="반짝이는 악기점 열쇠 살펴보기"><span className="adventure-marker-alert" aria-hidden="true">!</span><span className="adventure-marker-bubble" aria-hidden="true">작은 음표 열쇠!</span><ShopKeySprite/><span className="adventure-marker-label">악기점 열쇠 ♪</span></button></div> : null}
      <button type="button" className="village-shop-building" aria-label="5시 방향 악기점 들어가기" disabled={!active || actionBusy} onClick={() => openWardrobe("shop")}><span>악기점 ♪</span></button>
      <div className="village-adventure-marker marker-cellar" style={{ left: `${(CELLAR_ANCHOR.x + .5) / WORLD_WIDTH * 100}%`, top: "20%" }}><AdventureMarker kind="cellar" disabled={!active || actionBusy} onClick={() => openAdventure("cellar")}/></div>
      {adventure.state && !adventure.state.key.claimedBy ? <div className="village-adventure-marker marker-key" style={{ left: `${(ADVENTURE_KEY.x + .5) / WORLD_WIDTH * 100}%`, top: `${(ADVENTURE_KEY.y + .5) / WORLD_HEIGHT * 100}%` }}><AdventureMarker kind="key" disabled={!active || actionBusy} onClick={() => openAdventure("key")}/></div> : null}
      {(Object.keys(BOARDS) as BoardKind[]).map((kind) => <button key={kind} type="button" className={`village-board-object board-${kind} ${nearBoard === kind ? "is-near" : ""}`} style={{ left: `${(BOARDS[kind].x + .5) / WORLD_WIDTH * 100}%`, top: `${(BOARDS[kind].y + .9) / WORLD_HEIGHT * 100}%` }} onClick={() => void openBoard(kind, nearBoard === kind)} disabled={!active || actionBusy} aria-label={`${BOARDS[kind].label} 열기`}><BoardSprite ideas={kind === "ideas"}/><span>{kind === "ideas" ? "아이디어" : kind === "tea" ? "합주 게시판" : "소식 게시판"}</span></button>)}
      {snapshot ? STARS.filter((star) => !collected.includes(star.id)).map((star) => <button key={star.id} className={`village-star ${nearStar?.id === star.id ? "is-near" : ""}`} type="button" style={{ left: `${(star.x + .5) / WORLD_WIDTH * 100}%`, top: `${(star.y + .5) / WORLD_HEIGHT * 100}%` }} aria-label={`${star.id === "north" ? "북쪽" : star.id === "west" ? "왼쪽" : "오른쪽"} 별 줍기`} disabled={!active || actionBusy} onClick={() => void collect(star.id)}><StarSprite/></button>) : null}
      {residents.map((npc) => {
        const boss = getBoss(npc.id);
        const raid = adventure.state?.raids.find(raid => raid.bossId === npc.id);
        const celebrating = adventure.celebratingBossId === npc.id;
        const monster = raid?.status === "active" || celebrating;
        const hitId = adventure.hits.filter(hit => hit.bossId === npc.id).at(-1)?.id;
        return <button key={npc.id} type="button" data-direction={npc.direction} className={`village-npc npc-theme-${npc.id} ${monster ? "is-raid-monster" : ""} ${npc.moving ? "is-walking" : ""} ${nearNpc?.id === npc.id ? "is-near" : ""} ${talkingTo === npc.id ? "is-talking" : ""} ${boss && combatBoss === boss.id ? "is-selected-boss" : ""}`} style={{ left: `${(npc.x + .5) / WORLD_WIDTH * 100}%`, top: `${(npc.y + 1) / WORLD_HEIGHT * 100}%`, zIndex: 19 + Math.floor(npc.y) }} disabled={!active || actionBusy} onClick={() => talkToNpc(npc.id)} aria-label={`${npc.name}, ${monster ? "토벌 대상 선택" : `${npc.role}, 말 걸기`}`} aria-expanded={talkingTo === npc.id}>
          <span className="npc-greeting" aria-hidden="true">{monster ? "크아앙!" : festival.active ? PEPERO_NPC_DIALOGUES[npc.id].greeting : npc.greeting}</span>{boss && monster ? <span key={celebrating ? "victory" : hitId ?? "idle"} className={`village-monster-art ${celebrating ? "adventure-monster-is-defeating" : hitId ? "adventure-monster-is-hit" : ""}`}><MonsterSprite bossId={boss.id} defeated={celebrating}/></span> : <NpcSprite id={npc.id}/>}<span className="npc-name">{npc.name}<small>{raid?.status === "active" ? "RAID" : "NPC"}</small></span>
        </button>;
      })}
      {BOSS_CATALOG.map(boss => { const raid = adventure.state?.raids.find(raid => raid.bossId === boss.id); const celebrating = adventure.celebratingBossId === boss.id; return raid?.status === "active" || celebrating ? <div key={boss.id} className="village-combat-scene" style={{ left: `${(boss.x + .5) / WORLD_WIDTH * 100}%`, top: `${(boss.y + .1) / WORLD_HEIGHT * 100}%` }}><CombatEffects hits={adventure.hits.filter(hit => hit.bossId === boss.id)} defeated={celebrating} variant="map"/></div> : null; })}
      <LeashMotionLayer players={players} leashes={leashes} reducedMotion={reducedMotion}>{({ players: drawnPlayers, smoothNames, walkingNames, time }) => <>
      <LeashLines players={drawnPlayers} leashes={leashes} time={time} walkingNames={walkingNames}/>
      {drawnPlayers.filter(player => !jamNames.has(player.name)).map((player) => {
        const own = player.name === name;
        const position = player;
        const sameRow = drawnPlayers
          .filter(friend => Math.abs(friend.y - position.y) < .6).sort((a, b) => a.x - b.x || NAMES.indexOf(a.name) - NAMES.indexOf(b.name));
        const raisedStatus = sameRow.some(friend => friend.name !== player.name && Math.abs(friend.x - position.x) < 1.8)
          && sameRow.findIndex(friend => friend.name === player.name) % 2 === 1;
        const emotion = own && localEmote && localEmote.until > now ? localEmote.kind : player.emoteAt && serverNow - Date.parse(player.emoteAt) < EMOTE_TTL_MS ? player.emote : null;
        const message = player.online ? latestMessages.get(player.name) : undefined;
        return <VillageActor key={player.name} player={player} position={position} own={own} smoothed={smoothNames.has(player.name)} walking={walkingNames.has(player.name)} emotion={emotion} message={message} raisedStatus={raisedStatus} appearance={appearances.get(player.name)} bonkId={activeBonks.get(player.name)} selected={selectedFriend === player.name} leashOwner={leashes.find(leash => leash.target === player.name)?.owner} onSelect={!own && !player.online && active && !controlsBlocked ? () => selectOfflineFriend(player.name) : undefined}/>;
      })}
      </>}</LeashMotionLayer>
      <BonkEffects bonks={pranks.bonks}/>
      </div>
      {superseded ? <div className="village-map-overlay village-controller-overlay" role="status"><span className="village-rest-icon" aria-hidden="true">⌂</span><h2>다른 창에서 걷고 있어요.</h2><p>이 창에서 이어가면 다른 창은 잠시 쉬어요.</p><button type="button" className="village-primary" onClick={reclaimWindow}>이 창에서 이어하기</button></div> : connection === "connecting" && !snapshot ? <div className="village-map-overlay"><span className="village-spinner"/><p>친구들의 발자국을 찾고 있어요.</p></div> : connection === "paused" ? <div className="village-map-overlay"><span className="village-rest-icon" aria-hidden="true">☕</span><h2>잠시 쉬어 가고 있어요.</h2><p>다시 걸을 준비가 되면 불러 주세요.</p><button className="village-primary" onClick={resume}>마을로 돌아가기</button></div> : null}
    </div>
    <header className="game-topbar">
      <a className="game-brand" href="/" aria-label="마니또 우체국으로 돌아가기"><GameIcon kind="home"/><span><strong>{festival.active ? "11.11 달콤한 마을" : "우리의 작은 마을"}</strong><small className={active ? "is-online" : ""}><i/>{statusText}</small></span></a>
      <div className="game-toolbar-wrap"><span className="game-wallet"><GameIcon kind="coin"/>{(progression.state?.coins ?? 0).toLocaleString("ko-KR")}</span><GameHudToolbar>
        <SkillButton icon="merge" label="머지" className="merge-hud-button" disabled={controlsBlocked} onClick={openMerge}/>
        <SkillButton className="game-toolbar-wardrobe" icon="wardrobe" label={festival.active ? "축제상점" : "꾸미기"} disabled={controlsBlocked} onClick={() => openWardrobe("wardrobe")}/>
        <SkillButton className="game-toolbar-adventure" icon="target" label="모험" active={hudPanel === "raid"} disabled={!active || actionBusy} onClick={() => { clearKeys(); setTalkingTo(null); setHudPanel(hudPanel === "raid" ? null : "raid"); touch(); }}/>
        <SkillButton icon="menu" label="메뉴" active={hudPanel === "menu"} onClick={() => { clearKeys(); setTalkingTo(null); setHudPanel(hudPanel === "menu" ? null : "menu"); touch(); }}/>
      </GameHudToolbar></div>
    </header>
    <div className="game-top-info">
      <div><div className="game-location"><span>{festival.active ? "PEPERO DAY · 11.11 ONLY" : "WINTER VILLAGE"}</span><strong>{festival.active ? "초코 퐁당, 여섯 명의 축제" : "여섯 사람의 겨울 뜰"}</strong><small>{festival.active ? "한국시간 오늘 밤 12시까지" : realtimeLabel ?? "함께 걷는 작은 세계"}</small></div>{ownLeash ? <button type="button" className="game-leash-status" disabled={controlsBlocked} onClick={() => void leashAction("release")} aria-label={`${ownLeash.target} 목줄 풀기`}><GameIcon kind="leash"/>{ownLeash.target}와 산책 <small>목줄 풀기 ×</small></button> : null}</div>
      {selectedRaid?.status === "active" && (Boolean(automaticBoss) || talkingTo === selectedBossDefinition.id || hudPanel === "raid") ? <button className="game-boss-health" onClick={() => { clearKeys(); setHudPanel("raid"); }} aria-label={`${selectedBossDefinition.name} 레이드 상세 보기`}><span><strong>{selectedBossDefinition.monsterName}</strong><small>{selectedRaid.hp} / {selectedRaid.maxHp} HP</small></span><span className="game-hp-track" role="progressbar" aria-label="보스 남은 체력" aria-valuemin={0} aria-valuemax={selectedRaid.maxHp} aria-valuenow={selectedRaid.hp}><i style={{ width: `${selectedRaid.hp / Math.max(1, selectedRaid.maxHp) * 100}%` }}/></span></button> : null}
    </div>
    <VillageMinimap frame={camera.camera} viewport={camera.viewport} players={players.filter(player => !jamNames.has(player.name))} name={name} pose={pose} following={camera.following} onLook={tile => { clearKeys(); camera.lookAt(tile); touch(); }} onRecenter={() => { camera.recenter(); touch(); }}/>
    <button type="button" className={`game-notification-toggle ${systemText ? "has-update" : ""}`} aria-label="마을 알림 보기" aria-expanded={hudPanel === "updates"} onClick={() => { clearKeys(); setHudPanel(hudPanel === "updates" ? null : "updates"); touch(); }}><GameIcon kind="bell"/><span>{systemText ? "새 알림" : "마을 소식"}</span>{systemText ? <i/> : null}</button>
    <span className="sr-only" role="status" aria-live="polite">{systemText}</span>
    <div className="game-control-deck">
      <p id="village-map-help" className="sr-only">바닥 터치로 이동 · 밀어서 둘러보기 · 미니맵으로 장소 찾기 · WASD · 방향키 이동</p>
      <div className="game-skills"><div className="game-context-line"><GameIcon kind="interact"/><span>{actionBusy ? "친구들과 발맞추는 중…" : interactionLabel}</span><kbd>Enter</kbd></div><GameSkillBar>
        <SkillButton icon={nearbyPoop ? "clean" : "interact"} label={selectedOfflineFriend ? ownLeash?.target === selectedFriend ? "목줄 풀기" : "목줄" : nearbyPoop ? "치우기" : nearMerge ? "머지" : nearFarm ? "알바" : nearJam ? "입장" : nearShop ? "악기점" : nearBoard ? "게시판" : nearStar ? "별 줍기" : "말 걸기"} shortcut={nearbyPoop ? "Enter · 5" : "Enter · 2"} disabled={controlsBlocked || Boolean(nearbyPoop && jobs.busy)} title={interactionLabel} onClick={() => useSlot(2)}/>
        <SkillButton icon={selectedRaid?.status === "active" ? "attack" : "wave"} label={selectedRaid?.status === "active" ? "공격" : "인사"} shortcut="Space · 1" disabled={selectedRaid?.status === "active" ? !canAttack : controlsBlocked} title={automaticBoss ? `${selectedBossDefinition.name} 자동 선택 · Space로 공격` : "친구에게 손 흔들기"} cooldown={selectedRaid?.status === "active" ? attackWait : 0} onClick={() => selectedRaid?.status === "active" ? useSlot(1) : emote("wave")}/>
        <SkillButton icon="more" label="더보기" shortcut="6" disabled={controlsBlocked} active={emotesOpen} onClick={() => useSlot(6)}/>
      </GameSkillBar></div>
    </div>
    {emotesOpen ? <div className="game-emote-popover" role="group" aria-label="다른 마을 행동"><button type="button" className="game-actions-close" aria-label="다른 행동 닫기" onClick={() => setEmotesOpen(false)}><GameIcon kind="close"/></button><SkillButton icon="bonk" label="뿅망치" shortcut="3" disabled={!canBonk} cooldown={bonkWait} title={selectedBonkTarget ? `${selectedBonkTarget}에게 뿅망치` : "온라인 친구의 두 칸 안에서 사용해요"} onClick={() => useSlot(3)}/><SkillButton icon="poop" label="똥싸기" shortcut="4" disabled={!canPoop} title={`내 흔적 ${ownPoops}개 · 하루 뒤 사라져요`} onClick={() => useSlot(4)}/><SkillButton icon="wave" label="손 흔들기" onClick={() => { emote("wave"); setEmotesOpen(false); }}/><SkillButton icon="heart" label="마음 보내기" onClick={() => { emote("heart"); setEmotesOpen(false); }}/>{nearbyFriends.length > 1 ? <label>장난칠 친구<select aria-label="뿅망치로 장난칠 친구" value={selectedBonkTarget ?? ""} onChange={event => setBonkTarget(event.target.value as ParticipantName)}>{nearbyFriends.map(friend => <option key={friend.name}>{friend.name}</option>)}</select></label> : null}</div> : null}
    <div className={`game-chat-position ${chatOpen ? "is-open" : ""}`}>
      <GameHudChat open={chatOpen} onlineCount={onlineCount}
        onToggle={() => { clearKeys(); setTalkingTo(null); setChatOpen(value => !value); touch(); }}
        preview={messages.length ? `${messages.at(-1)!.name}: ${messages.at(-1)!.text}` : "친구들과 한마디 나누기"}
        composer={<form className="village-chat-form" onSubmit={(event) => void sendChat(event)} aria-busy={chatBusy}>
          <label className="sr-only" htmlFor="village-chat-input">친구들에게 보낼 이야기</label>
          <div><input ref={chatInput} id="village-chat-input" value={chat} maxLength={80} disabled={!active} readOnly={chatBusy}
            placeholder="이야기 보내기" autoComplete="off" enterKeyHint="send" aria-describedby="village-chat-limit"
            onChange={(event) => { setChat(Array.from(event.target.value).slice(0, 80).join("")); touch(); }}
            onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229 || composing.current) { if (event.key === "Enter") event.preventDefault(); return; }
              if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); clearKeys(); setChatOpen(false); mapRef.current?.focus({ preventScroll: true }); }
            }}
            onFocus={() => { clearKeys(); touch(); }}/>
            <button type="submit" aria-label="이야기 보내기" disabled={!active || chatBusy || !chat.trim() || now < chatUntil}>{chatBusy ? "…" : "↑"}</button>
          </div>
          <span id="village-chat-limit"><span>{now < chatUntil ? "잠시만요" : "여섯 명에게"}</span>{Array.from(chat).length}/80</span>
        </form>}>
        <div className="village-present" aria-label="친구들의 접속 상태">{NAMES.map((person) => <span key={person} className={players.some((player) => player.name === person && player.online) ? "is-present" : ""}>{person}{jamNames.has(person) ? " ♪" : ""}</span>)}</div>
        <div ref={chatLog} className="village-chat-log game-hud-chat-log" role="log" aria-label="마을의 최근 대화" aria-live="polite" aria-relevant="additions" tabIndex={chatOpen ? 0 : -1}
          onScroll={event => { const log = event.currentTarget; chatPinned.current = log.scrollHeight - log.clientHeight - log.scrollTop <= 24; }}>
          <p className="chat-welcome">친구들에게 짧은 안부를 건네 보세요.</p>
          {messages.map((message) => <div className={`chat-message ${message.name === name ? "is-mine" : ""}`} key={message.id}>
            <strong>{message.name}<time dateTime={message.createdAt}>{CHAT_TIME.format(new Date(message.createdAt))}</time></strong><p>{message.text}</p>
          </div>)}
        </div>
      </GameHudChat>
    </div>
    {selectedOfflineFriend && !controlsBlocked ? <div className="game-npc-dialogue"><OfflineFriendCard friend={selectedOfflineFriend} owner={friendLeash?.owner} mine={ownLeash?.target} canAttach={canAttachLeash} busy={actionBusy} appearance={appearances.get(selectedOfflineFriend.name)} onAttach={() => void leashAction("attach", selectedOfflineFriend.name)} onRelease={() => void leashAction("release")} onClose={() => { setSelectedFriend(null); mapRef.current?.focus({ preventScroll: true }); }}/></div> : null}
    {talkingTo ? <div className="game-npc-dialogue"><NpcConversation key={talkingTo} id={talkingTo} onAdventure={getBoss(talkingTo) && adventure.state?.raids.find(raid => raid.bossId === talkingTo)?.status === "sleeping" ? () => void fieldRaidAction("open-raid", getBoss(talkingTo)!.id) : undefined} onCare={talkingTo === "puppy" ? () => openJobs("care") : undefined} onClose={closeConversation} onActivity={touch} onWalk={direction => { closeConversation(); move(direction); }}/></div> : null}
    {hudPanel ? <div className="game-panel-position"><GameHudPanel title={hudPanel === "raid" ? "오늘의 모험" : hudPanel === "updates" ? "마을 알림" : "마을 수첩"} eyebrow={hudPanel === "raid" ? "ADVENTURE & COLLECTION" : "OUR LITTLE WINTER VILLAGE"} onClose={closeHud}>
      {hudPanel === "updates" ? <div className="game-updates-list">{systemText ? <p className="game-latest-update">{systemText}</p> : null}{adventure.state?.messages.slice(-10).reverse().map(message => <p key={message.id}>{message.text}</p>)}{!systemText && !adventure.state?.messages.length ? <p>아직 새로운 마을 소식이 없어요.</p> : null}<p className="game-gesture-hint">바닥을 짧게 누르면 걷고, 밀면 화면만 움직여요. 미니맵의 ‘내 위치로’를 누르면 다시 나를 따라와요.</p></div> : hudPanel === "raid" ? <>
        <div className="game-boss-list">{BOSS_CATALOG.map(boss => { const raid = adventure.state?.raids.find(item => item.bossId === boss.id); return <button type="button" key={boss.id} aria-pressed={selectedBoss === boss.id} onClick={() => { setSelectedBoss(boss.id); setRaidFeedback(null); }}><span>{boss.name}</span><small>{raid?.status === "defeated" ? "토벌 완료" : raid?.status === "active" ? `${raid.hp} HP · 전투 중` : `${raid?.maxHp ?? boss.baseHp} HP`}</small></button>; })}</div>
        <FieldRaidControls bossId={combatBoss} state={selectedAdventure} now={now + adventure.serverOffset} active={active} busy={actionBusy || adventure.busy} inRange={tileDistance(pose, selectedBossDefinition) <= attackRange} feedback={raidFeedback} onAttack={() => fromHud(() => void fieldRaidAction("attack"))} onStart={() => fromHud(() => void fieldRaidAction("open-raid"))}/>
        <p className="game-raid-reward">{selectedRaid?.status === "defeated" ? "토벌 완료 · 공동 보상" : "HP 0으로 토벌 완료 시"} · 여섯 명 모두 {selectedBossDefinition.coins}코인 + 꾸미기 1종</p>
        {adventure.state?.messages.length ? <details className="game-adventure-log"><summary>마을 모험 소식</summary>{adventure.state.messages.slice(-6).map(message => <p key={message.id}>{message.text}</p>)}</details> : null}
        <button className="game-menu-link" disabled={!active || actionBusy} onClick={() => fromHud(() => openAdventure("cellar"))}><GameIcon kind="bag"/>무기 · 강화 · 수집 도감 <span>↗</span></button>
      </> : <>
        <div className="game-mini-map" aria-label="마을 안내 지도"><WinterGround/>{players.map(player => <i key={player.name} className={player.name === name ? "is-you" : ""} style={{ left: `${((player.name === name ? pose.x : player.x) + .5) / WORLD_WIDTH * 100}%`, top: `${((player.name === name ? pose.y : player.y) + .5) / WORLD_HEIGHT * 100}%` }} title={player.name}/>)}<span>우체국·공방 ↖ · 주민들 ↗ · 알바 ↙ · 악기점 ↘</span></div>
        <div className="game-menu-links"><button onClick={() => fromHud(() => openWardrobe("wardrobe"))}>내 캐릭터 꾸미기 <span>↗</span></button><button onClick={() => setHudPanel("raid")}>모험 · 무기 · 도감 <span>↗</span></button><button onClick={() => fromHud(openMerge)}>몽실의 선물 공방 · 머지 <span>↗</span></button><button onClick={() => fromHud(() => void openBoard("notice"))}>소식 게시판 <span>↗</span></button><button onClick={() => fromHud(() => void openBoard("ideas"))}>아이디어 게시판 <span>↗</span></button><button onClick={() => fromHud(() => void openBoard("tea"))}>합주 게시판 <span>↗</span></button><a href="/">편지와 선물 앨범 <span>↗</span></a></div>
        <div className="game-star-summary"><strong>오늘의 별 {collected.length} / {STARS.length}</strong><span>별 곁에서 Enter · 한국시간 자정에 새 별이 떠요</span><div>{snapshot?.scores.map(score => <small key={score.name}>{score.name} <b>{score.count}</b></small>)}</div></div>
        <p className="game-help-copy">바닥 터치로 이동 · 밀어서 화면 둘러보기 · 미니맵으로 장소 찾기 / WASD / 방향키 이동 · Space 공격(평소에는 인사) · Enter 상호작용 · 1–6 행동 · 3 뿅망치 · 4 똥싸기 · Esc 창 닫기/이동 멈춤<br/>바닥을 터치하면 나무와 건물을 돌아 걸어가요. 방향키로 언제든 직접 움직일 수 있어요. 몽실 돌봄·재롱은 3~16코인, 텃밭 알바는 5코인, 친구의 흔적 청소는 {CLEAN_REWARD}코인이에요. 내 흔적도 보상 없이 치울 수 있어요. 청소는 두 칸 이내에서 5번이나 Enter, 몬스터는 사거리 안으로 다가가 Space로 공격해요. 똥싸기는 횟수·대기 시간 제한 없이 사용할 수 있고, 흔적은 24시간 뒤 사라져요. 채팅에 글을 쓸 때는 캐릭터가 움직이지 않아요. 쉬는 친구를 누르면 목줄을 연결해 한 명씩 데리고 다닐 수 있어요. 두 칸 안에서 연결하고, 친구가 접속하거나 내가 쉬거나 합주실에 들어가면 자동으로 풀려요.</p>
      </>}
    </GameHudPanel></div> : null}
{board ? <BoardPanel key={board.kind} kind={board.kind} name={name} canWrite={active && tileDistance(pose, BOARDS[board.kind]) <= 2} startWriting={board.writing} now={now} onClose={closeBoard} onActivity={touch} onSessionLost={loseSession} onSaved={adventure.refresh}/> : null}
    {mergeOpen ? <MergePanel game={mergeGame} active={active && !inJam} onClose={closeMerge} onActivity={touch}/> : null}
    {jobsMode ? <JobsPanel mode={jobsMode} state={jobs.state} busy={actionBusy || jobs.busy || !active} error={!active ? "마을 연결을 확인하고 있어요. 연결되면 이어서 할 수 있어요." : jobs.error} outcome={jobs.outcome} serverOffset={jobs.serverOffset} onAction={input => void jobsAction(input)} onClose={closeJobs} onActivity={touch}/> : null}
    {wardrobeMode === "shop-key" ? <ShopKeyDialog state={progression.state} busy={actionBusy || progression.busy} outcome={progression.outcome ?? progression.error} canClaim={active && tileDistance(pose, SHOP_KEY_ANCHOR) <= SHOP_KEY_DISTANCE} onClaim={() => void progressionAction({ action: "claim-shop-key" })} onClose={closeWardrobe}/> : wardrobeMode ? <WardrobeShop mode={wardrobeMode} state={progression.state} busy={actionBusy || progression.busy} outcome={progression.outcome ?? progression.error} canShop={active && tileDistance(pose, SHOP_ANCHOR) <= SHOP_DISTANCE} onAction={input => void progressionAction(input)} onClose={closeWardrobe}/> : null}
    {adventureMode ? <AdventurePanel key={adventureMode} mode={adventureMode} state={adventure.state} busy={actionBusy || adventure.busy} outcome={adventure.outcome} onAction={(action, revision) => void adventureAction(action, revision)} onClose={closeAdventure}
      canAct={active && tileDistance(pose, adventureMode === "key" ? ADVENTURE_KEY : CELLAR_ANCHOR) <= (adventureMode === "key" ? KEY_DISTANCE : CELLAR_DISTANCE)}
      proximityNote={tileDistance(pose, adventureMode === "key" ? ADVENTURE_KEY : CELLAR_ANCHOR) > (adventureMode === "key" ? KEY_DISTANCE : CELLAR_DISTANCE) ? adventureMode === "key" ? "창을 닫고 반짝이는 열쇠 곁으로 걸어온 뒤 다시 눌러 주세요." : "창을 닫고 왼쪽 우체국 문 앞으로 걸어온 뒤 느낌표를 눌러 주세요." : null}/>
    : null}</div>;
}
