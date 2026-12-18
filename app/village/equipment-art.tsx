import type { SVGProps } from "react";
import { getCosmetic, getInstrument, type BossId, type CosmeticDefinition, type InstrumentDefinition, type MaskStyle } from "@/lib/progression-catalog";
import type { Direction } from "@/lib/village";

export function CostumeEmblem({ bossId }: { bossId: BossId | null }) {
  if (!bossId) return null;
  if (bossId === "momonga") return <path d="M2 0h5v2H4v4h3v2H2V6H0V2h2Z" fill="currentColor"/>;
  if (bossId === "chiikawa") return <path d="M3 0h3v2h2v3H6v3H3V5H0V2h3Z" fill="currentColor"/>;
  if (bossId === "usagi") return <path d="M4 0h4L5 3h3L2 9l1-4H0Z" fill="currentColor"/>;
  if (bossId === "hachiware") return <path d="m5 0 1.5 3 3.5.5L7.5 6 8 9.5 5 8 2 9.5 2.5 6 0 3.5 3.5 3Z" fill="currentColor"/>;
  if (bossId === "postmaster") return <g><path d="M0 1h9v6H0Z" fill="currentColor"/><path d="m1 2 3.5 3L8 2" fill="none" stroke="#68765c" strokeWidth="1"/></g>;
  return <path d="M4 0h4v2H6v5H4V6H2v2H0V5h4Z" fill="currentColor"/>;
}

function InstrumentDrawing({ item }: { item: InstrumentDefinition }) {
  const { family, color, trim } = item;
  if (family === "electric-guitar" || family === "bass") return <g>
    <path fill="#65594d" d="M39 5h8v31h-8Z"/><path fill="#b7a083" d="M41 7h4v29h-4Z"/><path fill={trim} d="M38 3h11v11H38Z"/><path fill="#8f8470" d="M35 4h4v3h-4m10 3h7v3h-7m-10 1h4v3h-4m10 1h7v3h-7Z"/>
    {family === "bass" ? <><path fill="#62594f" d="M30 27h7v8h12v-8h6v13h4v10h-4v15h-7v5H31v-5h-8V51h-3V41h6v-7h4Z"/><path fill={color} d="M31 31h3v7h17v-7h2v12h4v6h-4v14h-7v4H33v-4h-7V49h-3v-6h6v-7h2Z"/></> : <><path fill="#62594f" d="M26 28h9v8h15v-8h7v15h6v11h-5v11h-9v5H29v-5h-9V54h-4V43h8v-7h2Z"/><path fill={color} d="M28 32h4v7h21v-7h2v13h6v7h-6v11h-8v4H31v-4h-8V52h-4v-7h8v-7h1Z"/></>}
    <path fill={trim} d="M37 39h12v21H36v-7h-6v-6h7Z"/><path fill="#6b655c" d="M37 45h12v3H37m0 7h12v3H37Z"/><path stroke="#eae2ca" strokeWidth=".7" d={family === "bass" ? "M40 12v51m2-51v51m2-51v51" : "M40 12v51m2-51v51m2-51v51m2-51v51"}/><path fill="#e5d08b" d="M51 56h3v3h-3m-3 5h3v3h-3Z"/>
  </g>;
  if (family === "drums") return <g>
    <path stroke="#796d5a" strokeWidth="2" d="M10 27v38m-5 0 5-6 5 6m48-38v38m-5 0 5-6 5 6M25 32v13m29-13v13"/><path fill="#cfb57b" d="M1 23h20v4H1m52-4h23v4H53Z"/><path fill={trim} d="M3 21h16v3H3m52-3h18v3H55Z"/><path fill="#746858" d="M18 28h18v18H18m27-18h18v18H45Z"/><path fill={color} d="M20 31h14v12H20m27-12h14v12H47Z"/><path fill={trim} d="M18 27h18v5H18m27-5h18v5H45Z"/>
    <path fill="#635c50" d="M27 41h23v4h7v19h-7v6H27v-6h-7V45h7Z"/><path fill={color} d="M28 44h21v4h5v13h-6v6H29v-6h-6V48h5Z"/><path fill={trim} d="M31 47h15v3h5v10h-6v4H32v-4h-6V50h5Z"/><path fill="#9d9d87" d="M38 53h4v6h-4Z"/><path stroke="#c9b082" strokeWidth="2" d="m27 15 16 12m7-12L36 27"/>
  </g>;
  if (family === "keyboard") return <g>
    <path stroke="#756d5c" strokeWidth="3" d="m25 47 30 23m-2-23L25 70"/><path fill="#615d53" d="M6 25h68v25H6Z"/><path fill={color} d="M8 27h64v20H8Z"/><path fill={trim} d="M11 35h58v11H11Z"/><path stroke="#b6b7a3" strokeWidth="1" d="M18 35v11m7-11v11m7-11v11m7-11v11m7-11v11m7-11v11m7-11v11"/><path fill="#5e635b" d="M16 35h4v7h-4m7-7h4v7h-4m14-7h4v7h-4m7-7h4v7h-4m7-7h4v7h-4Z"/><path fill="#d4c38b" d="M12 30h4v2h-4m7-2h4v2h-4m35-2h9v3h-9Z"/>
  </g>;
  return <g><path fill="#73695a" d="M36 33h8v32h-8Z"/><path fill={color} d="M38 35h4v27h-4Z"/><path fill="#635e54" d="M29 9h22v5h5v18h-5v5H29v-5h-5V14h5Z"/><path fill={color} d="M30 12h20v4h3v14h-5v4H31v-4h-4V16h3Z"/><path fill={trim} d="M31 13h17v3h3v10H29V16h2Z"/><path stroke="#a1a28b" strokeWidth="1" d="M29 19h22M30 23h20M34 15v12m6-12v12m6-12v12"/><path fill={trim} d="M35 36h10v5H35Z"/><path fill="#716b5d" d="M31 65h18v4H31Z"/><path d="M40 69v4h15v-7h11" fill="none" stroke="#91846d" strokeWidth="2"/><path fill="#d4c58a" d="M39 48h3v5h-3Z"/></g>;
}

export function InstrumentSprite({ id, className = "", ...props }: { id: string; className?: string } & Omit<SVGProps<SVGSVGElement>, "id">) {
  const item = getInstrument(id);
  if (!item) return null;
  return <svg {...props} className={`instrument-sprite ${className}`} viewBox="0 0 80 80" shapeRendering="crispEdges" aria-hidden="true" focusable="false"><path fill="#68664a18" d="M14 73h52v3H14Z"/><InstrumentDrawing item={item}/>{item.tier >= 2 ? <path d="M9 11h2v4h4v2h-4v4H9v-4H5v-2h4Z" fill={item.trim}/> : null}{item.tier >= 3 ? <path d="M65 48h2v5h5v2h-5v5h-2v-5h-5v-2h5Z" fill="#d6bc7e"/> : null}{item.tier === 4 ? <path d="M20 7h3v3h-3m40 3h3v3h-3m-5 53h2v2h-2Z" fill="#e2c770"/> : null}</svg>;
}

