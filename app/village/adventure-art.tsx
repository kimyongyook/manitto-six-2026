import type { BossId } from "@/lib/progression-catalog";
import type { CSSProperties } from "react";
import { getWeaponDefinition } from "@/lib/weapon-catalog";
import { ComicWeaponDrawing } from "./comic-weapon-art";

export function KeySprite() {
  return <svg viewBox="0 0 48 48" shapeRendering="crispEdges" aria-hidden="true" focusable="false"><path fill="#89704b" d="M10 5h14v3h4v14h-4v4h-6v15h-5v-6H8v-5h5v-5H9v-4H5V10h5Z"/><path fill="#e3ba6e" d="M11 7h12v3h3v11h-4v3h-6v15h-1v-6h-5v-1h5V23h-5v-4H7v-8h4Z"/><path fill="#fff0b5" d="M11 9h10v2H11v7H9v-7h2Zm5 17h2v10h-2Z"/><path fill="#94794e" d="M13 12h7v8h-7Z"/><path fill="#f6efd9" d="M15 14h3v4h-3Z"/><path fill="#c88975" d="M24 20h13v9H24Z"/><path fill="#efc6a1" d="M26 22h9v5h-9Z"/><path fill="#fff4cb" d="M35 3h2v4h4v2h-4v4h-2V9h-4V7h4ZM34 35h2v3h3v2h-3v3h-2v-3h-3v-2h3Z"/></svg>;
}

export function CellarMarkerSprite() {
  return <svg viewBox="0 0 64 52" shapeRendering="crispEdges" aria-hidden="true" focusable="false"><path fill="#65715b" d="M7 9h50v34H7Z"/><path fill="#dbc49e" d="M9 7h46v34H9Z"/><path fill="#907756" d="M13 11h38v26H13Z"/><path fill="#b29169" d="M15 13h34v22H15Z"/><path stroke="#836b4e" strokeWidth="2" d="M22 13v22m9-22v22m9-22v22"/><path fill="#d9bf8c" d="M13 16h38v4H13m0 9h38v4H13"/><path fill="#675b42" d="M29 21h7v6h-7Z"/><path fill="#e6ce97" d="M31 22h3v3h-3Z"/><path fill="#f7edd3" d="M5 8h3v35H5m3 0h47v3H8Z"/><path fill="#bb8068" d="M43 2h13v11H43Z"/><path fill="#fff2cb" d="M48 4h3v5h-3Zm0 6h3v2h-3Z"/></svg>;
}

