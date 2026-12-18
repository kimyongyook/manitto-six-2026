import type { ParticipantName } from "./shared";
import type { WeaponId } from "./weapon-catalog";

export const BOSS_CATALOG = [
  { id: "momonga", name: "모몽가", monsterName: "달그림자 모몽가", x: 21, y: 4, baseHp: 500, coins: 100, rewardOffset: 0, color: "#9a90b9", trim: "#e4d9f0" },
  { id: "chiikawa", name: "치이카와", monsterName: "꽃폭풍 치이카와", x: 15, y: 2, baseHp: 500, coins: 100, rewardOffset: 1, color: "#ca919a", trim: "#f2d6ce" },
  { id: "usagi", name: "우사기", monsterName: "번개귀 우사기", x: 20, y: 2, baseHp: 750, coins: 130, rewardOffset: 2, color: "#b5a05e", trim: "#f4e2a2" },
  { id: "postmaster", name: "모모", monsterName: "우편갑옷 모모", x: 8, y: 4, baseHp: 1000, coins: 180, rewardOffset: 3, color: "#6b998c", trim: "#d4e4c2" },
  { id: "cocoa", name: "보리", monsterName: "앰프곰 보리", x: 15, y: 5, baseHp: 800, coins: 150, rewardOffset: 4, color: "#b18162", trim: "#f0cf99" },
  { id: "hachiware", name: "하치와레", monsterName: "푸른별 하치와레", x: 18, y: 5, baseHp: 750, coins: 130, rewardOffset: 0, color: "#7eabd0", trim: "#e0f0f5" },
] as const;
export type BossId = typeof BOSS_CATALOG[number]["id"];
export const MAX_BOSS_HP = 1_000_000_000;
export function getBoss(id: unknown) { return BOSS_CATALOG.find(boss => boss.id === id) ?? null; }
export const SHOP_KEY_ANCHOR = { x: 20, y: 6 } as const;
export const SHOP_KEY_DISTANCE = 3;
export const SHOP_ANCHOR = { x: 19, y: 13 } as const;
export const SHOP_DISTANCE = 3;
// Raid rewards keep their original five-slot rotation even as shop slots grow.
export const CLOTHING_SLOTS = ["hat", "top", "bottom", "shoes", "gloves"] as const;
export type ClothingSlot = typeof CLOTHING_SLOTS[number];
export const COSMETIC_SLOTS = [...CLOTHING_SLOTS, "mask"] as const;
export type CosmeticSlot = typeof COSMETIC_SLOTS[number];
export const COMIC_THEMES = ["egg", "banana", "cardboard", "duck", "octopus", "office", "poop", "toilet"] as const;
export type ComicTheme = typeof COMIC_THEMES[number];
export const MASK_STYLES = ["poop", "toilet", "cat", "dog", "rabbit", "panda", "fox", "frog", "pig", "chicken", "alien", "robot", "skull", "hockey", "superhero", "moustache", "sunglasses", "tv", "watermelon", "sunflower"] as const;
export type MaskStyle = typeof MASK_STYLES[number];
export type CosmeticId = `${BossId | ComicTheme}-${ClothingSlot}` | `mask-${MaskStyle}`;
export const COSMETIC_SLOT_NAMES: Record<CosmeticSlot, string> = { hat: "모자", top: "상의", bottom: "하의", shoes: "신발", gloves: "장갑", mask: "가면" };
export interface CosmeticDefinition { id: CosmeticId; bossId: BossId | null; slot: CosmeticSlot; name: string; description: string; color: string; trim: string; source: "raid" | "shop"; price: number | null; comicTheme: ComicTheme | null; maskStyle: MaskStyle | null }
const COLLECTION_NAMES: Record<BossId, string> = { momonga: "달빛", chiikawa: "꽃잎", usagi: "번개", postmaster: "우편기사", cocoa: "앙코르", hachiware: "파란별" };
export const COMIC_THEME_NAMES: Record<ComicTheme, string> = { egg: "반숙 원정대", banana: "바나나 출동", cardboard: "택배 로봇", duck: "오리의 하루", octopus: "문어의 외출", office: "퇴근이 꿈", poop: "똥글똥글 원정대", toilet: "변기 왕국" };
export const COSMETIC_SHOP_PRICES: Record<ClothingSlot, number> = { hat: 180, top: 160, bottom: 120, shoes: 100, gloves: 80 };
const COMIC_COLLECTIONS: Record<ComicTheme, { color: string; trim: string; names: Record<ClothingSlot, string>; descriptions: Record<ClothingSlot, string> }> = {
  egg: { color: "#fff4d9", trim: "#efbc46", names: { hat: "머리 위 반숙", top: "노른자 배불뚝 조끼", bottom: "금 간 달걀 바지", shoes: "프라이 슬리퍼", gloves: "반숙 주먹 장갑" }, descriptions: { hat: "노른자가 흔들려도 오늘은 침착하게. 머리 위에 얹은 거대한 달걀 프라이.", top: "배에 동그란 노른자가 콕. 뒤집기만 피하면 완벽한 코디예요.", bottom: "방금 부화한 것 같은 지그재그 달걀 껍질 바지.", shoes: "발밑에 프라이 두 장. 바삭한 테두리가 포인트예요.", gloves: "주먹에도 노른자가 콕. 먹을 수 없는 반숙 장갑이에요." } },
  banana: { color: "#ecd354", trim: "#fff0a2", names: { hat: "덜 벗긴 바나나 모자", top: "활짝 바나나 껍질옷", bottom: "바나나 두 다리", shoes: "미끄덩 바나나 신발", gloves: "세 갈래 껍질 장갑" }, descriptions: { hat: "껍질을 조금만 벗겼어요. 머리 위로 쑥 솟은 바나나.", top: "양옆으로 활짝 펼친 껍질. 팔을 벌리면 과일 진열대 주인공!", bottom: "다리마다 바나나 한 개씩. 검은 꼭지는 필수예요.", shoes: "길게 휘어진 바나나 신발. 실제로 넘어지지는 않아요.", gloves: "노란 껍질 세 갈래로 손끝까지 바나나 완성." } },
  cardboard: { color: "#bc9663", trim: "#e9cf94", names: { hat: "취급주의 상자 머리", top: "택배 로봇 갑옷", bottom: "포장 완료 반바지", shoes: "뽁뽁이 상자 부츠", gloves: "집게 집게 골판지 손" }, descriptions: { hat: "눈구멍 두 개, 안테나 한 개. 비가 오면 잠깐 쉬어요.", top: "상자 날개가 활짝 열린 종이 로봇. 가운데 취급주의 표시가 있어요.", bottom: "테이프로 꼼꼼히 마감한 각진 택배 상자 바지.", shoes: "발보다 조금 큰 상자 두 개. 배송지는 마을 광장이에요.", gloves: "접었다 폈다 하는 골판지 집게손. 악수는 살살." } },
  duck: { color: "#f0d879", trim: "#df963e", names: { hat: "꽥꽥 오리 모자", top: "오리배 통통 점퍼", bottom: "뒤뚱뒤뚱 오리 바지", shoes: "왕발 오리 물갈퀴", gloves: "파닥파닥 날개 장갑" }, descriptions: { hat: "주황 부리와 동그란 눈. 오늘은 머리부터 꽥!", top: "동그란 오리 배와 양옆 작은 날개가 달린 점퍼.", bottom: "뒤에 꼬리까지 달린 통통한 오리 바지예요.", shoes: "보통 신발보다 훨씬 넓어요. 주황색 세 갈래 물갈퀴.", gloves: "날개처럼 퍼지는 장갑. 날지는 못하지만 인사는 잘해요." } },
  octopus: { color: "#b69bcc", trim: "#f3c2d3", names: { hat: "문어가 머리에 앉았네", top: "여덟 팔 문어 망토", bottom: "꿈틀꿈틀 문어 바지", shoes: "돌돌 문어 빨판 신발", gloves: "착 붙는 빨판 장갑" }, descriptions: { hat: "동그란 문어와 짧은 여덟 다리가 머리에 찰싹.", top: "팔이 모자랄 때 입는 망토. 아래로 문어 다리가 늘어져요.", bottom: "바지 끝이 꼬불꼬불. 빨판도 빠짐없이 붙어 있어요.", shoes: "발끝이 돌돌 말린 보라색 문어 다리 신발.", gloves: "분홍 빨판이 세 개씩. 친구 손을 놓아주는 건 잊지 말아요." } },
  office: { color: "#697b91", trim: "#dca48b", names: { hat: "퇴근 승인 서류 더미", top: "넥타이만큼은 부장님", bottom: "월요일 왕통 정장 바지", shoes: "칼퇴 로켓 구두", gloves: "엄지 척 결재 장갑" }, descriptions: { hat: "머리에 쌓인 서류와 커피. 퇴근 도장은 꼭 받아요.", top: "몸보다 긴 빨간 넥타이와 작은 사원증. 회의는 짧게!", bottom: "아주 넓은 줄무늬 정장 바지. 여유는 바지에만 있어요.", shoes: "뒤꿈치에 달린 작은 로켓. 퇴근길에만 마음이 빨라져요.", gloves: "엄지를 크게 치켜든 결재 장갑. 오늘의 안건은 모두 승인!" } },
  poop: { color: "#956347", trim: "#e1b580", names: { hat: "황금 똥꼬깔", top: "똥글똥글 통통 조끼", bottom: "똥꼬발랄 반바지", shoes: "말랑 똥 슬리퍼", gloves: "쌍똥 주먹 장갑" }, descriptions: { hat: "세 바퀴 돌돌 쌓은 똥 모양 모자. 꼭대기 반짝임까지 완벽해요.", top: "배에 커다란 웃는 똥이 콕. 냄새 대신 웃음이 나는 조끼예요.", bottom: "동그란 똥 무늬가 여기저기. 뒤뚱뒤뚱 걸어도 당당하게!", shoes: "발등에 작은 똥 한 덩이씩. 푹신함은 생각보다 진지해요.", gloves: "손마다 웃는 똥이 하나씩. 친구에게 인사하면 두 배로 웃겨요." } },
  toilet: { color: "#e8efef", trim: "#87bec9", names: { hat: "뚜껑 열린 변기 왕관", top: "물탱크 철벽 갑옷", bottom: "변기통 왕통 바지", shoes: "찰방찰방 변기 부츠", gloves: "쓱싹 변기솔 장갑" }, descriptions: { hat: "뚜껑을 번쩍 연 미니 변기가 머리 위에. 왕관보다 눈에 띄어요.", top: "반짝이는 물탱크 갑옷과 작은 물내림 손잡이. 눌러도 옷은 그대로예요.", bottom: "둥근 변기 테두리를 닮은 통통한 바지. 앉을 자리는 따로 찾아요.", shoes: "발마다 작은 변기 한 개. 물 튀김 없는 산뜻한 산책을 약속해요.", gloves: "변기솔 모양의 보송한 장갑. 마을 청소도 패션이 될 수 있어요." } },
};
const MASK_DESIGNS: Record<MaskStyle, { name: string; description: string; color: string; trim: string; price: number }> = {
  poop: { name: "웃는 똥 가면", description: "돌돌 말린 똥 얼굴로 해맑게 웃어요. 냄새는 상상에 맡길게요.", color: "#956347", trim: "#e1b580", price: 180 },
  toilet: { name: "변기뚜껑 가면", description: "작은 변기 테두리 사이로 빼꼼. 물내림 버튼은 장식이에요.", color: "#e8efef", trim: "#87bec9", price: 180 },
  cat: { name: "야옹 수염 가면", description: "쫑긋한 귀와 세 가닥 수염. 오늘 인사는 야옹으로 해요.", color: "#dfb481", trim: "#f7dfbd", price: 140 },
  dog: { name: "멍멍 코 가면", description: "축 처진 귀와 동그란 코. 몽실에게도 반갑게 인사해요.", color: "#a77d58", trim: "#f3dec0", price: 140 },
  rabbit: { name: "쫑긋 토끼 가면", description: "긴 귀와 분홍 코를 달았어요. 당근 냄새를 찾아봅시다.", color: "#f6e8e7", trim: "#e7a9bd", price: 150 },
  panda: { name: "다크서클 판다 가면", description: "밤을 샌 건 아니에요. 원래부터 귀여운 눈가 무늬예요.", color: "#f2eee4", trim: "#454b50", price: 160 },
  fox: { name: "능청 여우 가면", description: "뾰족한 귀와 새하얀 볼. 아무 일도 없었다는 표정이에요.", color: "#d9894b", trim: "#fff0d4", price: 170 },
  frog: { name: "개굴 왕눈 가면", description: "머리 위로 동그란 눈 두 개. 비 오는 날에도 기분은 맑음!", color: "#8db86a", trim: "#d5e6a0", price: 130 },
  pig: { name: "꿀꿀 코 가면", description: "분홍 코에 구멍이 뿅뿅. 배고픔까지 가려주지는 않아요.", color: "#e5a0aa", trim: "#f8d1d3", price: 130 },
  chicken: { name: "꼬꼬 볏 가면", description: "빨간 볏과 노란 부리. 마을의 아침 인사를 맡아볼까요?", color: "#fff0d4", trim: "#ce6b5b", price: 130 },
  alien: { name: "지구 구경 외계인 가면", description: "커다란 눈으로 마을을 관찰해요. 지구 간식은 훌륭하군요.", color: "#9fcba1", trim: "#49576f", price: 200 },
  robot: { name: "삐빅 로봇 가면", description: "네모난 얼굴과 반짝이는 눈. 웃음 회로가 정상 작동해요.", color: "#a3b9c2", trim: "#e1ca73", price: 200 },
  skull: { name: "덜 무서운 해골 가면", description: "동그란 눈구멍과 가지런한 이빨. 놀래키려다 웃겨버렸어요.", color: "#eee6d3", trim: "#746b69", price: 160 },
  hockey: { name: "헛스윙 하키 가면", description: "작은 구멍이 송송 난 스포츠 가면. 퍽 대신 인사를 날려요.", color: "#e9e5d9", trim: "#b76c61", price: 160 },
  superhero: { name: "동네 영웅 가면", description: "눈가를 가리는 빨간 가면. 오늘의 임무는 친구 웃기기!", color: "#bc6168", trim: "#ead17b", price: 180 },
  moustache: { name: "콧수염 신사 가면", description: "코 아래에 붙인 풍성한 콧수염. 갑자기 점잖아진 기분이에요.", color: "#635044", trim: "#d6b78c", price: 100 },
  sunglasses: { name: "왕알 선글라스", description: "얼굴보다 존재감이 큰 선글라스. 흐린 날에도 멋은 쨍쨍해요.", color: "#465369", trim: "#e1b65d", price: 120 },
  tv: { name: "지직 텔레비전 가면", description: "안테나를 쫑긋 세운 작은 TV. 오늘 방송은 마을 생중계예요.", color: "#8b789d", trim: "#9dd2c3", price: 220 },
  watermelon: { name: "수박 한 조각 가면", description: "빨간 과육과 까만 씨가 콕콕. 시원한 미소까지 장착해요.", color: "#db7b7e", trim: "#81a368", price: 160 },
  sunflower: { name: "활짝 해바라기 가면", description: "얼굴 둘레로 노란 꽃잎이 활짝. 친구를 보면 자동으로 방긋!", color: "#ebc65e", trim: "#967250", price: 170 },
};
export const COSMETIC_CATALOG: readonly CosmeticDefinition[] = [...BOSS_CATALOG.flatMap(boss => CLOTHING_SLOTS.map(slot => ({
  id: `${boss.id}-${slot}` as CosmeticId, bossId: boss.id, slot, name: `${COLLECTION_NAMES[boss.id]} ${COSMETIC_SLOT_NAMES[slot]}`,
  description: `${boss.name} 토벌을 함께 기념하는 ${COSMETIC_SLOT_NAMES[slot]}예요. 여섯 친구 모두에게 전해져요.`, color: boss.color, trim: boss.trim,
  source: "raid" as const, price: null, comicTheme: null, maskStyle: null,
}))), ...COMIC_THEMES.flatMap(theme => CLOTHING_SLOTS.map(slot => ({
  id: `${theme}-${slot}` as CosmeticId, bossId: null, slot, name: COMIC_COLLECTIONS[theme].names[slot], description: COMIC_COLLECTIONS[theme].descriptions[slot],
  color: COMIC_COLLECTIONS[theme].color, trim: COMIC_COLLECTIONS[theme].trim, source: "shop" as const, price: COSMETIC_SHOP_PRICES[slot], comicTheme: theme, maskStyle: null,
}))), ...MASK_STYLES.map(style => ({
  id: `mask-${style}` as CosmeticId, bossId: null, slot: "mask" as const, ...MASK_DESIGNS[style], source: "shop" as const, comicTheme: null, maskStyle: style,
}))];
export function getCosmetic(id: unknown): CosmeticDefinition | null { return COSMETIC_CATALOG.find(item => item.id === id) ?? null; }
export function bossRewardCosmetic(bossId: BossId, clearIndex: number): CosmeticDefinition {
  const boss = getBoss(bossId);
  if (!boss || !Number.isSafeInteger(clearIndex) || clearIndex < 1) throw new Error("Invalid boss reward");
  const slot = CLOTHING_SLOTS[(boss.rewardOffset + clearIndex - 1) % CLOTHING_SLOTS.length];
  return getCosmetic(`${bossId}-${slot}`)!;
}
export const INSTRUMENT_FAMILIES = ["electric-guitar", "bass", "drums", "keyboard", "mic"] as const;
export type InstrumentFamily = typeof INSTRUMENT_FAMILIES[number];
export type InstrumentTier = 0 | 1 | 2 | 3 | 4;
export type InstrumentCatalogId = `${InstrumentFamily}-${InstrumentTier}`;
export const INSTRUMENT_FAMILY_NAMES: Record<InstrumentFamily, string> = { "electric-guitar": "일렉기타", bass: "베이스기타", drums: "드럼", keyboard: "키보드", mic: "보컬마이크" };
export const INSTRUMENT_TIER_NAMES = ["입문", "합주", "무대", "명품", "전설"] as const;
export const INSTRUMENT_TIER_WEIGHTS = [5200, 2800, 1300, 500, 200] as const;
export const INSTRUMENT_SALE_PRICES = [30, 60, 100, 180, 400] as const;
export const INSTRUMENT_DRAW_PRICE = 150;
export const MAX_OWNED_INSTRUMENTS = 100;
export interface InstrumentDefinition { id: InstrumentCatalogId; family: InstrumentFamily; tier: InstrumentTier; name: string; description: string; color: string; trim: string; salePrice: number }
const INSTRUMENT_COLORS = ["#ac9478", "#839a88", "#7e95b4", "#a48ab2", "#bd9b4c"] as const;
const INSTRUMENT_PREFIXES = ["작은 연습실", "주말의 합주", "별빛 스테이지", "오로라", "영원한 앙코르"] as const;
export const INSTRUMENT_CATALOG: readonly InstrumentDefinition[] = INSTRUMENT_FAMILIES.flatMap(family => INSTRUMENT_TIER_NAMES.map((_, tier) => ({
  id: `${family}-${tier}` as InstrumentCatalogId, family, tier: tier as InstrumentTier, name: `${INSTRUMENT_PREFIXES[tier]} ${INSTRUMENT_FAMILY_NAMES[family]}`,
  description: `${INSTRUMENT_TIER_NAMES[tier]} 티어의 ${INSTRUMENT_FAMILY_NAMES[family]}. 장착하면 마을 속 내 캐릭터와 함께해요.`, color: INSTRUMENT_COLORS[tier], trim: tier >= 3 ? "#f3db9e" : "#e6e4ce", salePrice: INSTRUMENT_SALE_PRICES[tier],
})));
export function getInstrument(id: unknown): InstrumentDefinition | null { return INSTRUMENT_CATALOG.find(item => item.id === id) ?? null; }
export function rollInstrument(family: InstrumentFamily, roll: number): InstrumentDefinition {
  if (!INSTRUMENT_FAMILIES.includes(family) || !Number.isSafeInteger(roll) || roll < 0 || roll >= 10000) throw new Error("Invalid instrument roll");
  let boundary = 0;
  for (let tier = 0; tier < INSTRUMENT_TIER_WEIGHTS.length; tier++) {
    boundary += INSTRUMENT_TIER_WEIGHTS[tier];
    if (roll < boundary) return getInstrument(`${family}-${tier}`)!;
  }
  throw new Error("Invalid instrument distribution");
}
export type EquippedCosmetics = Record<CosmeticSlot, CosmeticId | null>;
export const emptyEquipment = (): EquippedCosmetics => ({hat: null, top: null, bottom: null, shoes: null, gloves: null, mask: null});
export interface OwnedInstrument { id: string; catalogId: InstrumentCatalogId; acquiredAt: string }
export interface PublicAppearance { name: ParticipantName; equipped: EquippedCosmetics; weaponId: WeaponId | null; weaponRevision?: number | null; instrumentCatalogId: InstrumentCatalogId | null }
export interface BossRewardReceipt { bossId: BossId; day: string; coins: number; cosmeticId: CosmeticId; awardedAt: string }
export interface ProgressionState { shop: { key: { x: number; y: number; claimedBy: ParticipantName | null } }; viewer: ParticipantName; coins: number; cosmetics: CosmeticId[]; equipped: EquippedCosmetics; instruments: OwnedInstrument[]; equippedInstrumentId: string | null; appearances: PublicAppearance[]; recentRewards: BossRewardReceipt[] }
export type ProgressionActionInput =
  | { action: "claim-shop-key" }
  | { action: "buy-cosmetic"; cosmeticId: CosmeticId }
  | { action: "buy-instrument"; family: InstrumentFamily }
  | { action: "sell-instrument"; instrumentId: string }
  | { action: "equip-instrument"; instrumentId: string | null }
  | { action: "equip-cosmetic"; slot: CosmeticSlot; cosmeticId: CosmeticId | null };
export type ProgressionRequest = ProgressionActionInput & { requestId: string };
export interface ProgressionResponse { state: ProgressionState; outcome?: { text: string } }