function ComicHat({ item, direction }: { item: CosmeticDefinition; direction: Direction }) {
  const back = direction === "up", left = direction === "left";
  const { color, trim, comicTheme } = item;
  return <g transform={left ? "translate(32 0) scale(-1 1)" : undefined}>
    {comicTheme === "poop" ? <><path d="M15-5h5v4h4v4h4v5h3v8H2V8h4V3h5v-4h4Z" fill="#674b37"/><path d="M16-3h3v5h4v3h4v5h2v4H4v-4h4V5h5V1h3Z" fill={color}/><path d="M13 3h10v2H13M8 8h18v2H8M5 13h23v2H5" fill={trim}/>{!back ? <><path d={direction === "down" ? "M10 9h4v4h-4m9-4h4v4h-4Z" : "M20 9h4v4h-4Z"} fill="#fff4df"/><path d={direction === "down" ? "M12 10h2v2h-2m9-2h2v2h-2Z" : "M22 10h2v2h-2Z"} fill="#493e32"/></> : null}</> : null}
    {comicTheme === "toilet" ? <><path d="M7-5h18V8h5v8H3V7h4Z" fill="#8caaa9"/><path d="M9-3h14V8H9Z" fill={color}/><path d="M10-2h12v2H10m-5 11h23v4H5Z" fill="#ffffff"/><path d="M4 7h25v3H4m2 5h21v3H6Z" fill={color}/>{back ? <path d="M11 3h10v2H11Z" fill={trim}/> : <><path d="M10 8h13v4H10Z" fill={trim}/><path d="M13 9h8v2h-8Z" fill="#8ab6ba"/><path d="M18 1h4v2h-4Z" fill="#94b9be"/></>}</> : null}
    {comicTheme === "egg" ? <><path d="M8 5h5V3h10v3h4v3h4v6h-5v2H8v-2H2V9h6Z" fill="#c4ad79"/><path d="M8 7h6V5h8v3h5v3h2v3h-5v2H9v-3H4v-2h4Z" fill={color}/><path d="M14 5h7v2h3v5h-3v2h-7v-2h-3V8h3Z" fill={trim}/><path d="M15 6h5v2h-5Z" fill="#ffe5a0"/></> : null}
    {comicTheme === "banana" ? <><path d="M15-4h6v3h3V9h-4v6H9v-4H5V7h6V0h4Z" fill="#8e7645"/><path d="M16-2h4v3h2v8h-4v4h-8v-2H7V8h6V1h3Z" fill={color}/><path d="M16-1h4v9h-3v4h-5V9h3Z" fill={trim}/><path d="M11 7H5v5H2v4h5v-3h7m6-6h5v5h5v4h-6v-3h-6Z" fill={color}/><path d="M16-5h4v3h-4Z" fill="#736a4a"/></> : null}
    {comicTheme === "cardboard" ? <><path d="M15-4h3v7h-3Z" fill="#8e7d64"/><path d="M13-5h7v3h-7Z" fill="#c9735d"/><path d="M5 2h23v14H5Z" fill="#876f4f"/><path d="M7 4h19v10H7Z" fill={color}/><path d="M15 4h3v10h-3Z" fill={trim}/><path d="M2 6h4v8H2m25-8h4v8h-4Z" fill={trim}/>{!back ? <><path d="M9 7h4v3H9m11-3h4v3h-4Z" fill="#4e5951"/><path d="M11 12h12v1H11Z" fill="#6d684e"/></> : <path d="M9 7h3v5H9m12-5h3v5h-3m-8-4h6v1h-6Z" fill="#8a7655"/>}</> : null}
    {comicTheme === "duck" ? <><path d="M11 0h5v3h6v2h4v5h3v6H4v-6h3V5h4Z" fill="#b69b58"/><path d="M12 2h2v3h7v2h3v5h3v2H6v-2h3V7h3Z" fill={color}/>{!back ? <><path d="M11 7h2v3h-2m8-3h2v3h-2Z" fill="#526050"/><path d="M11 11h11v4H11Z" fill={trim}/><path d="M13 12h7v1h-7Z" fill="#f5b95a"/></> : <path d="M12 8h9v3h-9Z" fill="#ffeaa3"/>}</> : null}
    {comicTheme === "octopus" ? <><path d="M11-2h10v2h4v4h2v7H6V4h2V0h3Z" fill="#846794"/><path d="M12 0h8v2h4v3h1v5H8V5h2V2h2Z" fill={color}/><path d="M5 9h5v6H7v3H3v-3h2m5-6h4v8h-4m8-8h4v8h-4m5-8h5v6h2v3h-4v-3h-3Z" fill={color}/><path d="M5 14h2v2H5m6-1h2v2h-2m7-1h2v2h-2m6-2h2v2h-2Z" fill={trim}/>{!back ? <><path d="M11 5h2v3h-2m7-3h2v3h-2Z" fill="#574e64"/><path d="M15 9h3v2h-3Z" fill={trim}/></> : <path d="M12 3h4v2h-4Z" fill="#d6bde4"/>}</> : null}
    {comicTheme === "office" ? <><path d="M5 9h22v6H5Z" fill={color}/><path d="M7 4h18v5H7m2-7h17v3H9m1-6h14v4H10Z" fill="#ebede2"/><path d="M7 7h15v1H7m3-4h16v1H10m2-4h9v1h-9Z" fill="#a9b9b8"/><path d="M22-2h7v9h-7m7-7h3v5h-3Z" fill={trim}/><path d="M23-1h5v2h-5Z" fill="#796451"/>{!back ? <path d="M8 11h11v2H8Z" fill="#e3ad91"/> : null}</> : null}
  </g>;
}