function WeaponDrawing({ id }: { id: string }) {
  switch (id) {
    case "mace":
      return <g><path fill="var(--weapon-edge, #6f665c)" d="M35 33h10v34H35Z"/><path fill="var(--weapon-grip, #ae8965)" d="M38 35h4v29h-4Z"/><path fill="var(--weapon-accent, #d9bc88)" d="M34 58h12v5H34Z"/><path fill="var(--weapon-edge, #727d83)" d="M32 7h15v7h9v8h8v15h-8v9h-9v7H32v-7h-9v-9h-8V22h8v-8h9Z"/><path fill="var(--weapon-body, #a7b6b7)" d="M32 15h15v7h9v15h-9v9H32v-9h-9V22h9Z"/><path fill="var(--weapon-light, #dce5da)" d="M33 17h12v5H32v11h-6V22h7Z"/><path fill="var(--weapon-shade, #879a9f)" d="M46 24h8v11h-9v9H34v-6h12Z"/><path fill="var(--weapon-accent, #c4b28d)" d="M35 25h9v12h-9Z"/><path fill="var(--weapon-glint, #ece0be)" d="M37 27h4v5h-4Z"/></g>;
    case "sword":
      return <g><path fill="var(--weapon-edge, #78878a)" d="M37 4h6v6h6v33h-5v6H35v-6h-5V10h7Z"/><path fill="var(--weapon-body, #d9e6df)" d="M38 9h4v5h4v27h-5v5h-4v-5h-4V14h5Z"/><path fill="var(--weapon-light, #f8faf0)" d="M38 12h3v29h-3Z"/><path fill="var(--weapon-shade, #9fb8b5)" d="M42 15h3v25h-4v5h-3v-5h4Z"/><path fill="var(--weapon-edge, #8d7955)" d="M22 43h35v6h-7v5H29v-5h-7Z"/><path fill="var(--weapon-accent, #d9bc7a)" d="M24 44h31v3h-8v4H32v-4h-8Z"/><path fill="var(--weapon-grip, #6b8171)" d="M35 51h10v14H35Z"/><path fill="var(--weapon-accent, #99af8e)" d="M37 53h6v3h-6m0 4h6v3h-6Z"/><path fill="var(--weapon-accent, #937954)" d="M33 65h14v7H33Z"/><path fill="var(--weapon-accent, #d9ba7a)" d="M35 66h10v4H35Z"/></g>;
    case "bow":
      return <g><path fill="var(--weapon-edge, #816f51)" d="M25 7h10v7h10v9h7v25h-7v10H35v8H25v-7h7v-8h8V26h-8V16h-7Z"/><path fill="var(--weapon-body, #c9a273)" d="M27 9h6v7h10v9h6v21h-6v10H33v8h-6v-3h7v-8h9V24H33v-9h-6Z"/><path fill="var(--weapon-light, #edcca0)" d="M29 11h3v6h9v9h-3v-6h-9Zm14 17h3v15h-3Z"/><path stroke="#ece5c8" strokeWidth="1.5" fill="none" d="m26 11-5 26 5 26"/><path fill="var(--weapon-grip, #9b7c57)" d="M10 35h51v4H10Z"/><path fill="#d0d9cd" d="M59 29h6v4h7v8h-7v4h-6Z"/><path fill="var(--weapon-glint, #f2f2dd)" d="M61 32h3v4h6v2h-9Z"/><path fill="var(--weapon-accent, #8ca18b)" d="M8 29h7v4h7v4H12v-4H8Zm4 10h10v4h-7v4H8v-4h4Z"/><path fill="var(--weapon-accent, #f4d394)" d="M43 30h6v13h-6Z"/></g>;
    case "pistol":
      return <g><path fill="var(--weapon-edge, #637d77)" d="M13 23h48v5h8v15H44v7H32v19H18V43h-5Z"/><path fill="var(--weapon-body, #a6c2aa)" d="M16 26h43v5h7v9H40v7H29v19h-8V40h-5Z"/><path fill="var(--weapon-light, #d6e5c6)" d="M18 27h37v5H18Z"/><path fill="var(--weapon-shade, #7b9d90)" d="M19 35h39v5H38v5H27V35Z"/><path fill="var(--weapon-grip, #d09c77)" d="M19 44h11v23H19Z"/><path fill="var(--weapon-glint, #f0c59a)" d="M21 46h6v4h-6m0 5h6v3h-6m0 5h6v3h-6Z"/><path fill="var(--weapon-accent, #b48260)" d="M59 26h11v16H59Z"/><path fill="var(--weapon-accent, #edb880)" d="M61 28h7v12h-7Z"/><path fill="var(--weapon-glint, #faf1cc)" d="M62 30h3v7h-3Z"/><path fill="var(--weapon-accent, #667b66)" d="M49 19h7v5h-7Z"/><path fill="var(--weapon-accent, #e1c681)" d="M34 28h8v10h-8Z"/><path fill="var(--weapon-glint, #faf0be)" d="M36 30h3v5h-3Z"/></g>;
    case "popgun":
      return <g><path fill="var(--weapon-edge, #96725a)" d="M10 27h48v6h8v15H38v7H26v13H13V46h-3Z"/><path fill="var(--weapon-body, #d69b7b)" d="M13 30h43v6h7v9H35v7H23v13h-7V43h-3Z"/><path fill="var(--weapon-light, #edc09a)" d="M15 31h35v5H15Z"/><path fill="var(--weapon-accent, #afc2a0)" d="M19 35h30v10H19Z"/><path fill="var(--weapon-accent, #d8dfba)" d="M22 36h6v8h-6m12-8h6v8h-6Z"/><path fill="var(--weapon-grip, #cda06c)" d="M58 31h12v16H58Z"/><path fill="var(--weapon-glint, #f1d39e)" d="M60 33h8v12h-8Z"/><path fill="#a68154" d="M62 35h2v3h-2m3 3h2v2h-2Z"/><path stroke="#bcaa86" strokeWidth="1.5" fill="none" d="M65 47v9H48v-7"/><path fill="var(--weapon-glint, #e0b787)" d="M16 49h7v4h-7m0 5h7v4h-7Z"/><path fill="var(--weapon-accent, #6f8c77)" d="M38 23h8v5h-8Z"/></g>;
    default:
      return <g><path fill="var(--weapon-edge, #806647)" d="M30 7h19v6h7v25h-7v10h-5v20H33V48h-5V38h-6V16h8Z"/><path fill="var(--weapon-body, #b99565)" d="M31 10h15v6h7v20h-7v10h-5v19h-5V46h-5V36h-6V18h6Z"/><path fill="var(--weapon-light, #dcc394)" d="M31 14h5v22h-4V22h-5v-3h4Z"/><path fill="var(--weapon-shade, #96764f)" d="M43 16h5v16h-5Zm-7 21h7v5h-7Z"/><path fill="var(--weapon-accent, #d1b58a)" d="M32 51h13v5H32m0 6h13v5H32Z"/><path fill="var(--weapon-grip, #9b8155)" d="M22 23h7v7h-7m25 7h7v6h-7Z"/><path fill="var(--weapon-accent, #c5bb8b)" d="M44 10h9v5h-9Z"/></g>;
  }
}

