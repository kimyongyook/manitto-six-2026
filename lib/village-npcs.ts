import { tileDistance, type Direction, type Tile } from "./village";

/** Friendly, nonblocking residents. Dialogue is authored text, never player input or draw data. */
export const VILLAGE_NPCS = [
  {
    id: "chiikawa", name: "치이카와", role: "꽃밭의 작은 친구", x: 15, y: 2,
    greeting: "와아… 같이 놀자!",
    lines: [
      "와아…! 오늘도 만나서 반가워. 이 작은 꽃, 같이 보고 있었으면 좋겠어.",
      "누군가를 생각하면서 고른 선물은… 작아도 엄청 따뜻할 거야.",
      "별을 다 못 찾아도 괜찮아. 천천히, 같이 걸어가자!",
    ],
  },
  {
    id: "usagi", name: "우사기", role: "별 찾기 다온", x: 20, y: 2,
    greeting: "야하! (귀를 쫑긋!)",
    lines: [
      "야하! (긴 귀를 쫑긋 세우더니, 북쪽에서 반짝이는 별을 콕 가리킨다.)",
      "우라라라! (신나게 발을 구른다. 별 가까이에서 Enter, 휴대폰에서는 별을 톡!)",
      "푸루루… 야하! (아이디어 팻말 앞에서 빙글 돈다. 새 놀이를 적어 달라는 눈치다.)",
    ],
  },
  {
    id: "momonga", name: "모몽가", role: "우사기 옆의 복슬복슬한 친구", x: 21, y: 4,
    greeting: "이쪽도 봐 줘! 귀엽지?",
    lines: [
      "여기 봐, 여기! 방금 꼬리 흔든 거 봤어? 못 봤으면 한 번 더 해 줄 테니까 잘 봐!",
      "내 옆에 앉아! 그리고 오늘 제일 귀여운 친구가 누군지 말해 봐. 답은 이미 정해져 있지만!",
      "칭찬은 더 해도 돼! (두 손을 볼에 대고 기다린다.) …왜 멈춰? 아직 듣고 있는데!",
    ],
  },
  {
    id: "hachiware", name: "하치와레", role: "함께라서 든든한 친구", x: 18, y: 5,
    greeting: "왔구나! 같이 걸을래?",
    lines: [
      "왔구나! 여기서 친구들을 기다리고 있었어. 오늘은 어떤 재미있는 일이 생길까?",
      "처음엔 잘 안돼도 괜찮아. 우리 천천히 한 번 더 해 보자! 같이 하면 덜 무섭잖아.",
      "악기를 얻었어? 중앙의 작은 합주실에서 만나자! 소리가 조금 달라도, 함께 연주하면 멋질 것 같아.",
    ],
  },
  {
    id: "postmaster", name: "모모", role: "마을 우체부", x: 8, y: 4,
    greeting: "오늘도 다정한 소식 있나요?",
    lines: [
      "어서 와요! 저는 우체부 모모예요. 여기는 여섯 친구가 편하게 만나는 작은 겨울 마을이랍니다.",
      "소식 게시판 앞에서 Enter를 누르면 쪽지를 붙일 수 있어요. 안부도, 약속도 편하게 남겨요.",
      "몰래 챙겨 준 선물은 우체국의 앨범에 기록해 둬요. 12월 16일에 함께 펼쳐 볼 거예요.",
    ],
  },
  {
    id: "cocoa", name: "보리", role: "악기점 주인", x: 15, y: 5,
    greeting: "오늘은 어떤 소리를 만나 볼까요?",
    lines: [
      "안녕하세요, 저는 보리예요. 마을 5시 방향 악기점에서 토벌 코인으로 나만의 악기를 만나 보세요.",
      "일렉기타, 베이스기타, 드럼, 키보드, 보컬마이크! 어떤 악기로 친구들과 어울려 볼까요?",
      "다정한 말 한마디도 꽤 좋은 선물이랍니다. 친구에게 짧은 안부를 건네 볼까요?",
    ],
  },
  {
    id: "puppy", name: "몽실", role: "회색 수염의 작은 검은 푸들", x: 5, y: 12,
    greeting: "멍! 몽실랑 잠깐 쉬어 가요.",
    lines: [
      "멍! 몽실가 짧은 다리로 종종 다가와요. 까만 곱슬털 사이로 회색 수염이 살짝 보여요.",
      "킁킁… 몽실가 고개를 갸웃해요. 반가운 친구를 만나서 꼬리를 살랑살랑 흔들어요.",
      "몽실가 발치에 폭 앉았어요. 작은 온기를 나누며 잠깐 함께 쉬어 가요.",
    ],
  },
] as const;