/** Pixel-coordinate overlays shared by the collection cards and the actual village avatar. */
export function AvatarComicCostume({ item, direction }: { item: CosmeticDefinition; direction: Direction }) {
  if (!item.comicTheme || item.slot === "hat" || item.slot === "mask") return null;
  const { slot, color, trim, comicTheme } = item;
  const back = direction === "up";
  return <g transform={direction === "left" ? "translate(32 0) scale(-1 1)" : undefined}>
    {slot === "top" ? <>
      {comicTheme === "poop" ? <><path d="M10 24h13v2h4v10H5V26h5Z" fill="#6e5039"/><path d="M11 25h11v3h4v6H7v-6h4Z" fill={color}/><path d="M8 27h17v2H8m-2 5h21v2H6Z" fill={trim}/>{back ? <path d="M12 29h9v2h-7v2h8v1H11v-3h1Z" fill={trim}/> : <><path d="M11 29h4v4h-4m7-4h4v4h-4Z" fill="#fff2d4"/><path d="M13 30h2v2h-2m7-2h2v2h-2Z" fill="#514435"/><path d="M15 34h4v1h-4Z" fill="#efc99c"/></>}</> : null}
      {comicTheme === "toilet" ? <><path d="M8 24h17v3h3v7h-5v3H10v-3H5v-7h3Z" fill="#8aa6a3"/><path d="M10 25h13v3h3v5h-5v3H12v-3H7v-5h3Z" fill={color}/>{back ? <><path d="M11 25h11v7H11Z" fill="#f9fcf2"/><path d="M18 27h3v1h-3Z" fill={trim}/></> : <><path d="M9 28h15v5H9Z" fill={trim}/><path d="M12 29h9v3h-9Z" fill="#739d9f"/><path d="M9 27h15v2H9m0 4h15v2H9Z" fill="#ffffff"/></>}</> : null}
      {comicTheme === "egg" ? <><path d="M10 24h12v2h4v9H7v-8h3Z" fill={color}/><path d="M12 28h8v2h2v4H10v-4h2Z" fill={trim}/><path d="M13 29h4v1h-4Z" fill="#ffe19a"/></> : null}
      {comicTheme === "banana" ? <><path d="M12 24h9v11H10v-9h2Z" fill={trim}/><path d="M7 25h5v7h3v5H9v-3H5v-6H3v-4h4m14 1h5v-2h3v5h-2v6h-4v3h-5v-5h3Z" fill={color}/><path d="M5 23h3v3H5m17-2h3v3h-3m-11 9h5v3h-5Z" fill="#8f7f46"/></> : null}
      {comicTheme === "cardboard" ? <><path d="M7 24h19v12H7Z" fill="#896e4b"/><path d="M9 25h15v9H9Z" fill={color}/><path d="M14 25h4v9h-4m-8-9H2v6h5m18-6h6v6h-6Z" fill={trim}/>{!back ? <><path d="M10 28h3v4h-3m10-4h3v4h-3Z" fill="#83744e"/><path d="M14 29h5v2h-5Z" fill="#b56950"/></> : <path d="M10 28h12v1H10m0 3h9v1h-9Z" fill="#826d4d"/>}</> : null}
      {comicTheme === "duck" ? <><path d="M10 24h13v2h4v8h-4v2H9v-2H6v-8h4Z" fill={color}/><path d="M11 28h11v6H11Z" fill="#fff0b7"/><path d="M4 27h5v5H4m19-5h5v5h-5Z" fill="#e4be60"/>{back ? <path d="M13 31h7v5h-7Z" fill={trim}/> : <path d="M14 28h6v2h-6Z" fill={trim}/>}</> : null}
      {comicTheme === "octopus" ? <><path d="M9 24h15v9H8v-7h1Z" fill={color}/><path d="M7 29h4v9H7v-3H4v-4h3m7 0h4v7h-4m7-9h4v7h3v3h-7Z" fill={color}/><path d="M7 34h2v2H7m8-1h2v2h-2m7-3h2v2h-2Z" fill={trim}/><path d="M12 27h8v2h-8Z" fill={trim}/></> : null}
      {comicTheme === "office" ? <><path d="M9 24h15v3h3v8H6v-8h3Z" fill={color}/>{!back ? <><path d="m10 24 6 6 7-6-3 9h-8Z" fill="#f1eee0"/><path d="M15 26h3v3h-3m0 3h3v4h-3Z" fill="#bd695d"/><path d="m16 29 3 4-3 3-2-3Z" fill="#bd695d"/><path d="M9 29h4v5H9Z" fill="#d7e7d8"/><path d="M10 30h2v1h-2Z" fill="#889b99"/></> : <><path d="M15 26h2v9h-2Z" fill="#52677e"/><path d="M9 32h4v1H9m10-1h4v1h-4Z" fill={trim}/></>}</> : null}
    </> : null}
    {slot === "bottom" ? <>
      {comicTheme === "poop" ? <><path d="M6 32h21v5h-3v3h-7v-4h-2v4H8v-3H6Z" fill={color}/><path d="M7 32h19v2H7m2 4h5v2H9m9-2h5v2h-5Z" fill={trim}/><path d="M8 39h7v1H8m10-1h7v1h-7Z" fill="#6d4b32"/></> : null}
      {comicTheme === "toilet" ? <><path d="M6 32h21v6h-3v2h-7v-4h-2v4H8v-2H6Z" fill={color}/><path d="M7 32h19v2H7m2 3h4v3H9m11-3h4v3h-4Z" fill={trim}/><path d="M14 32h5v3h-5Z" fill="#92aca4"/><path d="M15 33h3v1h-3Z" fill="#fffdf0"/></> : null}
      {comicTheme === "egg" ? <><path d="M8 32h17v7h-7v-3h-3v3H8Z" fill={color}/><path d="m8 32 3 2 3-2 3 2 3-2 5 2v-3H8Z" fill="#d6b984"/><path d="M10 36h3v2h-3m9-2h3v2h-3Z" fill={trim}/></> : null}
      {comicTheme === "banana" ? <><path d="M8 32h7v7H8m10-7h7v7h-7Z" fill={color}/><path d="M10 33h3v4h-3m10-4h3v4h-3Z" fill={trim}/><path d="M8 38h7v2H8m10-2h7v2h-7Z" fill="#8f7b46"/></> : null}
      {comicTheme === "cardboard" ? <><path d="M7 32h19v7h-9v-3h-2v3H7Z" fill={color}/><path d="M7 32h19v2H7m2 1h3v6H9m12-6h3v6h-3Z" fill={trim}/><path d="M16 34h2v3h-2Z" fill="#8c744f"/></> : null}
      {comicTheme === "duck" ? <><path d="M7 32h19v5h-3v3h-6v-4h-2v4H9v-3H7Z" fill={color}/><path d="M10 37h4v2h-4m8-2h4v2h-4Z" fill={trim}/>{back ? <path d="m12 32 4 5 6-5Z" fill="#fff0b7"/> : <path d="M12 32h9v2h-9Z" fill="#fff0b7"/>}</> : null}
      {comicTheme === "octopus" ? <><path d="M8 32h17v4H8m0-1h5v4H8v2H5v-4h3m6-2h4v5h-4m6-5h5v3h3v4h-4v-3h-4Z" fill={color}/><path d="M8 37h2v2H8m7-2h2v2h-2m8 0h2v2h-2Z" fill={trim}/></> : null}
      {comicTheme === "office" ? <><path d="M6 32h21v8H17v-5h-2v5H6Z" fill={color}/><path d="M8 33h1v6H8m3-6h1v6h-1m8-6h1v6h-1m3-6h1v6h-1Z" fill="#bcc5cd"/><path d="M7 32h19v2H7Z" fill="#4e5d6b"/><path d="M15 32h3v2h-3Z" fill={trim}/></> : null}
    </> : null}
    {slot === "shoes" ? <>
      {comicTheme === "poop" ? <><path d="M8 36h4v2h3v2h2v3H2v-3h3v-2h3m12-2h4v2h3v2h3v3H17v-3h1v-2h2Z" fill="#6b4c35"/><path d="M8 37h3v2h3v2H4v-1h3v-1h1m13-2h2v2h3v2h-7v-2h2Z" fill={color}/><path d="M4 41h11v1H4m14-1h10v1H18Z" fill={trim}/></> : null}
      {comicTheme === "toilet" ? <><path d="M5 36h9v3h2v4H2v-4h3m14-3h8v3h3v4H17v-4h2Z" fill="#89a3a1"/><path d="M6 37h7v3h2v2H3v-2h3m14-3h6v3h3v2H18v-2h2Z" fill={color}/><path d="M6 39h7v2H6m14-2h7v2h-7Z" fill={trim}/><path d="M7 39h4v1H7m14-1h4v1h-4Z" fill="#69999f"/></> : null}
      {comicTheme === "egg" ? <><path d="M6 37h8v2h2v4H3v-3h3m13-3h7v2h3v4H17v-4h2Z" fill={color}/><path d="M7 39h5v3H7m14-3h5v3h-5Z" fill={trim}/><path d="M3 42h13v1H3m14-1h12v1H17Z" fill="#d0af6c"/></> : null}
      {comicTheme === "banana" ? <><path d="M3 36h3v3h8v-2h2v5H6v-1H3m14-4h3v2h8v-3h3v5h-3v1H17Z" fill={color}/><path d="M6 39h8v1H6m14-1h8v1h-8Z" fill={trim}/><path d="M2 35h3v3H2m26-3h3v3h-3Z" fill="#8a7543"/></> : null}
      {comicTheme === "cardboard" ? <><path d="M4 37h12v6H4m13-6h12v6H17Z" fill="#8e724f"/><path d="M5 38h10v4H5m13-4h10v4H18Z" fill={color}/><path d="M8 38h3v4H8m13-4h3v4h-3Z" fill={trim}/></> : null}
      {comicTheme === "duck" ? <><path d="M8 37h6v3h2v3H2v-3h3v-2h3m11-1h6v1h3v2h3v3H17v-3h2Z" fill={trim}/><path d="M5 41h2v2H5m4-2h2v2H9m11-2h2v2h-2m4-2h2v2h-2Z" fill="#b97a34"/></> : null}
      {comicTheme === "octopus" ? <><path d="M8 37h7v5H4v-5H1v-3h5v3h2m10 0h7v-3h5v3h-3v5H18Z" fill={color}/><path d="M5 40h2v2H5m4-2h2v2H9m11-2h2v2h-2m4-2h2v2h-2Z" fill={trim}/></> : null}
      {comicTheme === "office" ? <><path d="M8 37h7v6H5v-3h3m10-3h7v3h3v3H18Z" fill="#485b71"/><path d="M6 38h3v4H6m18-4h3v4h-3Z" fill={trim}/><path d="M2 39h4v2H2m25-2h4v2h-4Z" fill="#eab65a"/><path d="M9 38h4v1H9m11-1h4v1h-4Z" fill="#b1c1cc"/></> : null}
    </> : null}
    {slot === "gloves" ? <>
      {comicTheme === "poop" ? <><path d="M4 30h4v3h3v5H1v-5h3m20-3h4v3h4v5H22v-5h2Z" fill="#6b4c35"/><path d="M5 31h2v3h3v3H2v-3h3m20-3h2v3h4v3h-8v-3h2Z" fill={color}/><path d="M2 35h8v1H2m21-1h8v1h-8Z" fill={trim}/></> : null}
      {comicTheme === "toilet" ? <><path d="M2 30h9v8H2m20-8h9v8h-9Z" fill="#93aaa4"/><path d="M3 31h7v6H3m20-6h7v6h-7Z" fill={color}/><path d="M4 31h4v3H4m20-3h4v3h-4Z" fill={trim}/><path d="M5 32h2v1H5m20-1h2v1h-2Z" fill="#698e90"/><path d="M6 35h4v5H6m17-5h4v5h-4Z" fill="#fffdf0"/></> : null}
      {comicTheme === "egg" ? <><path d="M4 32h7v5H3v-3h1m19-2h7v2h1v3h-8Z" fill={color}/><path d="M5 33h4v3H5m19-3h4v3h-4Z" fill={trim}/></> : null}
      {comicTheme === "banana" ? <><path d="M4 32h6v3h2v3H8v-2H6v3H3v-4H1v-3h3m20 0h6v-1h3v3h-2v4h-3v-2h-2v2h-4v-3h2Z" fill={color}/><path d="M5 32h3v3H5m20-3h3v3h-3Z" fill={trim}/></> : null}
      {comicTheme === "cardboard" ? <><path d="M3 32h8v2H5v3h6v2H3m20-7h8v7h-8v-2h6v-3h-6Z" fill={color}/><path d="M5 31h5v3H5m19-3h5v3h-5Z" fill={trim}/><path d="M7 35h4v1H7m16-1h4v1h-4Z" fill="#7f694a"/></> : null}
      {comicTheme === "duck" ? <><path d="M4 31h7v4H9v3H6v-1H3v-2H1v-2h3m19-2h7v2h3v2h-2v2h-3v1h-3v-3h-2Z" fill={color}/><path d="M3 33h3v1H3m2 2h3v1H5m22-3h3v1h-3m-2 2h3v1h-3Z" fill={trim}/></> : null}
      {comicTheme === "octopus" ? <><path d="M3 32h8v6H6v2H2v-3h1m20-5h8v5h1v3h-4v-2h-5Z" fill={color}/><path d="M4 33h2v2H4m3 1h2v2H7m-3 0h2v2H4m20-5h2v2h-2m3-1h2v2h-2m-2 1h2v2h-2Z" fill={trim}/></> : null}
      {comicTheme === "office" ? <><path d="M3 30h3v4h5v5H2v-5h1m24-4h3v4h1v5h-9v-5h5Z" fill="#f2d9ae"/><path d="M2 37h9v2H2m20-2h9v2h-9Z" fill={color}/><path d="M4 34h5v1H4m20-1h5v1h-5Z" fill={trim}/></> : null}
    </> : null}
  </g>;
}