const WEAPON_PALETTES: readonly CSSProperties[] = [
  {},
  { "--weapon-edge": "#647658", "--weapon-body": "#a4b59a", "--weapon-light": "#e0e6cf", "--weapon-shade": "#7a8e72", "--weapon-grip": "#927457", "--weapon-accent": "#d5b777", "--weapon-glint": "#f7edc5" },
  { "--weapon-edge": "#587886", "--weapon-body": "#9eb9c6", "--weapon-light": "#e2f0ef", "--weapon-shade": "#799aa8", "--weapon-grip": "#778e9f", "--weapon-accent": "#c7c2dd", "--weapon-glint": "#fff8da" },
  { "--weapon-edge": "#886475", "--weapon-body": "#c7a0ac", "--weapon-light": "#f2d9df", "--weapon-shade": "#aa7f92", "--weapon-grip": "#947481", "--weapon-accent": "#d3b97c", "--weapon-glint": "#fff1c8" },
  { "--weapon-edge": "#a08453", "--weapon-body": "#ddc48b", "--weapon-light": "#fff3c5", "--weapon-shade": "#bd9c62", "--weapon-grip": "#b6a07b", "--weapon-accent": "#b8b1d5", "--weapon-glint": "#fffbe4" },
] as CSSProperties[];

function WeaponOrnament({ tone }: { tone: number }) {
  if (tone === 1) return <g><path fill="#93a77f" d="M11 10h7v5h5v5h-7v-5h-5Zm48 48h7v5h-7v5h-5v-7h5Z"/><path fill="#d9c895" d="M12 11h3v3h-3Zm48 49h3v3h-3Z"/></g>;
  if (tone === 2) return <g><path fill="#b8cbd4" d="M60 5h10v3h-7v7h7v3H60v-3h-3V8h3Z"/><path fill="#e6f2eb" d="M13 60h2v5h5v2h-5v5h-2v-5H8v-2h5Z"/><path fill="#b5c8d0" d="M62 57h3v3h-3Zm-3 6h2v2h-2Z"/></g>;
  if (tone === 3) return <g><path fill="#d0a7b6" d="M10 9h5v4h4v5h-4v4h-5v-4H6v-5h4Zm48 49h7v5h5v7h-7v-5h-5Z"/><path fill="#f7d9df" d="M10 13h5v5h-5Zm49 46h3v3h-3Z"/><path fill="#d7bd85" d="M10 63h4v4h-4Zm55-30h3v3h-3Z"/></g>;
  if (tone === 4) return <g><path fill="#d7bb7b" d="M8 8h3v5h5v3h-5v5H8v-5H3v-3h5Zm53 47h3v5h5v3h-5v5h-3v-5h-5v-3h5Z"/><path fill="#eee1b6" d="M9 12h2v3H9Zm52 47h3v3h-3Z"/><path fill="#b8b1d5" d="M13 54h5v4h4v5h-4v4h-5v-4H9v-5h4Z"/><path fill="#f5eed7" d="M14 58h3v5h-3Z"/></g>;
  return null;
}

export function WeaponSprite({ id, className = "" }: { id: string; className?: string }) {
  const definition = getWeaponDefinition(id);
  const weaponId = definition?.family ?? (id === "marshmallow-hammer" ? "mace" : id === "starlight-spoon" || id === "carrot-sword" ? "sword" : id);
  const tone = definition?.tone ?? 0;
  if (definition?.comicArt) return <svg className={`adventure-weapon-sprite weapon-${weaponId} ${className}`} viewBox="0 0 80 80" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <path fill="#d4c7a94d" d="M19 71h44v3H19Z"/>
    <ComicWeaponDrawing art={definition.comicArt}/>
  </svg>;
  return <svg className={`adventure-weapon-sprite weapon-${weaponId} ${className}`} style={WEAPON_PALETTES[tone]} viewBox="0 0 80 80" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <path fill="#d4c7a94d" d="M19 71h44v3H19Z"/>
    {tone === 4 ? <path d="M16 40a24 24 0 0 1 48 0m-6 16a24 24 0 0 1-36 0" fill="none" stroke="#ded0a1" strokeWidth="1" strokeDasharray="2 4" opacity=".7"/> : null}
    <WeaponDrawing id={weaponId}/>
    <WeaponOrnament tone={tone}/>
    <path fill="#c8ae6c" d="M67 12h2v4h4v2h-4v4h-2v-4h-4v-2h4ZM10 53h2v3h3v2h-3v3h-2v-3H7v-2h3Z"/>
  </svg>;
}

