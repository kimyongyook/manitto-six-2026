export type WeaponFamily = "club" | "mace" | "sword" | "bow" | "pistol" | "popgun";
export type WeaponCategory = "melee" | "ranged";
export type WeaponTone = 0 | 1 | 2 | 3 | 4;

// Five discovery pools. The village shows individual artwork and stories, not letter grades.
export const WEAPON_TONE_WEIGHTS = [7000, 2200, 600, 180, 20] as const;
export const WEAPON_TONE_MULTIPLIERS = [1, 1.12, 1.25, 1.42, 1.65] as const;
const FAMILIES = [
  { family: "club", category: "melee", baseAttack: 10, cooldownMs: 1000, range: 2.2 },
  { family: "mace", category: "melee", baseAttack: 15, cooldownMs: 1500, range: 2.2 },
  { family: "sword", category: "melee", baseAttack: 8, cooldownMs: 800, range: 2.2 },
  { family: "bow", category: "ranged", baseAttack: 12, cooldownMs: 1350, range: 6 },
  { family: "pistol", category: "ranged", baseAttack: 9, cooldownMs: 1000, range: 6 },
  { family: "popgun", category: "ranged", baseAttack: 6, cooldownMs: 670, range: 6 },
] as const;
const VARIANTS = [
  [
    ["club", "몽둥이", "손때 묻은 나무 한 토막. 작고 든든한 모험의 시작."],
    ["mace", "철퇴", "묵직한 한 방 뒤에는 잠깐의 숨 고르기가 필요해요."],
    ["sword", "검", "가볍게 휘두르는 은빛 검. 서툰 손에도 잘 맞아요."],
    ["bow", "화살", "곧게 다듬은 나무 화살이 멀리까지 마음을 전해요."],
    ["pistol", "권총", "작은 반짝임을 쏘는 마을의 장난감 권총."],
    ["popgun", "딱총", "딱! 경쾌한 소리와 함께 코르크가 날아가요."],
  ],
  [
    ["maple-club", "단풍나무 몽둥이", "가을빛을 머금은 나뭇결에 따뜻한 힘이 깃들었어요."],
    ["copper-mace", "구리 철퇴", "대장간 불빛처럼 은은한 구릿빛이 돌아요."],
    ["silver-sword", "은빛 단검", "바람을 가르듯 날렵한 작은 검."],
    ["reed-bow", "갈대 화살", "갈대숲을 지나온 바람이 화살깃에 머물러요."],
    ["brass-pistol", "황동 권총", "오래된 우체부의 서랍에서 발견한 반짝이는 장난감."],
    ["acorn-popgun", "도토리 딱총", "다람쥐가 숨겨 둔 도토리 모양 코르크를 쏴요."],
  ],
  [
    ["thorn-club", "가시덩굴 몽둥이", "숲이 스스로 엮어 낸 단단한 덩굴. 작은 잎이 돋아요."],
    ["moon-mace", "달조각 철퇴", "밤하늘에서 떨어진 달 조각을 매달았대요."],
    ["frost-sword", "서리 검", "검 끝에 앉은 서리가 한낮에도 녹지 않아요."],
    ["comet-bow", "유성 화살", "쏘아 올리면 짧은 별똥별의 꼬리를 남겨요."],
    ["dusk-pistol", "황혼 권총", "해 질 녘 보랏빛 하늘을 조그맣게 담았어요."],
    ["firefly-popgun", "반딧불 딱총", "딱 소리가 날 때마다 반딧불 같은 빛이 피어나요."],
  ],
  [
    ["aurora-club", "오로라 몽둥이", "북쪽 숲의 나뭇가지에 오로라 한 줄기가 감겼어요."],
    ["thunder-mace", "뇌명의 철퇴", "아주 먼 구름의 천둥을 작은 철퇴 안에 담았어요."],
    ["dawn-sword", "새벽빛 검", "아무도 깨지 않은 새벽, 첫 빛으로 벼린 검."],
    ["milkyway-bow", "은하수 화살", "화살깃 사이로 작은 은하수가 잔잔하게 흘러요."],
    ["eclipse-pistol", "월식 권총", "달이 잠시 모습을 숨기는 순간의 힘을 품었어요."],
    ["dream-popgun", "꿈결 딱총", "어젯밤 즐거웠던 꿈이 알록달록한 빛으로 나와요."],
  ],
  [
    ["worldtree-club", "세계수 몽둥이", "마을보다 오래된 나무가 오직 한 가지를 내어 주었어요."],
    ["stardust-mace", "별의 심장 철퇴", "태어나던 별의 첫 반짝임이 지금도 두근거려요."],
    ["winterking-sword", "겨울왕의 검", "눈 내리는 왕국의 잊힌 전설. 검 끝에서 겨울이 시작돼요."],
    ["constellation-bow", "성좌의 화살", "길 잃은 별들을 이어 밤하늘의 길을 만드는 화살."],
    ["eternity-pistol", "영원의 권총", "멈춰 있던 시계가 한 발의 빛과 함께 다시 움직여요."],
    ["wish-popgun", "소원을 쏘는 딱총", "여섯 친구의 작은 소원을 모아 하늘로 쏘아 올려요."],
  ],
] as const;
// These original definitions stay intact for weapons already owned by friends.
// Only the three familiar starter weapons remain in new draws.
const STARTER_IDS = new Set<string>(["club", "sword", "popgun"]);
const COMIC_VARIANTS = [
  [
    [["baguette-baton", "어제 산 바게트", "빵집에서는 은퇴했지만 모험가의 손에서는 현역이에요. 부스러기는 덤!"], ["leek-baton", "대파 한 단", "국물에 넣으려다 들고 나왔어요. 휘두르면 파 향이 솔솔 나요."]],
    [["toilet-plunger", "압축 뚫어뻥", "막힌 하루를 뻥! 시원하게 풀어 주는 빨간 고무 친구."], ["frying-pan", "계란 부치던 프라이팬", "동그란 자국은 어제의 계란후라이. 오늘은 탕탕 소리를 담당해요."]],
    [["ruler-blade", "30센티 자", "거리는 정확하게 재지만 휘두르는 폼은 조금 삐뚤어요."], ["fly-swatter", "구멍 숭숭 파리채", "바람 저항을 줄인 최첨단 구멍! 벌레 대신 괴물을 쫓으러 왔어요."]],
    [["rubber-band-bow", "노란 고무줄 활", "책상 서랍의 고무줄도 충분히 모험을 꿈꿀 수 있어요."], ["hanger-bow", "세탁소 옷걸이 활", "옷 대신 용기를 걸었어요. 구겨진 마음을 쫙 펴 줘요."]],
    [["ketchup-blaster", "케첩 뿌리개", "감자튀김을 향한 마음으로 쭉! 빨간 반짝임이 튀어나와요."], ["mustard-blaster", "머스터드 뿌리개", "핫도그가 없어도 괜찮아요. 노란 장난은 어디든 잘 어울리니까요."]],
    [["party-popper", "생일 축하 폭죽", "생일이 아니어도 팡! 모두의 평범한 하루를 축하해요."], ["pea-shooter", "완두콩 발사기", "콩 한 알의 작은 결심. 딱 소리를 내며 폴짝 날아가요."]],
  ],
  [
    [["lint-roller", "먼지 도둑 돌돌이", "괴물의 보풀까지 신경 쓰는 꼼꼼한 모험가의 필수품."], ["selfie-stick", "팔보다 긴 셀카봉", "멋진 포즈를 잡았는데 화면에는 괴물만 가득해요."]],
    [["soup-ladle", "급식실 왕국자", "한 국자에 사랑을 듬뿍. 오늘 배식 메뉴는 용기예요."], ["rubber-duck-hammer", "삑삑 오리 망치", "무섭게 내려쳐도 들리는 건 삑! 오리는 늘 당당해요."]],
    [["pizza-cutter", "빙글빙글 피자칼", "여섯 조각으로 공평하게! 괴물에게도 원의 아름다움을 알려 줘요."], ["spatula-sword", "뒤집개 검객", "실패한 팬케이크도 뒤집으면 새로운 시작이래요."]],
    [["noodle-slingshot", "탱글 면발 새총", "알맞게 익힌 면발의 탄력! 공격하기 전에 후루룩하지 마세요."], ["clothespin-bow", "빨래집게 석궁", "빨랫줄을 지키던 작은 집게가 오늘은 마을을 지켜요."]],
    [["soap-bubble-pistol", "비눗방울 권총", "반짝이는 방울 속에 장난을 넣었어요. 터져도 웃음만 남아요."], ["water-spray-pistol", "분무기 사수", "식물에는 촉촉하게, 괴물에게는 깜짝 놀랄 만큼 시원하게!"]],
    [["popcorn-popper", "팝콘 팝팝 기계", "영화 시작 전에 팝팝! 고소한 응원 소리가 퍼져요."], ["toy-camera", "까꿍 장난감 카메라", "하나 둘 셋, 까꿍! 플래시 대신 작은 별이 튀어나와요."]],
  ],
  [
    [["giant-fish", "펄떡 왕고등어", "시장 아주머니가 싱싱하다고 했는데 아직도 자세를 바꿔요."], ["mop-scepter", "청소반장의 대걸레", "마을의 평화와 바닥 광택을 한 번에 챙기는 만능 지팡이."]],
    [["watermelon-mace", "통수박 철퇴", "속이 꽉 찬 여름의 한 방. 두드리면 달콤한 소리가 나요."], ["dumpling-flail", "왕만두 사슬추", "탱글한 만두피와 쫄깃한 사슬! 식기 전에 모험을 끝내야 해요."]],
    [["ice-pop-blade", "쌍쌍바 빙검", "반으로 나눌 수 있지만 지금은 꽉 쥐세요. 모험이 녹기 전에!"], ["salmon-sashimi-blade", "연어 한 점 대검", "결이 고운 주황빛 검. 간장에 찍고 싶은 유혹을 참아야 해요."]],
    [["banana-bow", "휘어진 바나나 활", "완벽한 곡선은 자연이 만들었어요. 껍질은 미끄러우니 조심!"], ["shrimp-bow", "등 굽은 새우 활", "등을 쫙 펴려다가 활이 됐어요. 수염은 바람을 읽는 장식이에요."]],
    [["mayo-cannon", "마요네즈 대포", "부드러움도 멀리 날아갈 수 있어요. 동글동글 흰빛이 뿜어져요."], ["hairdryer-blaster", "미용실 드라이건", "강풍으로 설정했어요. 괴물도 볼륨감 있는 머리를 갖게 될 거예요."]],
    [["toothpaste-popper", "민트 치약 딱총", "마지막 한 방울까지 알뜰하게! 전투 뒤에는 상쾌함만 남아요."], ["soda-shaker", "흔들어 둔 탄산수", "누가 이렇게 흔들었죠? 뚜껑을 여는 순간 거품이 축제를 시작해요."]],
  ],
  [
    [["traffic-cone-baton", "공사장 라바콘", "안전 제일, 장난 둘째! 주황 줄무늬가 멀리서도 잘 보여요."], ["vacuum-wand", "먼지 먹는 청소기", "위이잉! 바닥의 먼지와 괴물의 허세를 함께 빨아들여요."]],
    [["disco-ball-flail", "미러볼 사슬철퇴", "휘두르면 마을이 댄스장이 돼요. 박자를 놓치면 살짝 부끄러워요."], ["rice-cooker-mace", "취사 완료 밥솥", "칙칙폭폭, 취사가 완료되었습니다! 따뜻한 한 방을 배식해요."]],
    [["keyboard-sword", "엔터가 큰 키보드", "길게 눌러 온 할 말을 한 번에 입력해요. 오늘의 단축키는 용기!"], ["parking-barrier-blade", "주차장 차단봉", "통과하시려면 웃음 한 번! 빨간 줄무늬가 예의를 지켜 줘요."]],
    [["umbrella-launcher", "거꾸로 우산 발사대", "바람에 뒤집힌 우산의 새로운 직업. 비 대신 작은 별을 날려요."], ["paper-plane-crossbow", "사직서 종이비행기", "접는 방향은 자유예요. 하고 싶었던 말을 종이 날개에 실었어요."]],
    [["receipt-printer-gun", "영수증 무한 발급기", "삐리릭! 주문하신 장난의 영수증이 끝도 없이 나와요."], ["stapler-blaster", "철컥 왕스테이플러", "흩어진 용기를 한 번에 철컥! 작은 반짝임을 단단히 묶어 쏴요."]],
    [["confetti-calculator", "정산 안 되는 계산기", "숫자를 누를수록 색종이가 나와요. 웃음만큼은 늘 흑자예요."], ["tissue-launcher", "두루마리 발사기", "한 칸만 쓰려 했는데 슈루룩! 하얀 리본이 하늘을 가로질러요."]],
  ],
  [
    [["cosmic-toothbrush", "은하수 전동칫솔", "별 사이사이까지 꼼꼼하게! 우주가 반짝이는 비결이 여기 있어요."], ["planet-lollipop", "행성 막대사탕", "세 바퀴 핥으면 계절이 바뀐대요. 아직 아무도 끝까지 못 먹었어요."]],
    [["blackhole-toilet", "블랙홀 양변기", "물 내리는 소리가 우주 끝까지 들려요. 뚜껑은 꼭 닫아 주세요."], ["tiny-planet-mace", "주머니 속 지구본", "빙글 돌리면 작은 구름이 따라와요. 세계 여행은 손목 운동부터!"]],
    [["overtime-excalibur", "칼퇴의 엑스칼리버", "퇴근 시간이 되면 스스로 빛나요. 야근이라는 바위에서 뽑아냈어요."], ["rainbow-pizza-sword", "무지개 치즈 대검", "일곱 빛깔 치즈가 늘어나는 전설의 한 조각. 파인애플은 취향이에요."]],
    [["crescent-croissant-bow", "초승달 크루아상", "밤하늘의 달이 빵집에 취직했어요. 버터 향을 따라 별이 모여요."], ["galaxy-fishing-rod", "은하수 낚싯대", "오늘의 입질은 별똥별! 기다리는 동안 소원을 하나씩 골라요."]],
    [["infinite-coffee-cannon", "무한 리필 커피포", "한 잔의 여유가 마르지 않아요. 카페인은 장난감이라 들어 있지 않아요."], ["overtime-stamp-blaster", "퇴근 승인 도장포", "반려 없는 도장이 쾅! 여섯 친구의 칼퇴를 우주가 승인했어요."]],
    [["rainbow-sneeze-horn", "무지개 재채기 나팔", "에취 대신 빠밤! 일곱 색 음표가 장난스럽게 날아가요."], ["galactic-pudding-popper", "우주 푸딩 발사기", "탱글! 푸딩 행성의 중력을 빌렸어요. 흔들릴수록 더 신나게 튀어요."]],
  ],
] as const;