export type VillageNpc = typeof VILLAGE_NPCS[number];
export type NpcId = VillageNpc["id"];
export type PositionedNpc = Omit<VillageNpc, "x" | "y"> & { x: number; y: number; direction: Direction; moving: boolean };
export const NPC_RADIUS = 1.8;

type WalkStop = Readonly<Tile & { restMs: number }>;
type Walk = { stepMs: number; offsetMs: number; stops: readonly WalkStop[] };

/** The five friends stay in the northeast block (x15–22, y2–6).
 * Every edge, including the closing edge, is one walkable tile. Timing is public and deterministic. */
export const NPC_WALKS = {
  chiikawa: { stepMs: 2200, offsetMs: 0, stops: [{ x: 15, y: 2, restMs: 3000 }, { x: 16, y: 2, restMs: 1800 }, { x: 16, y: 3, restMs: 2800 }, { x: 15, y: 3, restMs: 1600 }] },
  usagi: { stepMs: 1500, offsetMs: 1700, stops: [{ x: 20, y: 2, restMs: 2400 }, { x: 21, y: 2, restMs: 1300 }, { x: 21, y: 3, restMs: 2000 }, { x: 20, y: 3, restMs: 1600 }] },
  momonga: { stepMs: 1900, offsetMs: 4300, stops: [{ x: 21, y: 4, restMs: 3500 }, { x: 22, y: 4, restMs: 1500 }, { x: 22, y: 5, restMs: 2800 }, { x: 21, y: 5, restMs: 1800 }] },
  hachiware: { stepMs: 2100, offsetMs: 8500, stops: [{ x: 18, y: 5, restMs: 3400 }, { x: 17, y: 5, restMs: 2200 }, { x: 17, y: 6, restMs: 3000 }, { x: 18, y: 6, restMs: 2000 }] },
  postmaster: { stepMs: 2300, offsetMs: 2800, stops: [{ x: 8, y: 4, restMs: 4200 }, { x: 8, y: 5, restMs: 1600 }, { x: 7, y: 5, restMs: 2000 }, { x: 7, y: 4, restMs: 2500 }] },
  cocoa: { stepMs: 2400, offsetMs: 6200, stops: [{ x: 15, y: 5, restMs: 4800 }, { x: 16, y: 5, restMs: 2200 }, { x: 16, y: 6, restMs: 1800 }, { x: 15, y: 6, restMs: 3000 }] },
  puppy: { stepMs: 1700, offsetMs: 3700, stops: [{ x: 5, y: 12, restMs: 2600 }, { x: 4, y: 12, restMs: 2200 }, { x: 4, y: 13, restMs: 4000 }, { x: 5, y: 13, restMs: 2000 }] },
} as const satisfies Record<NpcId, Walk>;

export function npcWalkCycleMs(id: NpcId): number {
  const walk = NPC_WALKS[id];
  return walk.stops.reduce((total, stop) => total + stop.restMs + walk.stepMs, 0);
}

function facing(from: Tile, to: Tile): Direction {
  return to.x > from.x ? "right" : to.x < from.x ? "left" : to.y > from.y ? "down" : "up";
}

/** Fractional coordinates are the real current location used by both rendering and interaction. */
export function villageNpcsAt(serverNow: number): readonly PositionedNpc[] {
  const time = Number.isFinite(serverNow) ? serverNow : 0;
  return VILLAGE_NPCS.map((npc) => {
    const walk = NPC_WALKS[npc.id];
    const cycle = npcWalkCycleMs(npc.id);
    let elapsed = ((time + walk.offsetMs) % cycle + cycle) % cycle;
    for (let index = 0; index < walk.stops.length; index++) {
      const from = walk.stops[index];
      const previous = walk.stops[(index + walk.stops.length - 1) % walk.stops.length];
      const to = walk.stops[(index + 1) % walk.stops.length];
      if (elapsed < from.restMs) return { ...npc, x: from.x, y: from.y, direction: facing(previous, from), moving: false };
      elapsed -= from.restMs;
      if (elapsed < walk.stepMs) {
        const progress = elapsed / walk.stepMs;
        return { ...npc, x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress, direction: facing(from, to), moving: true };
      }
      elapsed -= walk.stepMs;
    }
    return { ...npc, direction: "down", moving: false };
  });
}

export function nearestNpc<T extends Tile>(position: Tile, candidates: readonly T[]): T | undefined;
export function nearestNpc(position: Tile): VillageNpc | undefined;
export function nearestNpc(position: Tile, candidates: readonly Tile[] = VILLAGE_NPCS): Tile | undefined {
  let closest: Tile | undefined;
  let distance = NPC_RADIUS;
  for (const npc of candidates) {
    const next = tileDistance(position, npc);
    if (next <= distance) { closest = npc; distance = next; }
  }
  return closest;
}