export function KeyDiscoveryArt() {
  return <svg className="adventure-key-art" viewBox="0 0 400 184" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
    <rect width="400" height="184" fill="#e7ecd9"/><path fill="#f6f3e5" d="M0 118h69V97h63V81h111v14h73v18h84v71H0Z"/>
    <path stroke="#cbd5ba" strokeWidth="2" strokeDasharray="3 7" fill="none" d="M18 145c68 0 85-31 131-27m92-5c65-1 61 25 143 23"/>
    <g fill="#9aa784"><path d="M36 71h3v11h-3m-5-7h12v3H31ZM327 59h3v12h-3m-5-7h13v3h-13Z"/><rect x="95" y="47" width="4" height="4"/><rect x="305" y="119" width="4" height="4"/></g>
    <path fill="#d1b994" d="M137 132h131v8H137Z" opacity=".5"/><path fill="#d4dcbf" d="M91 126h4v10h-4m-5-6h13v3H86m225 12h4v10h-4m-5-6h13v3h-13"/>
    <g transform="translate(154 26) rotate(19 48 60)"><path fill="#8e7956" d="M22 3h35v7h10v34H57v10H43v57H31V92H20V81h11V52H19V43H9V13h13Z"/><path fill="#e2bf7c" d="M24 6h30v8h10v26H54v11H40v57h-6V89H23v-5h11V49H22V40H12V16h12Z"/><path fill="#fff0bd" d="M24 9h28v5H25v8h-8v13h-3V20h8v-6h2Zm13 45h3v48h-3Z"/><path fill="#96815b" d="M29 19h20v18H29Z"/><path fill="#edf0de" d="M33 23h12v10H33Z"/><path fill="#b88774" d="M57 44h29v23H57Z"/><path fill="#f1d8b5" d="M60 47h23v17H60Z"/><path fill="#a68b64" d="M65 52h12v2H65m0 5h8v2h-8Z"/></g>
    <g fill="#b49b61"><path d="M125 45h3v8h8v3h-8v8h-3v-8h-8v-3h8ZM277 75h3v6h6v3h-6v6h-3v-6h-6v-3h6Z"/><rect x="266" y="38" width="4" height="4"/></g>
  </svg>;
}

export function CellarArt({ locked = false }: { locked?: boolean }) {
  return <svg className={`adventure-cellar-art ${locked ? "is-locked" : ""}`} viewBox="0 0 480 242" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <rect width="480" height="242" fill="#697064"/><path fill="#7e8370" d="M0 0h480v26H0m0 17h480v22H0m0 17h480v23H0m0 17h480v22H0m0 17h480v22H0"/>
    <path stroke="#656c5d" strokeWidth="3" d="M40 0v26m80 0v17m80-43v26m80 0v17m80-43v26m80 0v17M0 65h480M70 43v22m80 17v23m80-62v22m80 17v23m80-62v22M25 122v22m80 17v22m80-61v22m80 17v22m80-61v22m80 17v22"/>
    <path fill="#4b5549" d="M146 26h188v6h18v14h13v20h9v130H107V66h9V46h13V32h17Z"/><path fill="#9a9277" d="M146 22h188v7H146m-19 7h17v10h-17m-13 13h14v11h-14m-11 20h12v14h-12m232-48h17v10h-17m16 3h14v11h-14m13 9h12v14h-12"/>
    <path fill="#aa9370" d="M0 187h480v55H0"/><path fill="#b8a17b" d="M0 193h480v13H0m0 20h480v12H0"/><path stroke="#8f7c5c" strokeWidth="2" d="M0 211h480M53 188v23m84 0v31m84-54v23m84 0v31m84-54v23"/>
    <path fill="#515a4a" d="M0 29h78v15H0m14 17h64v15H14m14 17h50v15H28m14 17h36v15H42m14 17h22v15H56"/><path fill="#b1a384" d="M0 26h82v8H0m14 24h68v8H14m14 24h54v8H28m14 24h40v8H42m14 24h26v8H56m14 24h12v8H70"/>
    <path fill="#b8a06b1f" d="M72 52h74v91H72m270-91h73v91h-73"/><path fill="#f1cc7d" opacity=".12" d="M83 66h52v62H83m270-62h51v62h-51"/>
    {[100, 370].map((x) => <g key={x} transform={`translate(${x} 39)`}><path fill="#3d473d" d="M6 0h3v20H6M0 21h18v5H0m0 27h18v5H0M0 26h3v27H0m15-27h3v27h-3"/><path fill="#c69559" d="M3 26h12v27H3Z"/><path fill="#efc778" d="M5 29h8v21H5Z"/><path fill="#fff0b6" d="M7 33h4v14H7Z"/></g>)}
    <path fill="#7c674e" d="M389 114h65v8h-65m0 35h65v8h-65m3-39h5v69h-5m49-69h5v69h-5"/><path fill="#c2ac7d" d="M399 89h13v24h-13m18-18h9v18h-9m4 10h12v33h-12"/><path fill="#9aa886" d="M434 96h12v17h-12m-32 24h13v19h-13"/><path fill="#d7c9a0" d="M400 89h12v4h-12m21 34h12v4h-12"/>
    <path fill="#333e38" d="M300 153h50v13h-10v9h-8v13h-20v-13h-8v-9h-4Z"/><path fill="#84958a" d="M294 145h62v10h-10v5h-41v-5h-11Z"/><path fill="#b8c1ad" d="M294 143h62v4h-62Z"/><path fill="#b49769" d="M319 118h5v24h-5Z"/><path fill="#7f8a7c" d="M310 112h22v10h-22Z"/>
    <path fill="#d4bf8b18" d="M160 87h104v107H160Z"/><path fill="#342f26" opacity=".18" d="M149 195h133v10H149Z"/>
    <path fill="#594e3b" d="M156 137h13v-19h89v19h13v61H156Z"/><path fill="#c49a63" d="M159 141h109v54H159Z"/><path fill="#a67b4e" d="M164 156h99v33h-99Z"/><path fill="#dfbc7b" d="M166 121h89v20h-89Zm-7 25h109v7H159m15-32h7v74h-7m73-74h7v74h-7"/><path fill="#72553c" d="M163 137h101v7H163Z"/><path fill="#e1c68a" d="M203 143h22v24h-22Z"/><path fill="#796443" d="M211 148h7v8h-7v6h-3v-6h3Z"/>
    {locked ? <g><path fill="#272f28" opacity=".5" d="M107 66h267v131H107Z"/><path fill="#e9d3a7" d="M215 97h27v10h8v38h-43v-38h8Zm7 7v15h13v-15Z"/><path fill="#8b7857" d="M224 125h10v8h-3v7h-4v-7h-3Z"/></g> : <g fill="#f4df9c"><path d="M184 82h3v8h8v3h-8v8h-3v-8h-8v-3h8ZM244 91h2v5h5v2h-5v5h-2v-5h-5v-2h5Z"/><rect x="214" y="73" width="4" height="4"/></g>}
    <path fill="#d2c29d" d="M18 190h23v6H18m407 12h29v5h-29M91 217h19v4H91"/>
  </svg>;
}