function MaskFront({ style, color, trim }: { style: MaskStyle; color: string; trim: string }) {
  const eyes = <><path d="M9 17h5v5H9m9-5h5v5h-5Z" fill="#fff9e7"/><path d="M11 18h2v3h-2m9-3h2v3h-2Z" fill="#35473f"/></>;
  const face = <path d="M9 12h14v2h4v10h-4v3H9v-3H5V14h4Z" fill={color}/>;
  switch (style) {
    case "poop": return <g><path d="M15 7h5v4h4v4h4v4h2v7H3v-7h3v-4h5v-4h4Z" fill="#68472f"/><path d="M16 9h3v4h4v4h3v4h2v3H5v-3h3v-4h5v-4h3Z" fill={color}/><path d="M12 14h11v2H12M7 19h20v2H7" fill={trim}/>{eyes}<path d="M12 24h9v1h-9Z" fill="#fff1cf"/></g>;
    case "toilet": return <g><path d="M8 10h16v6h4v3h2v6h-5v3H7v-3H2v-6h2v-3h4Z" fill="#88a5a5"/><path d="M9 11h14v6H9M5 18h22v6h-4v3H9v-3H5Z" fill={color}/><path d="M8 18h16v5H8Z" fill={trim}/><path d="M9 24h14v2H9m1-12h12v2H10" fill="#ffffff"/><path d="M11 19h3v3h-3m8-3h3v3h-3Z" fill="#41696e"/><path d="M18 12h4v1h-4Z" fill="#8cb3bb"/></g>;
    case "cat": return <g><path d="M5 8h4l6 7h3l6-7h4v16h-5v3H9v-3H4V12h1Z" fill={color}/><path d="m7 10 5 5H7m17-5-5 5h5" fill={trim}/>{eyes}<path d="M10 23h12v3H10Z" fill="#fff2d6"/><path d="M14 21h5v2h-2v2h-1v-2h-2Z" fill="#a7736b"/><path d="M1 21h6v1H1m0 3h6v1H1m24-4h7v1h-7m0 2h7v1h-7Z" fill="#71614e"/></g>;
    case "dog": return <g>{face}<path d="M3 12h7v13H3m20-13h7v13h-7Z" fill="#78583f"/><path d="M8 14h7v9H8Z" fill={trim}/>{eyes}<path d="M10 22h13v5H10Z" fill="#fff0d6"/><path d="M14 21h5v3h-5Z" fill="#514335"/><path d="M15 25h4v3h-4Z" fill="#d6918f"/></g>;
    case "rabbit": return <g><path d="M3 3h6v14H3m21-14h6v14h-6Z" fill={color}/><path d="M5 5h2v10H5m21-10h2v10h-2Z" fill={trim}/>{face}{eyes}<path d="M7 23h5v2H7m13-2h5v2h-5m-11-2h5v2h-5Z" fill={trim}/><path d="M14 25h5v3h-5Z" fill="#fffdf3"/><path d="M16 25h1v3h-1Z" fill="#c8b9a2"/></g>;
    case "panda": return <g><path d="M3 9h8v9H3m19-9h8v9h-8Z" fill={trim}/>{face}<path d="M7 16h8v8H7m10-8h8v8h-8Z" fill={trim}/>{eyes}<path d="M14 22h5v2h-5m1 3h3v1h-3Z" fill="#3f4944"/></g>;
    case "fox": return <g><path d="M3 7h4l9 8 9-8h4v16l-13 6L3 23Z" fill={color}/><path d="m5 10 7 6H5m22-6-7 6h7" fill="#705143"/><path d="m4 20 12 4 12-4-3 5-9 3-9-3Z" fill={trim}/><path d="m8 18 6 1v2H9m10-2 6-1-1 3h-5Z" fill="#3e4438"/><path d="M14 23h5v3h-5Z" fill="#4c443a"/></g>;
    case "frog": return <g><path d="M5 11h9v4h5v-4h9v8h2v6h-5v3H7v-3H2v-6h3Z" fill={color}/><path d="M7 12h6v7H7m14-7h6v7h-6Z" fill="#fff6d4"/><path d="M10 14h2v4h-2m12-4h2v4h-2Z" fill="#3c5840"/><path d="M5 22h23v3H5Z" fill={trim}/><path d="M7 22h18v1H7Z" fill="#466d43"/></g>;
    case "pig": return <g><path d="m4 11 8 3h8l8-3-2 9H6Z" fill={trim}/>{face}{eyes}<path d="M11 21h11v6H11Z" fill={trim}/><path d="M13 23h2v2h-2m4-2h2v2h-2Z" fill="#a3616d"/><path d="M7 24h3v1H7m16-1h3v1h-3Z" fill="#f5b6b7"/></g>;
    case "chicken": return <g><path d="M11 10V7h4v3h2V6h4v7h3v4H10v-7Z" fill="#c96452"/>{face}{eyes}<path d="M12 22h9v2h-3v3h-3v-3h-3Z" fill={trim}/><path d="M16 25h4v4h-4Z" fill="#c96353"/></g>;
    case "alien": return <g><path d="M9 10h14v2h4v10h-4v3h-4v3h-5v-3h-4v-3H5V12h4Z" fill={color}/><path d="m7 16 7 3v4H9l-2-4m18-3-7 3v4h5l2-4" fill="#344e47"/><path d="M9 17h3v2H9m12-2h3v2h-3Z" fill={trim}/><path d="M14 25h5v1h-5Z" fill="#4c775a"/></g>;
    case "robot": return <g><path d="M15 7h2v6h-2m-3-7h8v3h-8Z" fill={trim}/><path d="M3 13h26v14H3m-2-9h3v6H1m28-6h3v6h-3Z" fill="#697e7d"/><path d="M5 14h22v11H5Z" fill={color}/><path d="M7 16h8v5H7m10-5h8v5h-8Z" fill="#435a5a"/><path d="M9 17h4v2H9m10-2h4v2h-4Z" fill={trim}/><path d="M10 23h13v2H10Z" fill="#f6e7bf"/><path d="M13 23v2m4-2v2m3-2v2" stroke="#6e807b" strokeWidth="1"/></g>;
    case "skull": return <g><path d="M8 11h17v3h3v9h-5v5H10v-5H5v-9h3Z" fill={color}/><path d="M8 16h7v6H8m10-6h7v6h-7m-11 1h4v2h-4Z" fill={trim}/><path d="M12 25v3m4-3v3m4-3v3" stroke="#a8aa98" strokeWidth="1"/></g>;
    case "hockey": return <g><path d="M10 11h13v2h3v10h-3v5H10v-5H6V14h4Z" fill={color}/><path d="M8 17h7v4H8m10-4h6v4h-6Z" fill="#54584f"/><path d="m14 14 3 2 3-2m-11 9 4 2m8-2-3 2" fill="none" stroke={trim} strokeWidth="1.5"/><path d="M12 23h1v1h-1m3-1h1v1h-1m3-1h1v1h-1m-6 2h1v1h-1m3-1h1v1h-1m3-1h1v1h-1Z" fill="#a2a394"/></g>;
    case "superhero": return <g><path d="m3 15 8-2 5 4 5-4 8 2v7l-8 2-5-3-5 3-8-2Z" fill={color}/><path d="m7 17 6 1v3H8m11-3 6-1-1 4h-5Z" fill="#fff3cf"/><path d="M10 18h2v2h-2m10-2h2v2h-2Z" fill="#425447"/><path d="m14 18 2 4 2-4Z" fill={trim}/><path d="M1 18h3v2H1m27-2h4v2h-4Z" fill={trim}/></g>;
    case "moustache": return <g><path d="M14 18h5v5h-5Z" fill={trim}/><path d="M7 21h7l2 2 3-2h7v-3h3v6h-3v3h-6l-4-2-4 2H6v-3H3v-6h3v3Z" fill={color}/><path d="M8 22h5v1H8m12-1h5v1h-5Z" fill="#897258"/></g>;
    case "sunglasses": return <g><path d="M2 15h13v2h3v-2h13v7h-3v2h-8v-2h-2v-3h-3v3h-2v2H5v-2H2Z" fill={color}/><path d="M5 17h7v4H5m16-4h7v4h-7Z" fill={trim}/><path d="m6 17 4 0-4 3m16-3h4l-4 3" fill="#e2f4e9"/></g>;
    case "tv": return <g><path d="m9 7 6 5 7-5" fill="none" stroke="#66695b" strokeWidth="2"/><path d="M2 11h29v17H2Z" fill="#665c4b"/><path d="M4 13h25v13H4Z" fill={color}/><path d="M5 14h19v10H5Z" fill="#425553"/><path d="M8 17h3v3H8m9-3h3v3h-3m-8 3h6v1h-6Z" fill={trim}/><path d="M26 16h2v2h-2m0 3h2v2h-2Z" fill="#eedda5"/></g>;
    case "watermelon": return <g><path d="M2 14h29v6h-3v4h-4v4H9v-4H5v-4H2Z" fill={trim}/><path d="M3 14h27v5h-3v4h-4v3H10v-3H6v-4H3Z" fill="#eef0bb"/><path d="M4 14h25v5h-4v3h-3v2H11v-2H8v-3H4Z" fill={color}/><path d="M7 15h1v2H7m5-2h1v2h-1m6-2h1v2h-1m5-2h1v2h-1m-13 2h2v3h-2m8-3h2v3h-2Z" fill="#454f39"/><path d="M14 22h5v1h-5Z" fill="#ffe4c8"/></g>;
    case "sunflower": return <g><path d="M13 8h7v5h4V9h5v6h-3v3h6v6h-6v3h3v5h-6v-3h-4v5h-6v-5H9v3H3v-5h4v-3H0v-6h6v-3H3V9h6v4h4Z" fill={color}/><path d="M9 13h14v3h4v9h-4v4H9v-4H5v-9h4Z" fill={trim}/>{eyes}<path d="M11 25h11v1H11m-4-3h3v2H7m16-2h3v2h-3Z" fill="#e7bd73"/></g>;
  }
}

