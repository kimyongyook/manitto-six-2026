"use client";

import type { CSSProperties } from "react";
import type { AdventureCombatEvent } from "@/lib/adventure";
import { WeaponSprite } from "./adventure-art";
import { getWeaponDefinition } from "@/lib/weapon-catalog";
import "./combat-effects.css";
import { usePeperoEvent } from "./pepero-context";
import { PeperoWeaponSprite } from "./pepero-art";
import { peperoWeaponFor } from "@/lib/pepero-event";

const HIT_PLACES = {
  가람: [39, 53, 0], 나래: [55, 46, 1], 다온: [45, 65, 2],
  라온: [62, 60, 3], 마루: [33, 64, 4], 바다: [53, 58, 5],
} as const;
const VICTORY_PIECES = [
  [-83, -68, -28], [-53, -94, 17], [-17, -79, -14], [24, -92, 26],
  [61, -76, -18], [91, -48, 23], [-73, 16, 20], [78, 24, -21],
] as const;
type WeaponFamily = NonNullable<ReturnType<typeof getWeaponDefinition>>["family"];
const isRanged = (id: WeaponFamily) => id === "bow" || id === "pistol" || id === "popgun";

function StrikeDrawing({ weaponId }: { weaponId: WeaponFamily }) {
  return <svg viewBox="0 0 100 100" fill="none" aria-hidden="true" focusable="false">
    {weaponId === "sword" ? <><path d="M17 78C64 62 79 36 82 13C94 48 71 79 17 78Z" fill="#fff4cf"/><path d="M24 74C59 58 76 38 82 20" stroke="#b6c8ad" strokeWidth="3"/><path d="m33 30 6 9m24 32 6 7" stroke="#e6cb8b" strokeWidth="3"/></> : <><path d="m50 19 7 18 17-8-7 18 18 6-19 6 7 18-18-9-9 18-5-20-20 7 10-17-17-9 21-4-4-20 15 13Z" fill={weaponId === "mace" ? "#dce4cd" : "#f3ddb0"} stroke="#c3ab78" strokeWidth="2"/><path d="m43 39 15 18m-19-6 18-8" stroke="#fff9e7" strokeWidth="4"/></>}
  </svg>;
}

function ProjectileDrawing({ weaponId }: { weaponId: WeaponFamily }) {
  return <svg viewBox="0 0 64 24" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    {weaponId === "bow" ? <><path fill="#a5845c" d="M6 10h43v4H6Z"/><path fill="#dce5d1" d="M46 4h5v4h8v8h-8v4h-5Z"/><path fill="#a4b997" d="M3 4h8v4h8v4H9V8H3Zm6 10h10v4h-8v3H3v-4h6Z"/></> : weaponId === "popgun" ? <><path fill="#d9bb83" d="M35 5h20v14H35Z"/><path fill="#f1dca9" d="M37 7h16v4H37Z"/><path fill="#ae8959" d="M39 13h3v3h-3m8-5h3v3h-3Z"/><path fill="#e2d4b0" d="M8 10h20v3H8Zm14-5h7v2h-7m-4 12h9v2h-9Z"/></> : <><path fill="#eee0a3" d="M26 6h25v3h7v6h-7v3H26Z"/><path fill="#fff7d6" d="M28 9h25v5H28Z"/><path fill="#c8baa0" d="M3 10h17v3H3Zm11-5h9v2h-9m-4 12h12v2H10Z"/></>}
  </svg>;
}

function CombatHit({ hit }: { hit: AdventureCombatEvent }) {
  const festival = usePeperoEvent();
  const [x, y, slot] = HIT_PLACES[hit.name];
  const family = getWeaponDefinition(hit.weaponId)?.family ?? "club";
  const ranged = isRanged(family);
  const style = {
    "--combat-x": `${x}%`, "--combat-y": `${y}%`,
    "--combat-side": slot % 2 ? -1 : 1,
    "--combat-number-shift": `${(slot - 2.5) * 3}px`,
  } as CSSProperties;
  return <div className={`combat-hit combat-hit-${family} ${ranged ? "is-ranged" : "is-melee"}`} style={style}>
    <span className="combat-hit-ring"/>
    <span className="combat-hit-weapon">{festival.active ? <PeperoWeaponSprite variant={peperoWeaponFor(hit.name).variant}/> : <WeaponSprite id={hit.weaponId}/>}</span>
    {ranged ? <><span className="combat-projectile"><ProjectileDrawing weaponId={family}/></span><span className={`combat-muzzle ${family === "bow" ? "is-bow" : ""}`}>✦</span><span className="combat-projectile-impact">✧</span></> : <span className="combat-strike"><StrikeDrawing weaponId={family}/></span>}
    <span className="combat-damage"><strong>−{hit.damage}</strong><small>{hit.name}</small></span>
  </div>;
}

/** Decorative only: the parent owns the confirmed-event queue, expiry and live log. */
export function CombatEffects({ hits, defeated, variant = "arena" }: {
  hits: readonly AdventureCombatEvent[];
  defeated: boolean;
  variant?: "arena" | "map";
}) {
  if (!hits.length && !defeated) return null;
  return <div className={`combat-effects combat-effects-${variant}`} aria-hidden="true">
    {hits.slice(-6).map((hit) => <CombatHit key={hit.id} hit={hit}/>)}
    {defeated ? <div className="combat-victory">
      <span className="combat-victory-ring"/>
      {VICTORY_PIECES.map(([x, y, rotation], index) => <span key={index} className={`combat-victory-piece piece-${index % 3}`} style={{ "--piece-x": `${x}px`, "--piece-y": `${y}px`, "--piece-rotation": `${rotation}deg`, "--piece-delay": `${index * 35}ms` } as CSSProperties}>{index % 3 === 0 ? "✦" : index % 3 === 1 ? "✧" : "▪"}</span>)}
      <span className="combat-victory-title"><small>함께 해냈어요</small><strong>토벌 성공!</strong><span>✦ &nbsp; OUR LITTLE VICTORY &nbsp; ✦</span></span>
    </div> : null}
  </div>;
}
