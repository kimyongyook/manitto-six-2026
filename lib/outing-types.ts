import type { OutingFeed } from "./outing-store";

export type Stay = {
  address: string; unit: string; naver: string; google: string;
  point: number[]; coords: number[]; puppetPath: string; rabbitPath: string;
};
export type Trip = OutingFeed & { stay?: Stay; unavailable?: boolean };
export type Team = "puppet" | "rabbit";
export type TripMap = Team | "metro" | "all";
export type PhotoCard = NonNullable<OutingFeed["memories"]>[number];
