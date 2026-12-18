import type { Direction } from "@/lib/village";
import type { NpcId } from "@/lib/village-npcs";

const SWEET_COLORS = ["#75462f", "#d98b9c", "#ba864e", "#77b6a4", "#f4e6bc", "#af8fb7"] as const;

function WrappedCandy({ x, y, color = "#d98b9c", rotate = 0, scale = 1 }: { x: number; y: number; color?: string; rotate?: number; scale?: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`}>
    <path d="M-18-7-8-3v6l-10 4v-5h-3v-4h3Zm36 0L8-3v6l10 4v-5h3v-4h-3Z" fill={color}/>
    <path d="M-7-8H7v2h3V6H7v2H-7V6h-3V-6h3Z" fill={color}/>
    <path d="M-3-7h4V7h-4M-7-4h2v8h-2Z" fill="#fff4d5" opacity=".75"/>
    <path d="M-18-5h2v9h-2m34-9h2v9h-2" fill="#fff8e1" opacity=".45"/>
  </g>;
}

function SweetTree({ x, y, mint = false }: { x: number; y: number; mint?: boolean }) {
  return <g transform={`translate(${x} ${y})`}>
    <ellipse cx="16" cy="30" rx="19" ry="4" fill="#81574722"/>
    <path d="M13 11h6v20h-6Z" fill="#c99a5d"/><path d="M13 19h3v11h-3" fill="#f0d29b"/>
    <path d="M7-5h18v3h5v5h3v14h-3v5h-5v3H7v-3H2v-5H-1V3h3v-5h5Z" fill={mint ? "#65a791" : "#cb8296"}/>
    <path d="M8-3h16v3h5v5h2v10h-3v5h-5v3H9v-3H4v-5H1V5h3V0h4Z" fill={mint ? "#a8d9bd" : "#f1bec5"}/>
    <path d="M10 2h12v3h4v9h-4v4H11v-3H7V7h4v4h4V7h7V5H10Z" fill={mint ? "#eff2ce" : "#fff1d4"}/>
    <path d="M5 1h3v3H5m19 14h3v3h-3" fill="#fff8e9"/>
    <path d="M12 25h8v3h-8Z" fill="#765241"/>
  </g>;
}

function BiscuitStick({ x, y, height = 92, strawberry = false, rotate = 0 }: { x: number; y: number; height?: number; strawberry?: boolean; rotate?: number }) {
  return <g transform={`translate(${x} ${y}) rotate(${rotate})`}>
    <path d={`M2 0h8v3h2v${height - 6}h-2v3H2v-3H0V3h2Z`} fill="#b47e46"/>
    <path d={`M3 3h5v${height - 6}H3Z`} fill="#e1b779"/>
    <path d={`M2 0h8v3h2v${height - 30}h-3v3H6v-3H0V3h2Z`} fill={strawberry ? "#bd6a80" : "#5d392d"}/>
    <path d={`M3 3h5v${height - 30}H3Z`} fill={strawberry ? "#e6a5b4" : "#8a5940"}/>
    {Array.from({ length: Math.max(1, Math.floor((height - 34) / 14)) }, (_, i) => <path key={i} d={`M4 ${8 + i * 14}h3v3H4`} fill={strawberry ? "#fff2d3" : "#d4aa70"}/>)}
  </g>;
}

/** Decorative overlay only. Coordinates match WinterGround's 24 × 16 tile map. */
export function PeperoVillageDecor() {
  return <svg className="pepero-village-decor" viewBox="0 0 768 512" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
    <defs>
      <pattern id="pepero-wafer-edge" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#d1a66d"/><path d="M0 1h16M1 0v16" stroke="#eac796" strokeWidth="2"/><path d="M0 14h16M14 0v16" stroke="#b98855"/></pattern>
      <pattern id="pepero-road-sprinkles" width="80" height="72" patternUnits="userSpaceOnUse"><path d="M8 12h7v2H8m46 41h3v6h-3" fill="#cc8c9a" opacity=".5"/><path d="M28 45h6v2h-6m39-33h2v5h-2" fill="#76a895" opacity=".5"/><path d="M12 64h4v3h-4m30-44h3v3h-3" fill="#ab815b" opacity=".35"/></pattern>
    </defs>
    {/* Wafer paving is cosmetic: every walkable tile and entrance stays clear. */}
    <path d="M0 251h768v74H0M349 0h70v512h-70Z" fill="url(#pepero-road-sprinkles)"/>
    <path d="M0 250h349m70 0h349M0 326h349m70 0h349M348 0v250m0 76v186M420 0v250m0 76v186" fill="none" stroke="#e3c8ad" strokeWidth="4" strokeDasharray="9 5"/>
    <path d="M8 8h752v496H8Z" fill="none" stroke="#c38d77" strokeWidth="6"/>
    <path d="M15 14h738M15 498h738" fill="none" stroke="#ffecd1" strokeWidth="4"/>
    {Array.from({ length: 23 }, (_, i) => <g key={i}>
      <path d={`M${20 + i * 32} 3h5v18h-5m0 469h5v20h-5`} fill={i % 3 === 0 ? "#c88191" : "#8c5b44"}/>
      <path d={`M${20 + i * 32} 3h5v4h-5m0 487h5v4h-5`} fill="#f9dfb3"/>
    </g>)}
    {/* A tiny chocolate-dipped biscuit arch welcomes the day. */}
    <g transform="translate(316 19)">
      <BiscuitStick x={-9} y={0} height={65}/><BiscuitStick x={129} y={0} height={65} strawberry/>
      <path d="M-7 5h146v4H-7Z" fill="#a56e5c"/>
      <path d="M12 0h109v5h6v24h-6v5H12v-5H6V5h6Z" fill="#694638"/>
      <path d="M14 3h105v3h5v20h-5v4H14v-4H9V6h5Z" fill="#f7e3bf"/>
      <path d="M19 8h13v2H19m80-2h13v2H99" fill="#cb8d96"/>
      <text x="67" y="17" textAnchor="middle" fontFamily="Georgia, serif" fontSize="11" fontWeight="700" letterSpacing="1.8" fill="#744939">SWEET 11.11</text>
      <text x="67" y="26" textAnchor="middle" fontFamily="sans-serif" fontSize="5" letterSpacing="1.3" fill="#b38169">A LITTLE TREAT FOR YOU</text>
      <WrappedCandy x={-3} y={42} scale={.6}/><WrappedCandy x={135} y={42} color="#91bca4" scale={.6}/>
    </g>
    {/* Existing post office receives chocolate roof tiles and strawberry icing. */}
    <g transform="translate(64 32)">
      <path d="M2 41 12 19h10V8h148v11h10l10 22Z" fill="#68432f"/>
      <path d="M24 10h144v7H24M16 22h160v7H16M8 33h176v6H8" fill="#986444"/>
      <path d="M49 10v29m46-29v29m46-29v29M16 22h160M8 33h176" stroke="#5b382c" strokeWidth="2"/>
      <path d="M22 5h148v12h10v8h-14v-5h-12v5h-10v-5h-19v6h-10v-6H98v4H86v-4H68v6H57v-6H40v4H30v-4H12v-3h10Z" fill="#e7a2b0"/>
      <path d="M24 5h144v4H24" fill="#ffe4d6"/>
      <path d="M1 39h190v8H1Z" fill="#714638"/><path d="M3 40h186v3H3" fill="#d8949f"/>
      {[32, 54, 77, 101, 126, 151].map((x, i) => <rect key={x} x={x} y={i % 2 ? 12 : 15} width="4" height="3" fill={i % 2 ? "#fff2ce" : "#bd4e70"}/>)}
      <g transform="translate(84 25)"><rect width="24" height="14" fill="#f4d7ae"/><path d="m0 0 12 8L24 0M0 14l8-6m16 6-8-6" stroke="#b5806a" strokeWidth="2" fill="none"/><path d="M10 4h3v1h2v3h-2v2h-2V8H9V5h1Z" fill="#ca778b"/></g>
      <WrappedCandy x={16} y={62} color="#9abca4" scale={.44}/><WrappedCandy x={176} y={62} scale={.44}/>
    </g>
    {/* Bunting makes the residents' northeast garden feel like a sweet market. */}
    <g>
      <path d="M470 32q124 42 264 0" fill="none" stroke="#a98369" strokeWidth="2"/>
      {[486, 513, 540, 567, 594, 621, 648, 675, 702, 729].map((x, i) => <path key={x} d={`M${x - 5} ${38 + Math.round(14 * Math.sin((i + .5) / 10 * Math.PI))}h12l-6 13Z`} fill={SWEET_COLORS[(i + 1) % 6]}/>)}
      <path d="M468 24h5v34h-5m264-34h5v34h-5" fill="#bb8a58"/><path d="M466 24h9v6h-9m264-6h9v6h-9" fill="#9f6b51"/>
    </g>
    {[[96, 256], [128, 256], [608, 256], [640, 256], [224, 352], [512, 352]].map(([x, y], i) => <SweetTree key={`${x}-${y}`} x={x} y={y} mint={i % 2 === 1}/>)}
    {/* Edge decorations leave the centre and the NPC walking loops open. */}
    <BiscuitStick x={41} y={174} height={63} rotate={-8}/><BiscuitStick x={61} y={180} height={58} strawberry rotate={10}/>
    <BiscuitStick x={711} y={363} height={68} strawberry rotate={-7}/><BiscuitStick x={730} y={373} height={57} rotate={9}/>
    <WrappedCandy x={115} y={193} color="#8db9a6" rotate={-15} scale={.75}/>
    <WrappedCandy x={278} y={223} rotate={16} scale={.65}/>
    <WrappedCandy x={700} y={218} color="#d5b27a" rotate={-12} scale={.7}/>
    <WrappedCandy x={63} y={345} rotate={22} scale={.7}/>
    <WrappedCandy x={459} y={452} color="#93bcb2" rotate={-10} scale={.65}/>
    <WrappedCandy x={323} y={465} color="#ac93bf" rotate={14} scale={.55}/>
    <g transform="translate(88 468)"><path d="M-22-13h44v25h-44Z" fill="#ae7756"/><path d="M-19-10h38v19h-38Z" fill="url(#pepero-wafer-edge)"/><path d="M-22-13h44v7H-22m0 0h9v6h-9m17-6h10v4H-5m16-4h11v7H11" fill="#714636"/><path d="M-18-12h34v2h-34" fill="#a36b4a"/></g>
    {/* Cocoa ribbon on the music market roof; the shop sign stays readable. */}
    <g transform="translate(588 392)"><path d="M-6 12 3 0h60l10 12v9H-6Z" fill="#8e6050"/><path d="M5 3h10v18H5m12-18h10v18H27m12-18h10v18H49" fill="#edb6bc"/><path d="M-6 12h79v4H-6M-7 0h79v4H-7" fill="#fff0d3"/><WrappedCandy x={34} y={17} color="#8dbda8" scale={.4}/></g>
    <g className="pepero-twinkles" fill="#fff3cd"><path d="M76 218h3v-3h2v3h3v2h-3v3h-2v-3h-3M287 63h3v-3h2v3h3v2h-3v3h-2v-3h-3M692 342h3v-3h2v3h3v2h-3v3h-2v-3h-3M472 220h3v-3h2v3h3v2h-3v3h-2v-3h-3"/></g>
  </svg>;
}

/** Six party looks share the normal 80 × 80 weapon view box. No combat stats live here. */
export function PeperoWeaponSprite({ variant, className = "" }: { variant: number; className?: string }) {
  const kind = ((variant % 6) + 6) % 6;
  return <svg className={`pepero-weapon pepero-weapon-${kind} ${className}`} viewBox="0 0 80 80" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
    <ellipse cx="41" cy="72" rx="23" ry="4" fill="#6d41361b"/>
    {kind === 0 ? <g transform="rotate(33 40 40)"><path d="M35 8h10v47H35Z" fill="#392920"/><path d="M37 4h6v4h2v43H35V8h2Z" fill="#64432d"/><path d="M37 7h3v40h-3Z" fill="#aa7951"/><path d="M29 51h22v6H29Z" fill="#e1b56f"/><path d="M34 53h12v4H34m3 3h6v13h-6" fill="#ba8954"/><path d="M35 68h10v5H35" fill="#f3d7a0"/><path d="M38 16h4v3h-4m0 8h4v3h-4m0 8h4v3h-4" fill="#d1a57a"/></g> : null}
    {kind === 1 ? <g transform="rotate(28 40 40)"><path d="M36 26h8v44h-8Z" fill="#d3a365"/><path d="M35 27h10v28H35Z" fill="#d889a1"/><path d="M37 30h3v22h-3Z" fill="#f5b8c7"/><path d="M32 8h7v4h3V8h7v3h4v11h-4v5h-4v5h-9v-5h-5v-5h-3V12h4Z" fill="#a95273"/><path d="M33 11h4v4h7v-4h4v3h2v7h-4v4h-5v4h-3v-4h-4v-4h-3v-7h2Z" fill="#f5bdcb"/><path d="M34 13h3v7h-3" fill="#fff1da"/><path d="M32 49h7v3h3v-3h7v8h-7v-3h-3v3h-7Z" fill="#a1648c"/><path d="M38 61h4v7h-4" fill="#f3d6a1"/></g> : null}
    {kind === 2 ? <g transform="rotate(30 40 40)"><path d="M36 29h9v42h-9Z" fill="#bb884e"/><path d="M37 31h4v38h-4Z" fill="#eac78c"/><path d="M26 11h26v5h6v23h-6v5H26v-5h-6V16h6Z" fill="#63412d"/><path d="M28 13h22v5h5v19h-5v5H28v-5h-5V18h5Z" fill="#98643d"/><path d="M29 16h5v5h-5m12-3h6v4h-6m-15 8h5v5h-5m13-10h5v6h-5m7 3h5v5h-5m-15 1h5v5h-5" fill="#e4bc7e"/><path d="M32 50h17v5H32m0 5h17v4H32" fill="#76513b"/></g> : null}
    {kind === 3 ? <g><path d="M25 9h9v5h9v6h7v9h4v22h-4v9h-7v7h-9v5h-9v-6h8v-7h7v-9h4V30h-4v-8h-7v-7h-8Z" fill="#665039"/><path d="M27 11h5v6h9v6h5v8h4v19h-4v9h-6v5h-8v6h-5v-3h6v-6h7v-12h4V31h-4v-9h-7v-7h-6Z" fill="#93c6ac"/><path d="M28 14v52" fill="none" stroke="#e4c58e" strokeWidth="2"/><path d="M9 39h52v4H9" fill="#bf8c56"/><path d="M55 35h9v3h6v6h-6v3h-9Z" fill="#629a88"/><path d="M12 36h8v3h-8m0 4h8v3h-8" fill="#c2e1c5"/><path d="M43 34h7v12h-7Z" fill="#866047"/><path d="M36 21h4v3h-4m6 9h4v3h-4m-5 18h4v3h-4" fill="#eff2d6"/></g> : null}
    {kind === 4 ? <g><g transform="rotate(-29 40 40)"><path d="M28 11h8v56h-8Z" fill="#c7955a"/><path d="M27 8h10v42H27Z" fill="#b89968"/><path d="M29 10h6v39h-6Z" fill="#fff0c9"/><path d="M30 16h3v3h-3m0 10h3v3h-3m0 10h3v3h-3" fill="#c09362"/><path d="M25 51h14v5H25Z" fill="#c0849b"/></g><g transform="rotate(29 40 40)"><path d="M43 11h8v56h-8Z" fill="#c7955a"/><path d="M42 8h10v42H42Z" fill="#b89968"/><path d="M44 10h6v39h-6Z" fill="#fff0c9"/><path d="M45 16h3v3h-3m0 10h3v3h-3m0 10h3v3h-3" fill="#c09362"/><path d="M40 51h14v5H40Z" fill="#c0849b"/></g><path d="M27 62q13 13 28 0" fill="none" stroke="#ae778f" strokeWidth="3"/></g> : null}
    {kind === 5 ? <g transform="rotate(31 40 40)"><path d="M37 20h7v55h-7Z" fill="#c89b61"/><path d="M37 20h3v52h-3Z" fill="#f0cb8c"/><path d="M38 2h5v5h4v5h3v27H31V12h3V7h4Z" fill="#734a40"/><path d="M38 6h5v5h4v27H34V11h4Z" fill="#edb1bc"/><path d="M34 17h13v5H34Z" fill="#a5cdb0"/><path d="M34 27h13v5H34Z" fill="#f4d78e"/><path d="M38 11h3v4h-3m4 12h3v3h-3m-6 7h3v4h-3" fill="#fff4df"/><path d="M28 38h26v6H28Z" fill="#b78eaf"/><path d="M42 45h17v12l-6-4-11 4Z" fill="#d087a0"/><path d="M44 47h11v3H44" fill="#ffd9c7"/></g> : null}
  </svg>;
}

/** Insert after the base NPC body inside its existing 48 × 64 SVG. */
export function PeperoNpcAccessory({ id }: { id: NpcId }) {
  return <g className={`pepero-npc-accessory pepero-npc-accessory-${id}`}>
    {id === "chiikawa" ? <><path d="M17 46h14v11H17Z" fill="#d88f9e"/><path d="M20 47h8v2h3v8H17v-8h3" fill="#f7d5c8"/><path d="M21 50h3v2h2v-2h3v3h-2v2h-4v-2h-2Z" fill="#bd7187"/><path d="M17 17h6v2h3v-2h6v6h-6v-2h-3v2h-6Z" fill="#dc96a8"/></> : null}
    {id === "usagi" ? <><path d="M11 12h7v5h-7m18-6h6v5h-6" fill="#896144"/><path d="M12 12h2v4h-2m16-5h2v4h-2" fill="#f2d5aa"/><path d="M14 50h8v2h4v-2h8v6h-8v-2h-4v2h-8Z" fill="#bb7b67"/><path d="M22 51h4v4h-4" fill="#f1c985"/><path d="M39 42h3v14h-3" fill="#d5a86a"/><path d="M38 39h5v12h-5" fill="#71472f"/></> : null}
    {id === "momonga" ? <><path d="M14 16h5v3h3v-3h6v7H14Z" fill="#b783a5"/><path d="M16 18h2v3h-2m6-3h3v3h-3" fill="#f6d4de"/><path d="M14 50h16v10H14Z" fill="#e6b98a"/><path d="M13 49h18v3H13m8-1h3v10h-3" fill="#c17995"/><path d="M17 46h5v4h-5m6-4h4v4h-4" fill="none" stroke="#c17995" strokeWidth="2"/></> : null}
    {id === "hachiware" ? <><path d="M14 51h21v4H14m12 3h6v5h-6" fill="#85b8a5"/><path d="M16 51h3v4h-3m10-4h3v4h-3" fill="#e4f0d4"/><path d="M6 43h4v17H6" fill="#d0a169"/><path d="M5 39h6v15H5" fill="#e6bbbf"/><path d="M6 40h2v11H6" fill="#fff0d1"/></> : null}
    {id === "postmaster" ? <><path d="M14 9h20v7H14Z" fill="#81513b"/><path d="M15 9h18v2H15" fill="#bf8461"/><path d="M20 11h3v2h2v-2h3v4h-3v2h-2v-2h-3" fill="#f7cdba"/><path d="M29 46h13v12H29" fill="#77503c"/><path d="M31 48h9v7h-9" fill="#e3b797"/><path d="M32 49h3v2h2v-2h2v4h-3v1h-2v-2h-2" fill="#c78397"/></> : null}
    {id === "cocoa" ? <><path d="M17 9h4V6h8v3h5v9H17Z" fill="#fff0d3"/><path d="M16 16h19v5H16Z" fill="#e6b4a6"/><path d="M21 9h2v6h-2m5-6h2v6h-2" fill="#e6d4b4"/><path d="M16 46h17v11H16Z" fill="#d89ba3"/><path d="M18 48h13v7H18" fill="#f7d9ca"/><path d="M22 49h4v5h-4m5-5h2v5h-2" fill="#8c5d42"/></> : null}
    {id === "puppy" ? <><path d="M14 44h8v2h5v-2h8v6h-8v-2h-5v2h-8Z" fill="#de9eaa"/><path d="M22 45h5v5h-5Z" fill="#f0d3a4"/><path d="M23 46h3v3h-3Z" fill="#a87c60"/></> : null}
  </g>;
}

function PeperoPartyHat({ variant, direction }: { variant: number; direction: Direction }) {
  const back = direction === "up", side = direction === "left" || direction === "right";
  return <g transform={direction === "left" ? "translate(32 0) scale(-1 1)" : undefined}>
    {variant === 0 ? <>
      <path d="M11 2h12v2h5v3h2v5h-4v3H6v-3H3V7h3V4h5Z" fill="#51352c"/>
      <path d="M11 4h12v2h4v5h-5v2H7v-2H5V8h3V6h3Z" fill="#80533c"/>
      <path d="M8 6h15v2H8m-2 3h5v2H6" fill="#ab7951"/>
      <path d="M7 11h19v3H7Z" fill="#e3bd82"/>
      <path d="M8 11h6v3h-2v2h-3v-2H8m10-3h4v4h-4" fill="#684231"/>
      <path d={back ? "M20 5h2v3h-2Z" : "M19 4h3v2h-3m4 3h2v2h-2Z"} fill="#f2d8a6"/>
      {side ? <path d="M20 12h9v3h-9Z" fill="#51352c"/> : null}
    </> : variant === 1 ? <>
      <path d="M8 4h16v2h3v7h-3v2H8v-2H5V6h3Z" fill="#af6d83"/>
      <path d="M9 5h14v2h3v5h-3v2H9v-2H6V7h3Z" fill="#efb2c3"/>
      <path d="M1 6h4v2h3v3H5v2H1v-3H0V8h1m26 0h3V6h3v7h-3v-2h-3" fill="#d588a0"/>
      <path d="M10 6h3v7h-3m6-7h3v7h-3m6-6h2v5h-2" fill="#ffe6d5"/>
      <path d="M8 13h17v2H8Z" fill="#bc748e"/>
      {back ? <><path d="M10 12h5v2h3v-2h5v5h-5v-2h-3v2h-5Z" fill="#b16787"/><path d="M15 13h3v3h-3Z" fill="#f8d5be"/></> : <><path d="M21 3h4v2h3v3h-3V6h-4Z" fill="#b75f7f"/><path d="M21 4h2v2h-2Z" fill="#fff0dc"/></>}
    </> : variant === 2 ? <>
      <path d="M11 3h10v2h4v3h3v5h-3v2H7v-2H4V8h3V5h4Z" fill="#4f8d7a"/>
      <path d="M11 5h10v2h4v5h-3v1H8v-1H6V9h3V7h2Z" fill="#a2d2b6"/>
      <path d="M13 1h6v3h3v3h-7V5h-2Z" fill="#c3e4c8"/>
      <path d="M14 2h3v3h-3m-4 6h3v2h-3m9-2h3v2h-3" fill="#f5eed1"/>
      <path d="M7 12h19v3H7Z" fill="#477a69"/><path d="M9 12h14v1H9" fill="#77ae94"/>
      {!back ? <><path d="M23 9h3v3h-3Z" fill="#ecd59c"/><path d="M24 10h1v1h-1Z" fill="#7e6243"/></> : <path d="M14 13h5v3h-5Z" fill="#c2dcc0"/>}
      {side ? <path d="M22 13h7v2h-7Z" fill="#477a69"/> : null}
    </> : <>
      <path d="M9 0h5v2h4V0h6v3h4v6h-3v6H7V9H4V3h5Z" fill="#c7aa7e"/>
      <path d="M9 1h4v3h6V1h4v3h4v4h-4v5H9V8H5V4h4Z" fill="#fff2d1"/>
      <path d="M10 4h2v5h-2m8-5h2v5h-2" fill="#e8d3ac"/>
      <path d="M7 11h18v4H7Z" fill="#ddbf8a"/><path d="M8 12h16v1H8" fill="#fff0c9"/>
      {!back ? <><path d="M21 7h5v6h-5Z" fill="#ba8c55"/><path d="M22 8h3v4h-3Z" fill="#e7bf80"/><path d="M22 8h1v1h-1m1 2h1v1h-1" fill="#795239"/></> : <path d="M13 12h6v3h-6Z" fill="#ad845d"/>}
    </>}
  </g>;
}

/** Temporary complete party sets; hats leave the facial features at y15–23 visible. */
export function PeperoAvatarAccessory({ variant, direction }: { variant: number; direction: Direction }) {
  const kind = ((variant % 4) + 4) % 4;
  const palette = [
    { coat: "#795044", dark: "#51372e", trim: "#e4bd82", soft: "#f5dbb1" },
    { coat: "#e89cad", dark: "#a95f7c", trim: "#ffe4cb", soft: "#f9c7d1" },
    { coat: "#8cc5ac", dark: "#4f8574", trim: "#f3e6bf", soft: "#c6e2c6" },
    { coat: "#efdfbb", dark: "#a47b52", trim: "#be905c", soft: "#fff2d0" },
  ][kind];
  const back = direction === "up", side = direction === "left" || direction === "right";
  return <g className={`pepero-avatar-accessory pepero-avatar-outfit-${kind}`}>
    <PeperoPartyHat variant={kind} direction={direction}/>
    {/* Cover the everyday scarf and leggings so the temporary look reads as one set. */}
    <path d="M8 26h16v11H8Z" fill={palette.coat}/>
    <path d="M9 35h6v4H9m9-4h6v4h-6Z" fill={palette.dark}/>
    <path d="M5 33h5v4H5m18-3h4v3h-4Z" fill={palette.soft}/>
    <path d="M5 32h5v2H5m18-1h4v2h-4Z" fill={palette.dark}/>
    <path d="M8 38h7v4H8m10-4h7v4h-7Z" fill={palette.dark}/>
    <path d="M8 38h7v2H8m10-2h7v2h-7Z" fill={palette.trim}/>
    <path d="M9 40h2v1H9m10-1h2v1h-2Z" fill={palette.soft}/>
    <g transform={direction === "left" ? "translate(32 0) scale(-1 1)" : undefined}>
      <path d={side ? "M13 25h10v3H13Z" : "M8 25h16v3H8Z"} fill={palette.trim}/>
      {back ? <>
        <path d="M10 29h5v2h3v-2h5v5h-5v-2h-3v2h-5Z" fill={palette.trim}/>
        <path d="M14 32h3v5h-3m4-5h3v5h-3Z" fill={palette.trim}/>
        <path d="M15 30h3v3h-3Z" fill={palette.dark}/>
        <path d="M9 36h14v2H9" fill={palette.soft}/>
      </> : kind === 0 ? <>
        <path d={side ? "M16 28h7v8h-7Z" : "M11 28h10v8H11Z"} fill={palette.dark}/>
        <path d={side ? "M19 28h2v8h-2m-5-5h10v2H14Z" : "M15 28h2v8h-2m-6-5h14v2H9Z"} fill={palette.trim}/>
        <path d={side ? "M19 30h3v3h-3Z" : "M14 30h4v3h-4Z"} fill="#b47d54"/>
      </> : kind === 1 ? <>
        <path d={side ? "M17 28h6v8h-6Z" : "M12 28h9v8h-9Z"} fill={palette.soft}/>
        <path d={side ? "M15 28h3v2h2v-2h4v4h-4v-1h-2v1h-3Z" : "M9 28h5v2h3v-2h5v5h-5v-2h-3v2H9Z"} fill={palette.dark}/>
        <path d={side ? "M18 29h2v3h-2Z" : "M14 29h3v3h-3Z"} fill={palette.trim}/>
        <path d="M9 36h14v2H9" fill={palette.trim}/>
      </> : kind === 2 ? <>
        <path d={side ? "M17 28h6v9h-6Z" : "M11 28h11v9H11Z"} fill={palette.dark}/>
        <path d={side ? "M17 28h2v9h-2m2-6h4v2h-4Z" : "M11 28h3v9h-3m5-9h3v9h-3m0-6h6v2h-6Z"} fill={palette.soft}/>
        <path d={side ? "M20 29h2v2h-2Z" : "M20 29h2v2h-2Z"} fill={palette.trim}/>
      </> : <>
        <path d={side ? "M16 28h7v10h-7Z" : "M10 28h13v10H10Z"} fill={palette.soft}/>
        <path d={side ? "M17 31h6v2h-6m0 2h4v3h-4Z" : "M11 31h11v2H11m3 2h6v3h-6Z"} fill={palette.trim}/>
        <path d={side ? "M18 34h2v1h-2Z" : "M15 34h2v1h-2m2 1h1v1h-1Z"} fill={palette.dark}/>
      </>}
    </g>
  </g>;
}