function MaskProfile({ style, color, trim }: { style: MaskStyle; color: string; trim: string }) {
  const eye = <><path d="M22 17h5v5h-5Z" fill="#fff9e6"/><path d="M25 18h2v3h-2Z" fill="#3c4a3e"/></>;
  if (["cat", "dog", "rabbit", "panda", "fox"].includes(style)) return <g>
    {style === "rabbit" ? <><path d="M26 3h6v14h-6Z" fill={color}/><path d="M28 5h2v9h-2Z" fill={trim}/></> : style === "dog" ? <path d="M15 12h7v14h-7Z" fill="#78583f"/> : style === "panda" ? <path d="M15 10h8v8h-8Z" fill={trim}/> : <><path d="m16 8 10 8H16Z" fill={color}/><path d="m18 11 5 4h-5Z" fill={trim}/></>}
    <path d="M19 14h8v3h2v5h3v3h-6v2h-9V17h2Z" fill={color}/>
    {style === "panda" ? <path d="M21 16h7v8h-7Z" fill={trim}/> : null}{eye}
    <path d="M25 23h7v3h-7Z" fill={style === "fox" || style === "dog" ? "#fff0d3" : trim}/><path d="M29 22h3v2h-3Z" fill="#76594d"/>
    {style === "cat" ? <path d="M28 25h5v1h-5m0-5h5v1h-5Z" fill="#74654d"/> : style === "dog" ? <path d="M27 26h3v2h-3Z" fill="#d58f88"/> : null}
  </g>;
  switch (style) {
    case "poop": return <g><path d="M21 9h4v5h3v5h3v7H17V15h4Z" fill={color}/><path d="M18 16h10v2H18m-1 6h13v2H17Z" fill={trim}/>{eye}<path d="M25 25h5v1h-5Z" fill="#fff0ca"/></g>;
    case "toilet": return <g><path d="M17 11h8v8h7v6h-5v3h-8v-4h-3v-8h1Z" fill="#8da9aa"/><path d="M18 12h6v7h7v4h-5v4h-6v-4h-3v-6h1Z" fill={color}/><path d="M23 20h8v2h-8Z" fill={trim}/><path d="M20 14h3v1h-3Z" fill="#82b2bb"/></g>;
    case "frog": return <g><path d="M21 11h7v8h4v6h-5v2H17V16h4Z" fill={color}/><path d="M22 12h5v7h-5Z" fill="#fff6d7"/><path d="M25 14h2v4h-2Z" fill="#3a5a3e"/><path d="M21 23h11v2H21Z" fill={trim}/></g>;
    case "pig": return <g><path d="m17 11 9 3v4h3v3h4v5h-7v2h-9Z" fill={color}/><path d="m18 12 5 3h-5m8 6h7v5h-7" fill={trim}/>{eye}<path d="M30 22h2v2h-2Z" fill="#9d5b69"/></g>;
    case "chicken": return <g><path d="M20 10V7h3v4h3v7H16v-8Z" fill="#c96650"/><path d="M18 13h9v4h2v8h-4v3h-8V17h1Z" fill={color}/>{eye}<path d="m27 21 6 2-6 3Z" fill={trim}/><path d="M24 25h4v4h-4Z" fill="#c96650"/></g>;
    case "alien": return <g><path d="M18 11h8v3h3v9h-4v5h-5v-4h-3V14h1Z" fill={color}/><path d="m23 16 6-1v6l-6 2Z" fill="#354c43"/><path d="M25 16h3v2h-3Z" fill={trim}/><path d="M24 25h3v1h-3Z" fill="#4e7759"/></g>;
    case "robot": return <g><path d="M15 13h15v14H15m-3-9h3v6h-3Z" fill="#647c79"/><path d="M18 14h11v11H18Z" fill={color}/><path d="M22 17h8v4h-8Z" fill="#405856"/><path d="M25 18h4v2h-4m-7 5h10v2H18Z" fill={trim}/><path d="M20 23v2m4-2v2m3-2v2" stroke="#7d8d84" strokeWidth="1"/></g>;
    case "skull": return <g><path d="M18 12h9v3h3v8h-4v5h-9V15h1Z" fill={color}/><path d="M22 17h8v5h-8m5 1h3v2h-3Z" fill={trim}/><path d="M20 25v3m3-3v3" stroke="#969f91" strokeWidth="1"/></g>;
    case "hockey": return <g><path d="M19 12h8v3h3v9h-4v4h-8V15h1Z" fill={color}/><path d="M22 17h8v4h-8Z" fill="#53594e"/><path d="m21 23 5 2m-4-11 4 1" stroke={trim} strokeWidth="1.5"/><path d="M20 25h1v1h-1m3-1h1v1h-1m3-1h1v1h-1Z" fill="#9b9f8d"/></g>;
    case "superhero": return <g><path d="m16 15 7-2 8 3v7l-8 2-7-4Z" fill={color}/><path d="m22 18 7-1-1 4h-6Z" fill="#fff0ca"/><path d="M26 18h2v2h-2Z" fill="#3e4c40"/><path d="M12 17h5v2h-5Z" fill={trim}/></g>;
    case "moustache": return <g><path d="M26 18h6v5h-6Z" fill={trim}/><path d="M22 22h7v2h4v-3h2v5h-5v2h-7v-3h-4v-4h3Z" fill={color}/></g>;
    case "sunglasses": return <g><path d="M13 16h9v-1h10v8h-3v2h-8v-7h-8Z" fill={color}/><path d="M23 17h7v5h-7Z" fill={trim}/><path d="m24 17 4 0-4 3Z" fill="#e6f4e4"/></g>;
    case "tv": return <g><path d="M14 12h18v16H14Z" fill="#665d4a"/><path d="M15 13h6v13h-6Z" fill={color}/><path d="M23 14h7v11h-7Z" fill="#405753"/><path d="M27 17h2v3h-2m-3 3h5v1h-5Z" fill={trim}/><path d="M17 16h2v7h-2Z" fill="#877455"/></g>;
    case "watermelon": return <g><path d="M17 14h15v8h-4v6h-8v-4h-3Z" fill={trim}/><path d="M18 14h13v7h-4v5h-6v-3h-3Z" fill="#f1eebe"/><path d="M19 14h12v6h-5v4h-4v-3h-3Z" fill={color}/><path d="M21 15h1v2h-1m4 1h2v3h-2m3-4h1v2h-1Z" fill="#43533c"/></g>;
    case "sunflower": return <g><path d="M23 8h6v6h4v6h-3v4h3v6h-6v4h-6v-5h-4v-6h3v-4h-3v-6h6Z" fill={color}/><path d="M22 14h7v3h2v9h-4v3h-7V17h2Z" fill={trim}/>{eye}<path d="M25 25h5v1h-5Z" fill="#eac578"/></g>;
  }
}