const MONSTER_TONES: Record<BossId, { shadow: string; aura: string; fire: string }> = {
  momonga: { shadow: "#292b49", aura: "#8e71c9", fire: "#ef8cff" },
  chiikawa: { shadow: "#492b45", aura: "#b66688", fire: "#ff8b91" },
  usagi: { shadow: "#493327", aura: "#c29539", fire: "#ffda62" },
  postmaster: { shadow: "#253b3a", aura: "#4f927f", fire: "#9affb9" },
  cocoa: { shadow: "#402b30", aura: "#b75e45", fire: "#ffac58" },
  hachiware: { shadow: "#223650", aura: "#579bca", fire: "#a3eeff" },
};

/** A common jaw keeps the fangs legible even at the smallest village scale. */
function MonsterFace({ defeated, fire, x = 0, y = 0 }: { defeated: boolean; fire: string; x?: number; y?: number }) {
  return <g transform={`translate(${x} ${y})`}>
    {defeated ? <g fill="#34303d"><path d="m43 62 4-4 8 8-4 4Zm0 4 8-8 4 4-8 8Zm30-4 4-4 8 8-4 4Zm0 4 8-8 4 4-8 8Z"/><path d="M55 81h18v5H55Z"/></g> : <>
      <path fill="#211f30" d="m39 55 21 6-3 12H41Zm50 0-21 6 3 12h16Z"/>
      <g className="monster-eye-fire" fill={fire}><path d="m40 51 7 7 10 5-3 5H43l-4-7Zm48 0-7 7-10 5 3 5h11l4-7Z"/><path fill="#fff5ce" d="M46 62h8v3h-8m28-3h8v3h-8Z"/></g>
      <path fill="#211e2b" d="M46 78h36v17h-5v6H51v-6h-5Z"/><path fill="#743e59" d="M55 91h18v6H55Z"/>
      <path fill="#fff3d5" d="M47 78h9v6l-4 11-5-10Zm25 0h9v7l-5 10-4-11Zm-13 0h4v5h-4m6-5h4v5h-4M56 99v-9l5 9Zm12 0 5-9v9Z"/>
      <path fill="#a2949b" d="M59 72h10l-5 5Z"/>
    </>}
  </g>;
}

function MonsterClaws({ fill = "#dbd5bf" }: { fill?: string }) {
  return <g fill={fill}><path d="m19 102-1 16 7-8 2-8Zm10 3-1 15 7-9 1-8Zm72-3 8 16-1-16h-6Zm-9 3 8 15-1-17h-6ZM42 126l-6 12h9l2-12Zm11 0-3 12h8v-12Zm17 0v12h8l-3-12Zm11 0 2 12h9l-6-12Z"/></g>;
}