export type ComicWeaponArt = typeof COMIC_VARIANTS[number][number][number][0];
export type WeaponId = typeof VARIANTS[number][number][0] | ComicWeaponArt;
export interface WeaponDefinition {
  id: WeaponId;
  family: WeaponFamily;
  tone: WeaponTone;
  name: string;
  description: string;
  category: WeaponCategory;
  baseAttack: number;
  cooldownMs: number;
  range: number;
  /** Retired weapons remain wearable and collectible, but never enter new draws. */
  drawable: boolean;
  comicArt: ComicWeaponArt | null;
}
const ORIGINAL_CATALOG: readonly WeaponDefinition[] = VARIANTS.flatMap((row, tone) => row.map(([id, name, description], familyIndex) => {
  const family = FAMILIES[familyIndex];
  return { ...family, id, name, description, tone: tone as WeaponTone,
    baseAttack: Math.round(family.baseAttack * WEAPON_TONE_MULTIPLIERS[tone]),
    drawable: STARTER_IDS.has(id), comicArt: null };
}));
const COMIC_CATALOG: readonly WeaponDefinition[] = COMIC_VARIANTS.flatMap((row, tone) => row.flatMap((variants, familyIndex) => variants.map(([id, name, description]) => {
  const family = FAMILIES[familyIndex];
  return { ...family, id, name, description, tone: tone as WeaponTone,
    baseAttack: Math.round(family.baseAttack * WEAPON_TONE_MULTIPLIERS[tone]), drawable: true, comicArt: id };
})));
export const WEAPON_CATALOG: readonly WeaponDefinition[] = [...ORIGINAL_CATALOG, ...COMIC_CATALOG];
export const WEAPON_DRAW_CATALOG: readonly WeaponDefinition[] = WEAPON_CATALOG.filter(weapon => weapon.drawable);
const DRAW_POOLS = WEAPON_TONE_WEIGHTS.map((_, tone) => FAMILIES.map(({ family }) =>
  WEAPON_DRAW_CATALOG.filter(weapon => weapon.tone === tone && weapon.family === family)));