/** A separate face layer: its rear shows only the fastening, never a second face. */
export function AvatarMask({ item, direction }: { item: CosmeticDefinition; direction: Direction }) {
  if (item.slot !== "mask" || !item.maskStyle) return null;
  const { color, trim, maskStyle: style } = item;
  if (direction === "up") return <g data-mask-style={style} data-mask-part="back">
    <path d="M5 18h22v2H5Z" fill="#81715b"/><path d="M13 17h7v4h-7Z" fill={trim}/><path d="M15 18h3v2h-3Z" fill="#796d58"/>
    <path d="M4 16h2v8H4m22-8h2v8h-2Z" fill={color}/>
    {style === "rabbit" ? <><path d="M3 4h5v12H3m22-12h5v12h-5Z" fill={color}/><path d="M4 5h2v8H4m22-8h2v8h-2Z" fill={trim}/></> : style === "cat" || style === "fox" ? <path d="m4 10 8 5H4m24-5-8 5h8Z" fill={color}/> : style === "dog" ? <path d="M3 13h4v13H3m23-13h4v13h-4Z" fill="#78583f"/> : style === "panda" ? <path d="M3 10h5v7H3m21-7h5v7h-5Z" fill={trim}/> : style === "sunflower" ? <path d="M1 13h5v5H1m-1 4h5v5H0m26-14h5v5h-5m1 4h5v5h-5Z" fill={color}/> : style === "tv" || style === "robot" ? <path d="M2 14h3v13H2m25-13h3v13h-3Z" fill={trim}/> : null}
  </g>;
  return <g data-mask-style={style} data-mask-part={direction === "down" ? "front" : "profile"} transform={direction === "left" ? "translate(32 0) scale(-1 1)" : undefined}>
    {direction === "down" ? <MaskFront style={style} color={color} trim={trim}/> : <><path d="M5 18h14v2H5Z" fill="#8b785e"/><MaskProfile style={style} color={color} trim={trim}/></>}
  </g>;
}