function VillageMonsterBody({ bossId, defeated }: { bossId: BossId; defeated: boolean }) {
  const fire = MONSTER_TONES[bossId].fire;
  if (bossId === "momonga") return <>
    <g className="monster-wings">
      <path fill="#292b49" d="M49 51 31 29 5 17l5 22-9 19 14-3-3 23 18-6 2 24 21-17Zm30 0 18-22 26-12-5 22 9 19-14-3 3 23-18-6-2 24-21-17Z"/>
      <path fill="#6b558e" d="m43 54-15-18-15-9 6 20-9 4 13 2-4 16 16-5 2 19 12-10Zm42 0 15-18 15-9-6 20 9 4-13 2 4 16-16-5-2 19-12-10Z"/>
      <path fill="#9c82bf" d="m16 29 12 9 15 22-7-3-10-17Zm96 0-12 9-15 22 7-3 10-17Z"/>
    </g>
    <path fill="#252941" d="M84 92h17V80h-8V69h19v8h7v29h-8v17H88v8H76v-19Z"/><path fill="#7586b2" d="M99 96h10V81h-8v-6h9v8h5v20h-8v15H89v7h-8v-10h12v-11h6Z"/>
    <path fill="#252941" d="M31 25h21l5 11h14l5-11h21v26h-6v18l9 11 12 8-3 22H94v17h-9v11H70v-11H58v11H40v-11h-8v-17H17l-3-22 15-11 8-14V48h-6Z"/>
    <path fill="#687ca1" d="M36 31h13l7 13h16l7-13h13v17h-9l5 26 12 12 7 6-3 12H91l-7 19H72v-12H56v12H43l-7-19H23l-3-12 15-14 7-13-6-17Z"/>
    <path fill="#b9cce0" d="M39 33h8v13h-8m42-13h8v13h-8M47 46h34v7h8v29H78v12H50V82H39V53h8Z"/>
    <path fill="#eee9e6" d="M49 51h30v8h8v19h-8v18H49V78h-8V59h8Z"/>
    <path fill="#cad9e2" d="M48 106h32v17H48Z"/><path fill="#475a80" d="m34 79-8 16 12-7 5 18-3-27Zm60 0 8 16-12-7-5 18 3-27Z"/>
    <MonsterFace defeated={defeated} fire={fire}/><MonsterClaws/>
  </>;
  if (bossId === "usagi") return <>
    <path fill="#493327" d="M31 4h13l5 19-3 24h-9L22 29h9V18h-6Zm53 0h13l6 14h-6v11h9L91 47h-9l-3-24Z"/>
    <path fill="#dfb34c" d="M34 9h7l3 14-3 18-11-11h7V17h-4Zm53 0h7l1 8h-4v13h7L87 41l-3-18Z"/>
    <path fill="#fff0a3" d="M38 12h3v13h-3m49-13h3v13h-3Z"/>
    <path fill="#493327" d="M41 35h46v10h10v15h8v22l10 12-5 18H95v16h-8v11H69v-13H59v13H40v-11h-8v-16H17l-4-18 10-13V59h8V44h10Z"/>
    <path fill="#cfa244" d="M43 40h42v10h10v15h6v18l9 13-4 10H91l-8 19H72v-14H56v14H43l-6-19H23l-5-10 11-13V64h6V50h8Z"/>
    <path fill="#f2d77a" d="M42 47h44l5 9v35l-12 10H49L37 89V56Z"/><path fill="#fff0b7" d="M46 51h36v7h8v24h-8v16H46V82h-8V58h8Z"/>
    <path fill="#fff2a3" d="m61 35 11 1-8 10h8L59 61l3-13h-8Zm-28 56 4 7-8 10 9-3-10 20 2-15-10 3Zm61 0-4 7 8 10-9-3 10 20-2-15 10 3Z"/>
    <path fill="#a57935" d="M49 106h30v17H49Z"/><path fill="#e9bf5d" d="M56 108h16v5H56Z"/>
    <MonsterFace defeated={defeated} fire={fire}/><MonsterClaws fill="#fff2c4"/>
    <g className="monster-sparks" fill="#ffe387"><path d="m11 45 9-3-6 13h7L6 73l6-18H5Zm104 0-7-3 5 13h-7l15 18-6-18h8Z"/></g>
  </>;
  if (bossId === "chiikawa") return <>
    <path fill="#46273e" d="m38 40-15-9-5-14 7-8h9l-4 8 3 9 12 4Zm52 0 15-9 5-14-7-8h-9l4 8-3 9-12 4Z"/>
    <path fill="#d1809a" d="m36 34-10-7-3-10 4-4-1 8 8 7 10 4Zm56 0 10-7 3-10-4-4 1 8-8 7-10 4Z"/>
    <path fill="#46273e" d="m35 63-19 9-7 19 11 1-15 20 17-2-2 20 22-10 4 17 18-10 18 10 4-17 22 10-2-20 17 2-15-20 11-1-7-19-19-9Z"/>
    <path fill="#936480" d="m38 71-18 7-6 9 15 1-15 16 16-3-4 20 17-11 8 18 13-11 13 11 8-18 17 11-4-20 16 3-15-16 15-1-6-9-18-7Z"/>
    <path fill="#f0dcdf" d="M34 33h18v8h24v-8h18v21h7v31l-7 14 7 19-15-7-8 22-14-12-14 12-8-22-15 7 7-19-7-14V54h7Z"/>
    <path fill="#fff3e9" d="M38 38h10v12h32V38h10v19h7v26l-10 12 6 13-10-5-8 20-11-11-11 11-8-20-10 5 6-13-10-12V57h7Z"/>
    <path fill="#d4b4c8" d="m37 99 10 4 6 15-5-25Zm54 0-10 4-6 15 5-25Z"/>
    <MonsterFace defeated={defeated} fire={fire}/>
    <g fill="#edd8cf"><path d="m21 85-5 20 9-6 4-17Zm10 2-1 17 7-9v-9Zm76-2 5 20-9-6-4-17Zm-10 2 1 17-7-9v-9Z"/></g>
    <g className="monster-sparks"><path fill="#c76d96" d="M46 17h8v-7h8v7h8v8h-8v8h-8v-8h-8Zm25 10h7v-7h7v7h7v7h-7v7h-7v-7h-7ZM8 52h6v-6h5v6h6v6h-6v6h-5v-6H8Z"/><path fill="#ffe0ab" d="M55 19h6v5h-6m24 10h5v4h-5Z"/></g>
  </>;
  if (bossId === "postmaster") return <>
    <path fill="#233a38" d="M30 45 17 28 13 10l13 7 6 17 13 9Zm68 0 13-17 4-18-13 7-6 17-13 9Z"/><path fill="#c8c7a0" d="m21 23 3 8 13 13 5-2-12-9-3-9Zm86 0-3 8-13 13-5-2 12-9 3-9Z"/>
    <path fill="#233a38" d="M32 56h64l10 13h12l7 18-7 29h-17v14H83v8H66v-15h-5v15H43v-8H27v-14H10L3 87l7-18h12Z"/>
    <path fill="#45665c" d="M35 61h58l10 14h12l5 13-6 22H97v16H79v8H70v-17H57v17H47v-8H31v-16H14L8 88l5-13h12Z"/>
    <path fill="#719a84" d="M14 73h20v27H12l-3-12Zm80 0h20l5 15-3 12H94Z"/><path fill="#c8bb83" d="M13 75h6v20h-6m96-20h6v20h-6M35 102h58v6H35m8 13h10v8H43m32-8h10v8H75Z"/>
    <path fill="#cda47a" d="M39 43h50v12h8v27H86v13H42V82H31V55h8Z"/><path fill="#ecd5aa" d="M44 56h40v10h9v15H82v16H46V81H35V66h9Z"/>
    <path fill="#233a38" d="M31 27h66v8h10v23H21V35h10Z"/><path fill="#426f61" d="M34 31h60v8h8v11H26V39h8Z"/><path fill="#bbbd8c" d="M22 49h84v6H22M50 29h28v19H50Z"/><path fill="#eee1af" d="M53 32h22v12H53Z"/><path fill="none" stroke="#697a57" strokeWidth="2" d="m54 33 10 7 10-7"/>
    <MonsterFace defeated={defeated} fire={fire} y={2}/>
    <path fill="#bfc9a9" d="m7 81-5-14 12 8Zm13-9-3-13 12 11Zm101 9 5-14-12 8Zm-13-9 3-13-12 11Z"/>
    <path fill="#2a443f" d="M40 106h48v16H40Z"/><path fill="#b7b988" d="M44 109h40v10H44Z"/><path fill="none" stroke="#5d7561" strokeWidth="2" d="m45 110 19 7 19-7"/><MonsterClaws fill="#cbd7bd"/>
  </>;
  if (bossId === "hachiware") return <>
    <path fill="#20344d" d="M41 105 24 92l-8-19 7-20-10-13-7 5 9 10L6 75l11 27 22 20Zm46 0 17-13 8-19-7-20 10-13 7 5-9 10 9 20-11 27-22 20Z"/>
    <path fill="#76a4c7" d="m37 112-16-14-10-23 9-20-7-9 5 1 10 7-7 19 6 15 16 12Zm54 0 16-14 10-23-9-20 7-9-5 1-10 7 7 19-6 15-16 12Z"/>
    <path fill="#20344d" d="m31 13 23 20h20l23-20-2 30 9 17v25l11 11-5 18H95v14h-8v11H70v-13H58v13H41v-11h-8v-14H18l-5-18 11-11V60l9-17Z"/>
    <path fill="#5287af" d="m36 23 17 16h22l17-16-2 23 9 17v24l11 11-4 10H91l-8 18H73v-14H55v14H45l-8-18H22l-4-10 11-11V63l9-17Z"/>
    <path fill="#bbd9e8" d="m38 27 10 14H38Zm52 0L80 41h10Z"/>
    <path fill="#eff0e6" d="M61 45h6l7 13h17v26l-8 15H45l-8-15V58h17Z"/>
    <path fill="#315a85" d="M43 44h13l5 7-10 11H38v-9Zm29 0h13l5 9v9H77L67 51Z"/>
    <path fill="#d4e5e4" d="M49 104h30v23H49Z"/><path fill="#365b80" d="m34 79-9 11 11 1 6 12-1-20Zm60 0 9 11-11 1-6 12 1-20Z"/>
    <MonsterFace defeated={defeated} fire={fire}/><MonsterClaws fill="#d3f1ef"/>
    <g className="monster-sparks" fill="#9bdef1"><path d="m17 26-3-13 8 7 2-10 6 17-5 7Zm94 0 3-13-8 7-2-10-6 17 5 7ZM6 104l5-12 4 10-4 8Zm116 0-5-12-4 10 4 8Z"/></g>
  </>;
  return <>
    <path fill="#402b30" d="m36 31 7-17 10 12 11-17 11 17 10-12 7 17 16 4-5 17 15 13-15 14H25L10 65l15-13-5-17Z"/>
    <path fill="#b66245" d="m38 38 6-15 10 12 10-17 10 17 10-12 6 15 10 3-4 13 14 11-14 9H32L18 65l14-11-4-13Z"/>
    <path fill="#402b30" d="M32 59h64l8 15h15l7 21-10 23H96v12h-9v9H70v-13H58v13H41v-9h-9v-12H12L2 95l7-21h15Z"/>
    <path fill="#936044" d="M35 64h58l8 15h15l5 15-9 18H92l-8 17H74v-17H54v17H44l-8-17H16L7 94l5-15h15Z"/>
    <path fill="#3c3238" d="M7 61h28v42H7Zm86 0h28v42H93Z"/><path fill="#b7905f" d="M11 65h20v34H11Zm86 0h20v34H97Z"/>
    <path fill="#4c3d39" d="M15 69h12v10H15m-2 5h16v11H13m88-26h12v10h-12m-2 5h16v11H99Z"/><path fill="#d9b776" d="M18 72h6v4h-6m86-4h6v4h-6Z"/>
    <path fill="#402b30" d="M29 35h20v11h30V35h20v27h-7v29H81v10H47V91H36V62h-7Z"/><path fill="#ac7852" d="M34 40h10v13h40V40h10v18h-7v29H77v10H51V87H41V58h-7Z"/>
    <path fill="#e1bc8b" d="M46 58h36v11h8v17H78v14H50V86H38V69h8Z"/>
    <MonsterFace defeated={defeated} fire={fire} y={2}/>
    <path fill="#322c35" d="M43 105h42v23H43Z"/><path fill="#bd9865" d="M47 108h34v16H47Z"/><path fill="#524044" d="M51 111h8v10h-8m10-10h8v10h-8m10-10h6v10h-6Z"/>
    <path fill="#e6cf9b" d="m9 110-4-12 11 5Zm14 3-1-12 9 8Zm96-3 4-12-11 5Zm-14 3 1-12-9 8Z"/><MonsterClaws fill="#f0d6a3"/>
    <g className="monster-sparks" fill="#ffbb65"><path d="m14 46-4-16 9 8 4-10 3 18-6 8Zm100 0 4-16-9 8-4-10-3 18 6 8Z"/></g>
  </>;
}