const BY_ID = new Map<string, WeaponDefinition>(WEAPON_CATALOG.map(weapon => [weapon.id, weapon]));
const LEGACY = new Map<string, WeaponId>([["marshmallow-hammer", "mace"], ["starlight-spoon", "club"], ["carrot-sword", "sword"]]);
export function getWeaponDefinition(id: unknown): WeaponDefinition | null {
  return typeof id === "string" ? BY_ID.get(LEGACY.get(id) ?? id) ?? null : null;
}
export function isWeaponId(value: unknown): value is WeaponId {
  return typeof value === "string" && BY_ID.has(value);
}
/** Use this pool's length as the bound for a third independent uniform draw. */
export function getWeaponDrawVariants(toneRoll: number, familyRoll: number): readonly WeaponDefinition[] {
  if (!Number.isSafeInteger(toneRoll) || toneRoll < 0 || toneRoll >= 10000
    || !Number.isSafeInteger(familyRoll) || familyRoll < 0 || familyRoll >= FAMILIES.length) throw new Error("Invalid weapon roll");
  let ceiling = 0;
  for (let tone = 0; tone < WEAPON_TONE_WEIGHTS.length; tone++) {
    ceiling += WEAPON_TONE_WEIGHTS[tone];
    if (toneRoll < ceiling) return DRAW_POOLS[tone][familyRoll];
  }
  throw new Error("Invalid weapon distribution");
}
/** Independent tone, family and variant rolls keep all six play styles equally likely. */
export function rollWeapon(toneRoll: number, familyRoll: number, variantRoll = 0): WeaponDefinition {
  const variants = getWeaponDrawVariants(toneRoll, familyRoll);
  if (!Number.isSafeInteger(variantRoll) || variantRoll < 0 || variantRoll >= variants.length) throw new Error("Invalid weapon variant roll");
  return variants[variantRoll];
}