export function AvatarHat({ item, direction }: { item: CosmeticDefinition; direction: Direction }) {
  if (item.comicTheme) return <ComicHat item={item} direction={direction}/>;
  const back = direction === "up";
  return <g transform={direction === "left" ? "translate(32 0) scale(-1 1)" : undefined}>
    {item.bossId === "usagi" ? <><path fill={item.color} d="M8 0h5v11H8m12-11h5v11h-5Z"/><path fill={item.trim} d="M9 2h2v7H9m12-7h2v7h-2Z"/></> : item.bossId === "momonga" ? <path fill={item.color} d="M5 4h7v7H5m16-7h7v7h-7Z"/> : item.bossId === "chiikawa" ? <><path fill={item.color} d="M6 5h7v6H6m14-6h7v6h-7Z"/><path fill={item.trim} d="M8 6h3v3H8m14-3h3v3h-3Z"/></> : null}
    <path d="M9 6h14v2h3v7H6V8h3Z" fill={item.color}/><path d="M5 12h22v4H5Z" fill={item.trim}/>
    {item.bossId === "hachiware" ? <><path d="M5 10V1l8 7m6 0 8-7v9" fill={item.color} stroke="#557891" strokeWidth="1"/><path d="m8 3 3 5H8m13 0 3-5v5" fill={item.trim}/><path d="m16 5-7 10h14Z" fill={item.trim}/></> : null}
    {item.bossId === "postmaster" ? <path d="M12 15h17v2H12Z" fill="#547266"/> : item.bossId === "cocoa" ? <><path d="M4 9h3v11H4m21-11h3v11h-3Z" fill="#695044"/><path d="M3 12h5v7H3m22-7h5v7h-5Z" fill={item.trim}/></> : null}
    {!back ? <g transform="translate(13 7) scale(.65)" color={item.trim}><CostumeEmblem bossId={item.bossId}/></g> : null}
  </g>;
}