export function MonsterSprite({ defeated = false, className = "", style, bossId = "momonga" }: { defeated?: boolean; className?: string; style?: CSSProperties; bossId?: BossId }) {
  const tone = MONSTER_TONES[bossId];
  return <svg className={`adventure-monster-sprite boss-${bossId} ${defeated ? "is-defeated" : ""} ${className}`} style={{ "--monster-aura": tone.aura, ...style } as CSSProperties} viewBox="0 0 128 144" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <g className="monster-dark-aura" fill={tone.aura} opacity={defeated ? .08 : .22}><path d="m17 108-9-22 9-15-5-18 18 8 2-22 16 9 16-22 16 22 16-9 2 22 18-8-5 18 9 15-9 22 12 15-33-2-26 18-26-18-33 2Z"/></g>
    <path fill={tone.shadow} opacity=".3" d="M24 134h80v5H24Z"/>
    <g className="monster-body"><VillageMonsterBody bossId={bossId} defeated={defeated}/></g>
    {defeated ? <g className="monster-defeat-motes" fill="#fff0b3"><path d="M17 43h3v6h6v3h-6v6h-3v-6h-6v-3h6Zm91 30h3v6h6v3h-6v6h-3v-6h-6v-3h6ZM60 12h4v4h-4m34 101h4v4h-4m-76-8h3v3h-3Z"/></g> : null}
  </svg>;
}
