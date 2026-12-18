import type { Stay, Team } from "./outing-types";

export const venues = {
  office: { label: "출발지", address: "예시 집합 장소", coords: [127, 37.5] },
  station: { label: "출발역", address: "중앙역 방면", coords: [127.002, 37.501] },
  studio: { label: "사진관", address: "예시 촬영 장소", coords: [127.1, 37.51] },
  puppet: { label: "첫 번째 매장", address: "예시 A 지점", coords: [127.095, 37.505] },
  rabbit: { label: "두 번째 매장", address: "예시 B 지점", coords: [127.102, 37.505] },
};

export const teams = {
  puppet: { letter: "A", name: "푸른 방", members: "바다 · 나래 · 가람", distance: "1.14km", walk: "15분", back: "895m · 약 12분", color: "#245bd8" },
  rabbit: { letter: "B", name: "붉은 방", members: "다온 · 라온 · 마루", distance: "957m", walk: "13분", back: "1.16km · 약 16분", color: "#d9492c" },
};
export const teamKeys: Team[] = ["puppet", "rabbit"];
export type Place = { label: string; coords: number[] };
export const accommodation = (stay: Stay) => ({ label: "숙소", coords: stay.coords });
export const mapLink = (place: Place) => "https://map.kakao.com/link/map/" + placeValue(place);
const placeValue = ({ label, coords }: Place) => encodeURIComponent(label) + "," + coords[1] + "," + coords[0];
export const directions = (from: Place, to: Place, kind = "walk") =>
  "https://map.kakao.com/link/by/" + kind + "/" + placeValue(from) + "/" + placeValue(to);

export const plan = [
  ["11:20", "출발지에서 점심", "집합 장소에서 모여 점심을 먹어요. 식당은 미정이에요."],
  ["12:00", "중앙역으로 출발", "권장 이동 시간. 출발역 12:22 전철 일반열차 → 중앙역 3번 출구. 12:50까지 사진관에 모여요."],
  ["13:00", "흑백룸 셀프 촬영", "예약한 사진관. 촬영 20분 뒤 사진 셀렉 20분."],
  ["13:40", "팀별로 방탈출 매장 이동", "두 팀 모두 14:10까지 각 매장에 도착해요."],
  ["14:20", "두 팀으로 방탈출", "A팀 푸른 방 / B팀 붉은 방. 약 70분."],
  ["15:30", "숙소로 이동", "각 매장에서 걸어서 이동해요. 숙소 위치는 단톡방 링크에서 확인해 주세요."],
  ["16:00", "체크인 & 마니또 공개", "체크인 후 단톡방 링크에서 마니또 배정과 사진, 이야기를 함께 봐요."],
  ["16:30", "보드게임", "마니또 공개를 마치고 함께 준비한 게임을 함께 해요. 시작은 유동적이에요."],
  ["19:00", "저녁 식사", "저녁 7시쯤 함께 식사해요."],
  ["20:00", "머더 미스터리", "다 함께 추리 게임을 즐겨요."],
] as const;

export const tripTime = (time: string) => Date.parse(`2026-12-16T${time}:00+09:00`);
export const currentStop = (now: number) => now >= tripTime("23:59") + 60000 ? -2 :
  plan.reduce<number>((active, [time], i) => now >= tripTime(time) ? i : active, -1);