export function CosmeticSprite({ id, className = "" }: { id: string; className?: string }) {
  const item = getCosmetic(id);
  if (!item) return null;
  const { slot, color, trim } = item;
  if (slot === "mask") return <svg className={`cosmetic-sprite ${className}`} viewBox="0 0 80 80" shapeRendering="crispEdges" aria-hidden="true" focusable="false"><path fill="#6a684719" d="M14 70h52v3H14Z"/><svg x="5" y="7" width="70" height="60" viewBox="-1 2 35 33" overflow="visible"><AvatarMask item={item} direction="down"/></svg></svg>;
  if (item.comicTheme) {
    const crop = { hat: "0 -7 32 26", top: "0 21 32 20", bottom: "4 29 24 15", shoes: "0 31 32 16", gloves: "0 26 32 17" }[slot];
    return <svg className={`cosmetic-sprite ${className}`} viewBox="0 0 80 80" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path fill="#6a684719" d="M14 69h52v4H14Z"/>
      <svg x="3" y="5" width="74" height="62" viewBox={crop} overflow="visible">
        {slot === "hat" ? <AvatarHat item={item} direction="down"/> : <AvatarComicCostume item={item} direction="down"/>}
      </svg>
    </svg>;
  }
  return <svg className={`cosmetic-sprite ${className}`} viewBox="0 0 80 80" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <path fill="#6a684719" d="M16 69h48v4H16Z"/>
    {slot === "hat" ? <g transform="translate(8 7) scale(2)"><AvatarHat item={item} direction="down"/></g> : slot === "top" ? <g><path fill="#665f51" d="M27 16h27v6h9v8h7v22H57v14H23V52H10V30h7v-8h10Z"/><path fill={color} d="M28 19h24v6h9v8h6v16H54v14H26V49H13V33h7v-8h8Z"/><path fill={trim} d="M29 17h22v6h-8v37h-5V23h-9ZM13 45h13v5H13m41-5h13v5H54Z"/><g transform="translate(45 30)" color={trim}><CostumeEmblem bossId={item.bossId}/></g></g> : slot === "bottom" ? <g><path fill="#655f52" d="M20 16h40v50H43V43h-6v23H20Z"/><path fill={color} d="M23 19h34v44H46V40H34v23H23Z"/><path fill={trim} d="M23 20h34v6H23m0 32h11v5H23m23-5h11v5H46Z"/><path stroke="#655f5240" strokeWidth="2" d="M29 31v22m22-22v22"/><path fill="#d5be83" d="M37 22h6v5h-6Z"/></g> : slot === "shoes" ? <g><path fill="#685c4d" d="M13 27h20v18h4v19H8V47h5Zm34 0h20v20h5v17H43V45h4Z"/><path fill={color} d="M16 30h14v18h4v13H11V49h5Zm34 0h14v20h5v11H46V48h4Z"/><path fill={trim} d="M13 28h20v7H13m34-7h20v7H47M11 57h23v5H11m35-5h23v5H46Z"/><path fill="#eee5c9" d="M17 41h12v3H17m34-3h12v3H51Z"/></g> : <g><path fill="#6d6151" d="M15 23h17v14h6v22h-5v8H12v-8H7V38h8Zm33 0h17v15h8v21h-5v8H47v-8h-5V37h6Z"/><path fill={color} d="M17 26h12v14h6v17h-5v7H15v-7h-5V41h7Zm34 0h11v15h8v16h-5v7H50v-7h-5V40h6Z"/><path fill={trim} d="M13 59h20v6H13m34-6h20v6H47Z"/></g>}
  </svg>;
}

export function ShopKeySprite() {
  return <svg className="equipment-shop-key" viewBox="0 0 48 48" shapeRendering="crispEdges" aria-hidden="true" focusable="false"><path fill="#887c4d" d="M12 4h14v5h5v13h-5v5h-6v15h-6V31H9v-5h5v-3H8V9h4Z"/><path fill="#dfc77d" d="M13 7h11v5h4v8h-5v5h-6v14h-1V29h-5v-1h5v-7h-5V11h2Z"/><path fill="#fff0b6" d="M13 8h9v3h-8v6h-3v-6h2m5 20h2v9h-2Z"/><path fill="#899578" d="M15 12h7v7h-7Z"/><path fill="#f7f0d6" d="M17 14h3v3h-3Z"/><path fill="#6f8970" d="M25 25h16v13H25Z"/><path fill="#e8e8bd" d="M32 27h6v2h-4v5h-2v2h-4v-4h4Z"/><path fill="#e8d59a" d="M36 3h2v4h4v2h-4v4h-2V9h-4V7h4m-2 34h2v3h3v2h-3v3h-2v-3h-3v-2h3Z"/></svg>;
}

export function ShopUnlockArt({ unlocked = false }: { unlocked?: boolean }) {
  return <svg className="equipment-unlock-art" viewBox="0 0 380 176" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <path fill="#e3e8d3" d="M0 0h380v176H0Z"/><path fill="#edf0df" d="M0 114h380v62H0Z"/><path fill="#d4dcbf" d="M42 151h293v5H42Z"/>
    <path fill="#d0b284" d="M98 58h182v90H98Z"/><path fill="#f3e3bf" d="M105 62h168v81H105Z"/><path fill="#55775f" d="M81 56 102 20h174l25 36v13H81Z"/><path fill="#dbe0bf" d="M102 20h20v49h-20m27-49h20v49h-20m27-49h20v49h-20m27-49h20v49h-20Z"/><path fill="#f5f0d9" d="M97 17h183v6H97Z"/><path fill="#43634c" d="M80 65h222v7H80Z"/>
    <path fill="#b99765" d="M143 5h91v22h-91Z"/><path fill="#f4e6c4" d="M147 9h83v14h-83Z"/><path fill="#71875d" d="M180 12h14v3h-9v8h-5v2h-5v-5h5m15-8h7v3h-7Z"/>
    <path fill="#aa8e66" d="M116 81h41v44h-41m65-46h70v64h-70Z"/><path fill="#d4c596" d="M119 84h35v38h-35Z"/><path fill="#8fa489" d="M184 82h64v58h-64Z"/>
    <path fill="#b9c5a2" d="M191 87h48v3h-48m0 8h48v3h-48m0 8h48v3h-48m0 8h48v3h-48m0 8h48v3h-48Z"/>
    <path fill="#9b7c55" d="M130 88h5v24h-5m-8-12h21v17h-21Z"/><path fill="#ecd59e" d="M131 88h3v22h-3m-6-4h15v7h-15Z"/>
    {unlocked ? <><path fill="#f9e4a2" d="M187 83h58v58h-58Z"/><path fill="#b5c4a1" d="M183 82h8v60h-8Z"/><path fill="#e0c481" d="M205 91h3v7h7v3h-7v7h-3v-7h-7v-3h7m21 17h2v5h5v2h-5v5h-2v-5h-5v-2h5Z"/></> : <><path fill="#b39560" d="M207 103h18v8h6v22h-30v-22h6Zm5 4v7h8v-7Z"/><path fill="#e8cf8c" d="M204 114h24v16h-24Z"/><path fill="#8c8055" d="M213 117h7v5h-2v5h-3v-5h-2Z"/></>}
    <path fill="#c1cbb0" d="M40 132h28v17H40m273-12h28v13h-28Z"/><path fill="#94ac84" d="M44 124h6v13h-6m7-20h6v20h-6m7-10h6v10h-6m253-12h7v18h-7m9-12h6v12h-6Z"/>
    <path fill="#d9c995" d="M78 88h3v7h7v3h-7v7h-3v-7h-7v-3h7m226-58h3v5h5v3h-5v5h-3v-5h-5v-3h5Z"/>
    <path fill="#b4bd9a" d="M296 92h13v4h-8v15h-5v3h-6v-6h6m28 7h8v3h-5v8h-3v2h-4v-4h4Z"/>
    {!unlocked ? <svg x="62" y="106" width="46" height="46" viewBox="0 0 48 48"><ShopKeySprite/></svg> : null}
  </svg>;
}
