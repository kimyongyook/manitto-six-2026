import type { ReactNode } from "react";
import type { ComicWeaponArt } from "@/lib/weapon-catalog";

// Hand-drawn, bounded pixel props. The silhouettes stay readable on a 20px avatar,
// while the small food, stationery and appliance details appear in the collection.
const INK = "#5c584e";
const CREAM = "#fff0c5";
const RED = "#d77269";
const GREEN = "#83a875";
const BLUE = "#8baebb";
const GOLD = "#dfb962";

function Outline({ children }: { children: ReactNode }) {
  return <g stroke={INK} strokeWidth="2.4" strokeLinejoin="miter">{children}</g>;
}
function Handle({ x = 36, y = 42, height = 26, color = "#b88c67" }: { x?: number; y?: number; height?: number; color?: string }) {
  return <g><path fill={INK} d={`M${x} ${y}h10v${height}h-10Z`}/><path fill={color} d={`M${x + 3} ${y + 2}h4v${height - 4}h-4Z`}/></g>;
}
function Face({ x = 31, y = 29, smile = true }: { x?: number; y?: number; smile?: boolean }) {
  return <g fill={INK}><path d={`M${x} ${y}h3v4h-3m12-4h3v4h-3Z`}/>{smile ? <path d={`M${x + 5} ${y + 8}h6v3h-6Z`}/> : null}</g>;
}
function Spark({ x, y, color = GOLD }: { x: number; y: number; color?: string }) {
  return <path fill={color} d={`M${x + 3} ${y}h3v4h4v3h-4v4h-3V${y + 7}h-4v-3h4Z`}/>;
}
function Grip({ color = "#b39576" }: { color?: string }) {
  return <Outline><path fill={color} d="M27 42h14v10h-5v17H24V49h3Z"/></Outline>;
}
function ComicProp({ art }: { art: ComicWeaponArt }) {
  switch (art) {
    case "baguette-baton":
      return <><Outline><path fill="#daa15e" d="M33 7h16v5h5v12h-4v15h-5v17h-5v12H28V55h-4V37h4V17h5Z"/></Outline><path fill="#f8ce88" d="M34 13h10v5H32v9h-4v9h5v-7h10v-5H32m-4 14h14v5H28m0 8h10v5H28Z"/><path fill="#a67449" d="M45 15h4v15h-5v18h-4v13h-4V44h5V28h4Z"/></>;
    case "leek-baton":
      return <><Outline><path fill="#739c63" d="M20 7h9v11h5V5h10v16h6V8h11v14h-5v12h-7v13H29V35h-6V23h-3Z"/><path fill="#e9eed6" d="M30 34h19v17h-4v17H32V53h-4V39h2Z"/></Outline><path fill="#b2c99d" d="M32 27h4v24h-4m8-29h4v30h-4Z"/><path stroke="#a3ae8c" strokeWidth="2" d="m34 68-3 6m7-6v6m4-6 4 5"/></>;
    case "lint-roller":
      return <><Handle y={39}/><Outline><path fill="#dce4dd" d="M17 9h46v30H17Z"/><path fill={RED} d="M27 38h26v8H41v12H31V44h-4Z"/></Outline><path fill="#fff6dd" d="M20 12h39v6H20Z"/><path fill="#a7bba8" d="M20 29h39v7H20Z"/><path fill="#8c8779" d="M25 20h6v2h-6m12 3h8v2h-8m12-5h5v2h-5Z"/></>;
    case "selfie-stick":
      return <><Handle y={49} height={21}/><Outline><path fill="#b2babc" d="M37 26h7v26h-7Z"/><path fill="#b2a4bc" d="M21 7h39v26H21Z"/></Outline><path fill="#d7e3d0" d="M25 11h28v18H25Z"/><path fill={INK} d="M55 17h2v5h-2Z"/><path fill="#eac5a1" d="M34 14h10v8H34Z"/><path fill="#8eaa9a" d="M31 23h16v6H31Z"/><path fill="#faf0bd" d="M12 15h5v3h-5m50 20h5v4h-5Z"/></>;
    case "giant-fish":
      return <><Outline><path fill="#86afba" d="M30 10h16v6h9v12h7v18h-7v11H44v7h10v7H24v-7h10v-7H23V45h-7V28h7V16h7Z"/><path fill="#b8c9bc" d="M26 29h22v25H26Z"/></Outline><path fill="#e4e9d0" d="M24 20h9v8h-9Z"/><path fill={INK} d="M27 22h4v4h-4m6 14h18v3H33m-6 6h22v3H27Z"/><path fill="#c98f84" d="M44 15h8v5h-8m9 21h6v5h-6Z"/></>;
    case "mop-scepter":
      return <><Handle y={8} height={54} color="#d2b178"/><Outline><path fill="#9bb1b5" d="M24 37h30v10h8v18H18V47h6Z"/></Outline><path fill="#e4e5cd" d="M22 47h7v22h-7m10-26h7v27h-7m10-25h7v24h-7m10-20h7v19h-7Z"/><path fill="#aabcac" d="M24 40h28v6H24Z"/><path fill={RED} d="M34 14h13v5H34Z"/></>;
    case "traffic-cone-baton":
      return <><Handle y={49} height={21}/><Outline><path fill="#df9362" d="M35 8h10l13 45H22Z"/><path fill="#be7359" d="M16 51h48v10H16Z"/></Outline><path fill={CREAM} d="M31 23h18l3 9H28m-3 11h30l3 9H22Z"/><path fill="#edbc83" d="M37 11h5v10h-5Z"/></>;
    case "vacuum-wand":
      return <><Outline><path fill="#ab9bbd" d="M21 16h28v7h12v24H49V34h-7v30H26V50H16V26h5Z"/><path fill="#809c9d" d="M40 49h10v13h15v8H28v-8h12Z"/></Outline><path fill="#d6cad5" d="M24 20h20v17H24Z"/><path fill={INK} d="M29 25h10v7H29Z"/><path fill="#d7be84" d="M24 42h18v4H24Z"/><path fill={RED} d="M54 27h5v8h-5Z"/><Spark x={6} y={30}/></>;
    case "cosmic-toothbrush":
      return <><Outline><path fill="#83bfbc" d="M30 7h23v28H43v11h-6v22H26V43h6V35h-2Z"/></Outline><path fill="#f7eed6" d="M33 11h26v5H33m0 4h28v5H33m0 4h24v4H33Z"/><path fill="#ad97c7" d="M26 51h11v12H26Z"/><path fill="#ebb1be" d="M34 8h5v25h-5Z"/><Spark x={9} y={16} color="#a2b8d7"/><Spark x={56} y={46} color="#d8b5cc"/></>;
    case "planet-lollipop":
      return <><Handle y={39} height={31} color="#e2d4b2"/><Outline><path fill="#d7b0c7" d="M28 9h24v6h9v23h-8v8H28v-8h-8V18h8Z"/></Outline><path fill="#a2bbcb" d="M9 31h12v-6h16v-6h28v5H50v6H31v7H14v5H7v-6h2Z"/><path fill="#fff0b9" d="M29 14h12v5H29m15 12h7v6h-7m-15 0h6v6h-6Z"/><Spark x={61} y={8}/></>;
    case "toilet-plunger":
      return <><Handle y={26} height={44}/><Outline><path fill="#ca7770" d="M27 12h25v8h7v11h7v9H13v-9h7V20h7Z"/></Outline><path fill="#eaa49a" d="M29 16h18v6H29m-6 6h32v5H23Z"/><path fill="#a75e5a" d="M16 35h47v4H16Z"/></>;
    case "frying-pan":
      return <><Handle y={43} height={27} color="#9b7c66"/><Outline><path fill="#89918a" d="M26 7h27v7h9v29h-9v9H25v-9h-8V15h9Z"/></Outline><path fill="#4c5754" d="M28 13h22v6h6v20h-6v7H28v-7h-5V20h5Z"/><path fill="#fff1cc" d="M29 23h8v-5h11v7h5v11h-7v5H30v-6h-5v-8h4Z"/><path fill="#e7b74e" d="M34 25h11v11H34Z"/></>;
    case "soup-ladle":
      return <><Outline><path fill="#aab7ad" d="M37 7h10v35h7v6h8v14H19V48h8v-6h10Z"/></Outline><path fill="#d6dfcf" d="M40 10h3v34h-3m-16 6h33v7H24Z"/><path fill="#c2925c" d="M24 58h33v8H24Z"/><path fill="#f3ce82" d="M27 57h9v4h-9m14-4h11v4H41Z"/><path fill={GREEN} d="M34 51h5v4h-5m12 3h5v4h-5Z"/></>;
    case "rubber-duck-hammer":
      return <><Handle y={38} height={32} color="#9dbaaf"/><Outline><path fill="#e6cb6e" d="M36 10h20v8h6v12H49v7h13v13H20V38H12V27h10v9h10V19h4Z"/></Outline><path fill="#df9660" d="M56 23h14v7H56Z"/><path fill={INK} d="M49 18h4v5h-4Z"/><path fill="#fff0a4" d="M36 17h6v14h-6m-8 7h20v7H28Z"/><path fill="#c9ab4f" d="M21 45h36v5H21Z"/></>;
    case "watermelon-mace":
      return <><Handle y={45} height={25}/><Outline><path fill="#86aa6c" d="M25 9h30v8h10v25H55v9H25v-9H15V18h10Z"/></Outline><path fill="#527a55" d="M28 11h6v39h-6m13-39h6v39h-6m10-33h6v27h-6Z"/><path fill="#efc790" d="M14 18h7v26h-7Z"/><path fill="#ce7974" d="M18 21h7v20h-7Z"/><path fill={INK} d="M18 26h3v3h-3m2 7h3v3h-3Z"/></>;
    case "dumpling-flail":
      return <><Handle x={20} y={36} height={34}/><path fill="none" stroke={INK} strokeWidth="4" d="M25 39V26h16v-9h10v16"/><Outline><path fill="#f0dbb1" d="M40 31h20v5h9v19h-8v7H38v-7h-9V38h11Z"/></Outline><path fill="#c3a278" d="M39 34h4v12h-4m8-15h4v15h-4m8-13h4v13h-4m-20 7h27v4H35Z"/><path fill="#fff0ce" d="M35 47h9v4h-9Z"/></>;
    case "disco-ball-flail":
      return <><Handle x={17} y={36} height={34} color="#a08aaf"/><path fill="none" stroke={INK} strokeWidth="4" d="M22 37V23h17V13h13v10"/><Outline><path fill="#b6b4d0" d="M37 22h25v7h9v24h-9v9H37v-9h-8V30h8Z"/></Outline><path fill="#e7d9d7" d="M36 30h9v9h-9m13-14h10v10H49m-1 10h10v9H48m13-14h7v10h-7M37 49h8v9h-8Z"/><path fill="#85bdb6" d="M36 41h9v6h-9m14 13h10v6H50Z"/><path fill="#d792b1" d="M49 36h10v8H49m12 10h7v7h-7Z"/><Spark x={9} y={6}/></>;
    case "rice-cooker-mace":
      return <><Handle y={45} height={25}/><Outline><path fill="#e1e3d3" d="M20 17h40v6h7v30H14V25h6Z"/><path fill="#bf8e84" d="M22 12h37v8H22Z"/><path fill="#aebaae" d="M15 43h51v13H15Z"/></Outline><path fill={INK} d="M25 30h28v9H25Z"/><path fill="#bed8b0" d="M28 32h15v4H28Z"/><path fill={RED} d="M49 32h3v4h-3Z"/><path fill="#fff0dc" d="M21 24h37v4H21Z"/><path fill="#b5c3b1" d="M31 3h3v6h-3m10-9h3v7h-3m10-4h3v6h-3Z"/></>;
    case "blackhole-toilet":
      return <><Handle y={48} height={22} color="#a697bc"/><Outline><path fill="#b3a7c5" d="M20 9h36v19h8v18h-9v10H28V46H16V29h4Z"/></Outline><path fill="#e7dced" d="M24 13h28v13H24m-3 7h38v11H21Z"/><path fill="#514e71" d="M27 32h25v13H27Z"/><path fill="#a6b5da" d="M30 34h17v3H30m0 3h3v3h-3m5-4h14v3H35Z"/><path fill="#e0bb75" d="M44 17h7v4h-7Z"/><Spark x={61} y={10} color="#b4a2d4"/><Spark x={7} y={47}/></>;
    case "tiny-planet-mace":
      return <><Handle y={41} height={29} color="#89a7ad"/><Outline><path fill="#a6bf91" d="M26 11h29v8h9v24h-9v9H26v-9h-9V20h9Z"/></Outline><path fill="#86aab8" d="M29 12h17v9H36v11h-8v12h-9V23h10m20 17h13v13H51v7H39v-9h10Z"/><path fill="#e6d3a5" d="M32 5h12v7H32Z"/><path fill={RED} d="M50 10h12v9H50Z"/><path fill="#e7dfbc" d="M49 18h16v3H49Z"/><path fill="#6a9268" d="M28 27h6v6h-6m18-6h8v7h-8Z"/><Face x={31} y={36}/></>;
    case "ruler-blade":
      return <><Outline><path fill="#e4c681" d="M31 7h19v47H31Z"/><path fill="#92b5ae" d="M23 50h34v8H23m12 8V58h11v8Z"/></Outline><path fill={INK} d="M33 15h8v2h-8m0 6h5v2h-5m0 6h8v2h-8m0 6h5v2h-5m0 6h8v2h-8Z"/><path fill="#fff0b4" d="M44 10h3v36h-3Z"/></>;
    case "fly-swatter":
      return <><Handle y={39} height={31} color="#ca8f88"/><Outline><path fill="#de9c8f" d="M25 7h31v34H25Z"/></Outline><path fill="#f3dfb6" d="M29 11h23v26H29Z"/><path stroke="#c18477" strokeWidth="2" d="M29 17h23m-23 6h23m-23 6h23M35 11v26m6-26v26m6-26v26"/><path fill={INK} d="M56 51h5v4h-5m-4-6h4v3h-4m8 2h4v3h-4Z"/></>;
    case "pizza-cutter":
      return <><Handle y={42} height={28} color={RED}/><Outline><path fill="#aebdb7" d="M28 8h24v7h9v24h-9v9H28v-9h-9V16h9Z"/></Outline><path fill="#dee6d8" d="M30 13h18v6h7v15h-7v8H30v-8h-6V20h6Z"/><path fill="#8c9c91" d="M37 24h9v9h-9Z"/><path fill="#e4bd69" d="M52 41h16v16H52Z"/><path fill={RED} d="M57 44h5v5h-5m-3 6h4v4h-4Z"/></>;
    case "spatula-sword":
      return <><Handle y={38} height={32} color="#a4b695"/><Outline><path fill="#b9c5ba" d="M23 7h35v28h-9v9H32v-9h-9Z"/></Outline><path fill="#677a6e" d="M29 13h4v18h-4m10-18h4v18h-4m10-18h4v18h-4Z"/><path fill="#e7e8d0" d="M25 9h31v3H25Z"/><path fill={GOLD} d="M34 54h13v6H34Z"/></>;
    case "ice-pop-blade":
      return <><Handle y={44} height={26} color="#c6a46e"/><Outline><path fill="#d7a6be" d="M29 8h23v6h7v36H22V16h7Z"/></Outline><path fill="#aed2c5" d="M25 29h31v17H25Z"/><path fill="#edc699" d="M25 22h31v9H25Z"/><path fill="#f7d9da" d="M30 14h5v9h-5m2 14h5v7h-5Z"/><path fill="#b7d3cd" d="M52 49h4v8h-4Z"/></>;
    case "salmon-sashimi-blade":
      return <><Handle y={46} height={24} color="#bca080"/><Outline><path fill="#e99f8a" d="M36 6h10v8h9v34H25V16h11Z"/></Outline><path stroke="#f7ddba" strokeWidth="4" d="m31 16 21 11m-25 0 25 12m-25 0 16 8"/><Outline><path fill="#8ca16c" d="M20 48h41v8H20Z"/></Outline><path fill="#bcc997" d="M26 50h30v3H26Z"/></>;
    case "keyboard-sword":
      return <><Handle y={49} height={21} color="#aca4b6"/><Outline><path fill="#918d9e" d="M27 5h28v48H27Z"/><path fill="#cec8d2" d="M20 50h41v8H20Z"/></Outline><path fill="#ece4dc" d="M31 10h6v5h-6m10-5h10v5H41M31 19h6v5h-6m10-5h10v5H41M31 28h6v5h-6m10-5h10v5H41M31 37h6v5h-6m10-5h10v5H41m-10 4h20v4H31Z"/></>;
    case "parking-barrier-blade":
      return <><Handle y={49} height={21} color="#838d8d"/><Outline><path fill="#eee8d5" d="M33 5h16v48H33Z"/><path fill="#d0ac68" d="M22 50h37v9H22Z"/></Outline><path fill={RED} d="M35 10h12v8H35m0 8h12v8H35m0 8h12v8H35Z"/><path fill={INK} d="M28 52h4v5h-4m17-5h4v5h-4Z"/></>;
    case "overtime-excalibur":
      return <><Handle y={49} height={21} color="#969cb3"/><Outline><path fill="#eee8d8" d="M27 8h26v41H27Z"/><path fill="#aa9679" d="M20 48h41v10H20Z"/></Outline><path fill="#afbac5" d="M32 18h16v3H32m0 6h16v3H32m0 6h10v3H32Z"/><path fill={RED} d="M38 40h13v5H38Z"/><Outline><path fill="#e0c39c" d="M23 3h35v11H23Z"/></Outline><path fill={INK} d="M28 7h4v3h-4m7-3h4v3h-4m8-3h10v3H43Z"/><Spark x={58} y={28} color="#aca3c8"/></>;
    case "rainbow-pizza-sword":
      return <><Handle y={50} height={20} color="#bb9cc4"/><Outline><path fill="#e8bd72" d="M40 6 59 51H21Z"/><path fill="#b98b62" d="M18 49h44v9H18Z"/></Outline><path fill="#ebce8e" d="M40 13 54 48H26Z"/><path fill={RED} d="M35 24h9v6h-9m-6 13h7v6h-7Z"/><path fill="#8caf85" d="M40 36h10v6H40Z"/><path fill="#ada0c8" d="M31 31h9v6h-9m13 14h10v4H44Z"/><path fill="#a9ccd3" d="M36 16h6v7h-6Z"/><Spark x={60} y={12}/></>;
    case "rubber-band-bow":
      return <><Outline><path fill="#bd936e" d="M20 14h11v16h16V14h11v24H46v29H33V38H20Z"/></Outline><path stroke="#c88b84" strokeWidth="3" fill="none" d="m25 17 14 27 14-27"/><path fill="#e0b980" d="M36 42h7v21h-7Z"/><path fill="#9b8c72" d="M35 39h8v7h-8Z"/></>;
    case "hanger-bow":
      return <><path fill="none" stroke={INK} strokeWidth="8" strokeLinejoin="miter" d="M32 16v-7h14v12l-28 25h45L41 25"/><path fill="none" stroke="#9ab6b6" strokeWidth="4" strokeLinejoin="miter" d="M32 16v-7h14v12l-28 25h45L41 25"/><path stroke="#e4bb7a" strokeWidth="3" d="M13 36h54"/><path fill={RED} d="m60 29 13 7-13 7Zm-43 2H8v9h9Z"/><Handle y={47} height={21}/></>;
    case "noodle-slingshot":
      return <><Outline><path fill="#b2906b" d="M21 10h9v23h17V10h10v32H45v27H33V42H21Z"/></Outline><path fill="none" stroke="#e7c982" strokeWidth="4" d="M25 14v6h8v10h6V20h8v-6h6m-28 8v5h8v10h6V27h8v-5h6"/><path fill="#c8836f" d="M35 31h9v9h-9Z"/><path fill={GREEN} d="M38 29h4v4h-4Z"/></>;
    case "clothespin-bow":
      return <><Outline><path fill="#d0ae7c" d="M22 13h11l8 23 8-23h11L46 51v16H34V50Z"/></Outline><path stroke="#b9c4bd" strokeWidth="3" fill="none" d="M27 16 40 42 54 16M34 39h12v10H34Z"/><path fill="#937858" d="M35 55h10v3H35m0 6h10v3H35Z"/><path stroke="#d78f82" strokeWidth="3" d="M10 30h57"/><path fill={RED} d="m64 24 11 6-11 6Z"/></>;
    case "banana-bow":
      return <><Outline><path fill="#ebd17b" d="M26 8h12v12h9v10h7v18h-8v12H31v8H20V56h11V42h5V28H26Z"/></Outline><path fill="#fff0a6" d="M31 16h4v8h9v10h6v11h-7V32h-8v-6h-4Z"/><path fill="#a88755" d="M25 8h12v6H25m-4 48h10v6H21Z"/><path fill="none" stroke="#b99e73" strokeWidth="2" d="M26 12 18 37 23 64"/><path stroke="#b99565" strokeWidth="4" d="M10 38h53"/><path fill={GREEN} d="m61 31 13 7-13 7Z"/></>;
    case "shrimp-bow":
      return <><Outline><path fill="#e9ab94" d="M26 11h22v6h11v14h7v19H54v10H34v-9h13V35H36V25H26Z"/></Outline><path fill="#f8d4b4" d="M35 15h10v8H35m11-1h9v9h-9m9 12h7v9h-7m-6 7h7v8h-7Z"/><path fill={RED} d="M28 8h7v9H20v-9h-7V3h15Zm4 48h8v11H24v-7h8Z"/><path fill={INK} d="M30 20h4v4h-4Z"/><path fill="none" stroke="#ba977b" strokeWidth="2" d="M25 16 14 38 28 62"/><path stroke="#b6976a" strokeWidth="3" d="M9 38h60"/><path fill={RED} d="m65 32 10 6-10 6Z"/></>;
    case "umbrella-launcher":
      return <><Outline><path fill="#9bbec2" d="M15 26h10V16h14V9h9v7h14v10h8v10H15Z"/></Outline><path fill="#d5c3d1" d="M28 19h10v15H21V27h7m22-8h10v8h7v7H50Z"/><path fill="#f3dfab" d="M39 12h7v22h-7Z"/><path fill="none" stroke={INK} strokeWidth="7" d="M42 36v25h-9v-8"/><path fill="none" stroke="#b1976f" strokeWidth="3" d="M42 36v25h-9v-8"/><path fill={RED} d="M54 44h13v6H54Z"/></>;
    case "paper-plane-crossbow":
      return <><Grip color="#a3bbaf"/><Outline><path fill="#bba17c" d="M14 36h48v10H14m21-26h10v40H35Z"/><path fill="#e7e9db" d="m14 15 57 10-35 16 4-16Z"/></Outline><path fill="#b1c1bc" d="m40 25 23 1-27 12Z"/><path stroke="#d8b681" strokeWidth="2" d="m17 38 23-15 21 15"/><path fill={RED} d="M17 18h10v3H17Z"/></>;
    case "crescent-croissant-bow":
      return <><Outline><path fill="#d6a365" d="M22 9h13v9h17v9h9v18H49v12H34v9H20V53h12V41h7V29H28v-9h-6Z"/></Outline><path fill="#f3ca84" d="M30 19h7v8h-7m10-4h9v10h-9m9 5h8v12h-8m-11 5h8v13h-8m-13 0h8v12h-8Z"/><path fill="none" stroke="#b89b77" strokeWidth="2" d="M25 13 13 37 24 62"/><path stroke="#b69264" strokeWidth="4" d="M8 38h59"/><path fill="#dbc57f" d="m64 31 11 7-11 7Z"/><Spark x={60} y={8}/></>;
    case "galaxy-fishing-rod":
      return <><Outline><path fill="#a4bfc9" d="M21 65V35h6V19h7V9h15v6H39v8h-6v15h-6v27Z"/></Outline><path fill="none" stroke="#c6adc9" strokeWidth="2" d="M45 13h17v29H48v11h12V43"/><path fill="#d6b16e" d="M17 52h14v17H17Z"/><Outline><path fill="#d2b4ce" d="M38 37h13v13H38Z"/></Outline><path fill="#e9dcba" d="M42 41h5v5h-5Z"/><path fill="#d4c788" d="M55 51h10v8H55Z"/><Spark x={64} y={17} color="#b2c9d0"/></>;
    case "ketchup-blaster":
      return <><Grip color={RED}/><Outline><path fill={RED} d="M17 26h30v-7h17v9h6v17h-6v8H17Z"/><path fill="#ead9b7" d="M63 25h9v18h-9Z"/></Outline><path fill="#f0e4c8" d="M22 31h24v15H22Z"/><path fill="#d87666" d="M28 34h12v9H28Z"/><path fill={GREEN} d="M31 31h6v4h-6Z"/><path fill="#f1aaa0" d="M19 27h28v4H19Z"/></>;
    case "mustard-blaster":
      return <><Grip color="#b59c72"/><Outline><path fill="#e9c267" d="M16 24h35v6h11v5h9v10H55v10H16Z"/><path fill="#c49056" d="M22 15h23v10H22Z"/></Outline><path fill="#fff0b8" d="M21 30h23v16H21Z"/><path fill="#bf8d50" d="M25 33h4v9h-4m4-6h4v3h-4m4-3h4v9h-4Z"/><path fill="#f8da87" d="M49 35h10v4H49Z"/></>;
    case "soap-bubble-pistol":
      return <><Grip color="#af99b7"/><Outline><path fill="#b6a4cb" d="M14 29h37v-8h14v29H14Z"/><path fill="#a6ced0" d="M55 24h10v23H55Z"/></Outline><path fill="#d8c8e2" d="M18 32h29v7H18Z"/><path fill="#c1d8d0" d="M20 42h18v5H20Z"/><path fill="none" stroke="#9cbcbc" strokeWidth="3" d="M63 6h9v9h-9m-18-5h8v8h-8M67 54h7v7h-7"/><path fill="#f7f4e2" d="M64 7h3v3h-3m-18 4h2v2h-2Z"/></>;
    case "water-spray-pistol":
      return <><Outline><path fill="#9cc5c7" d="M22 34h27v10h9v22H17V44h5Z"/><path fill="#c99cae" d="M25 21h36v11H43v11H30V32h-5Z"/><path fill="#bbd0c4" d="M58 22h12v9H58Z"/></Outline><path fill="#b8dcd7" d="M23 48h29v13H23Z"/><path fill={CREAM} d="M27 44h21v5H27Z"/><path fill="#6fa3b4" d="M65 13h4v4h-4m6 21h4v4h-4Z"/></>;
    case "mayo-cannon":
      return <><Grip color="#a9b792"/><Outline><path fill="#f0e4bd" d="M13 28h39v-6h10v31H13Z"/><path fill={RED} d="M60 28h13v20H60Z"/></Outline><path fill="#c0c393" d="M18 31h27v17H18Z"/><path fill="#fff1cb" d="M24 33h15v12H24Z"/><path fill="#dfb963" d="M28 36h7v6h-7Z"/><path fill="#cbb88d" d="M49 25h5v25h-5m8-22h3v20h-3Z"/></>;
    case "hairdryer-blaster":
      return <><Grip color="#a294b7"/><Outline><path fill="#b8a4c9" d="M13 25h31v6h20v19H43v7H13Z"/><path fill="#7d8590" d="M62 32h10v17H62Z"/></Outline><path fill="#e0cdda" d="M18 29h21v7H18Z"/><path fill="#747386" d="M18 40h3v12h-3m5-12h3v12h-3m5-12h3v12h-3Z"/><path fill="#eab785" d="M29 59h6v5h-6Z"/><path fill="#bdd0ca" d="M62 20h9v3h-9m0 35h10v3H62Z"/></>;
    case "receipt-printer-gun":
      return <><Grip color="#a5b3a7"/><Outline><path fill="#b5c2b4" d="M12 28h48v7h9v23H12Z"/><path fill="#f1e9d8" d="M21 8h30v30H21Z"/></Outline><path fill={INK} d="M18 37h37v5H18Z"/><path fill="#a7b0a2" d="M25 14h21v3H25m0 6h21v3H25m0 6h13v3H25Z"/><path fill="#779780" d="M19 47h24v6H19Z"/><path fill={RED} d="M52 47h6v6h-6Z"/></>;
    case "stapler-blaster":
      return <><Grip color="#a3a9b6"/><Outline><path fill="#bd8282" d="M13 22h49v9h7v13H21V34h-8Z"/><path fill="#a5b3b5" d="M14 46h53v10H14Z"/></Outline><path fill="#e1aaa0" d="M18 25h41v5H18Z"/><path fill="#dbe0d5" d="M24 42h37v5H24Z"/><path fill={INK} d="M16 34h6v13h-6Z"/><path fill="#e8d29f" d="M62 17h8v4h-8Z"/></>;
    case "infinite-coffee-cannon":
      return <><Grip color="#b9a07a"/><Outline><path fill="#eee2c0" d="M17 21h34v37H17Z"/><path fill="#b6b29e" d="M50 29h17v19H50v-6h10v-7H50Z"/></Outline><path fill="#8f6d54" d="M21 24h26v8H21Z"/><path fill="#c4ad83" d="M18 18h33v6H18Z"/><path fill="#d5b47b" d="M24 38h19v12H24Z"/><path fill={INK} d="M28 41h5v6h-5m5-6h5v6h-5Z"/><path fill="#bdc6ad" d="M25 5h3v9h-3m10-12h3v11h-3m8-8h3v9h-3Z"/><Spark x={62} y={56}/></>;
    case "overtime-stamp-blaster":
      return <><Grip color="#a18fa9"/><Outline><path fill="#bcb1b9" d="M17 34h42v20H17Z"/><path fill="#c68882" d="M26 14h22v8H37v15H27V22h-1Z"/><path fill="#9b778c" d="M56 29h15v29H56Z"/></Outline><path fill="#e4b5a9" d="M30 16h14v4H30Z"/><path fill="#e1d7d1" d="M21 38h29v5H21Z"/><path fill={RED} d="M59 34h8v4h-8m0 4h4v11h-4m4-5h4v5h-4Z"/><Spark x={7} y={13} color="#bca5c3"/></>;
    case "party-popper":
      return <><Outline><path fill="#c8a1bc" d="m21 64 5-38 31 26Z"/><path fill="#deb777" d="m22 28 9-10 34 29-9 10Z"/></Outline><path fill="#f1d5a5" d="m25 38 7-5 8 7-14 9Zm-2 16 8-6 9 6-13 7Z"/><path fill={BLUE} d="M47 8h6v11h-6m18 17h7v6h-7Z"/><path fill={RED} d="M60 14h7v7h-7m-28-9h5v5h-5Z"/><Spark x={61} y={1}/></>;
    case "pea-shooter":
      return <><Outline><path fill="#8ba96e" d="M23 24h28v7h15v18H49v7H31V42h-8Z"/><path fill="#b3c594" d="M59 28h13v25H59Z"/></Outline><path fill="#476c4f" d="M63 34h5v13h-5Z"/><path fill="#769561" d="M32 51h8v14H21v-8h11Z"/><path fill="#a6bf85" d="M31 59h20v8H31m-12-8h11v8H19Z"/><path fill="#ecedca" d="M29 28h5v6h-5Z"/><path fill={GREEN} d="M66 14h7v7h-7Z"/></>;
    case "popcorn-popper":
      return <><Outline><path fill="#efe1b8" d="M18 26h42l-5 35H23Z"/></Outline><path fill={RED} d="m23 29 6 30h7l-2-30Zm19 0-1 30h7l5-30Z"/><path fill="#f9edcc" d="M18 27V16h9v-6h12v7h10v-5h12v15Z"/><path fill="#dfc184" d="M22 19h7v4h-7m12-7h6v5h-6m10 2h8v4h-8Z"/><path fill={CREAM} d="M63 6h8v9h-8m-51 0h7v7h-7Z"/><Grip color="#c28f7b"/></>;
    case "toy-camera":
      return <><Grip color="#95b5ac"/><Outline><path fill="#a3bec0" d="M12 28h54v30H12Z"/><path fill="#bd9bb7" d="M20 21h17v7H20Z"/><path fill="#84919b" d="M49 34h23v18H49Z"/></Outline><path fill="#d3d8ce" d="M18 35h20v15H18Z"/><path fill="#788d93" d="M23 38h11v9H23Z"/><path fill="#e8d9ba" d="M55 36h13v14H55Z"/><path fill="#a8c2cc" d="M59 39h6v8h-6Z"/><path fill={RED} d="M17 23h7v4h-7Z"/><Spark x={58} y={11}/></>;
    case "toothpaste-popper":
      return <><Grip color="#9baeb4"/><Outline><path fill="#e2e7d7" d="M14 29h41v5h11v17H15Z"/><path fill="#83adaf" d="M60 33h12v20H60Z"/></Outline><path fill={RED} d="m20 32 9-1 21 18H38Z"/><path fill="#8eb6c4" d="M22 34h11v4H22m-6 4h12v4H16Z"/><path fill="#bdc4b5" d="M15 27h5v27h-5Z"/><path fill="#b8d5d3" d="M66 20h7v8h-7m-8-7h9v5h-9Z"/></>;
    case "soda-shaker":
      return <><Grip color="#ba8479"/><Outline><path fill="#8eb5a3" d="M17 24h38v35H17Z"/><path fill="#b5c5b8" d="M19 19h34v7H19m0 31h34v7H19Z"/></Outline><path fill="#e6dfb5" d="M22 31h28v19H22Z"/><path fill="#d9b75e" d="M28 34h15v13H28Z"/><path fill="#eee9c9" d="M31 36h8v8h-8Z"/><path fill="#b7d1c4" d="M51 15h11v7H51m9-17h7v7h-7m6 20h7v7h-7Z"/><path fill={INK} d="M29 19h11v3H29Z"/></>;
    case "confetti-calculator":
      return <><Grip color="#b096ae"/><Outline><path fill="#b4a9c1" d="M18 16h37v43H18Z"/><path fill="#ddc291" d="M52 29h17v18H52Z"/></Outline><path fill="#d8dfbc" d="M23 22h26v10H23Z"/><path fill={INK} d="M31 24h3v5h-3m5-5h3v5h-3m5-5h3v5h-3Z"/><path fill="#eee3d2" d="M23 37h6v6h-6m10-6h6v6h-6m10-6h6v6h-6m-26 4h6v6h-6m10-6h6v6h-6m10-6h6v6h-6Z"/><path fill={RED} d="M64 14h6v6h-6Z"/><path fill={BLUE} d="M64 54h7v5h-7Z"/></>;
    case "tissue-launcher":
      return <><Grip color="#a8b6a1"/><Outline><path fill="#d5b79e" d="M13 33h46v25H13Z"/><path fill="#c5a588" d="M58 36h12v18H58Z"/><path fill="#f4eddb" d="M27 34V18h7v-8h12v15h8v10Z"/></Outline><path fill="#bbc9bb" d="M18 41h17v10H18m7-7h5v4h-5Z"/><path fill="#ece1c5" d="M40 42h12v3H40m0 6h12v3H40Z"/><path fill="#d9d7c7" d="M35 18h4v14h-4Z"/><path fill="#f7efd9" d="M64 23h9v8h-9Z"/></>;
    case "rainbow-sneeze-horn":
      return <><Outline><path fill="#c7a0be" d="M12 37h22V26h16V15h18v42H50V47H34v8H12Z"/><path fill="#d9c582" d="M63 14h10v45H63Z"/></Outline><path fill="#8cbeb8" d="M17 40h17v7H17Z"/><path fill="#e5c879" d="M37 31h12v10H37Z"/><path fill="#de9a91" d="M52 23h10v10H52Z"/><path fill="#adb5d3" d="M52 36h10v13H52Z"/><path fill="#9fbcb1" d="M15 18h5v5h-5Z"/><Spark x={35} y={8} color="#cfabc8"/></>;
    case "galactic-pudding-popper":
      return <><Grip color="#a89aba"/><Outline><path fill="#ecd097" d="M24 22h29l8 31H16Z"/><path fill="#b98867" d="M23 20h30v10H23Z"/><path fill="#a6bac7" d="M12 51h53v10H12Z"/></Outline><path fill="#fff0c0" d="M25 32h8v13h-8Z"/><path fill="#c79e79" d="M46 31h6v15h-6Z"/><Face x={31} y={34}/><path fill="#d0a6c7" d="M8 40h9v5h-9m43-31h13v6H51Z"/><Spark x={59} y={30}/><Spark x={13} y={8} color="#a2b9ce"/></>;
  }
  const exhaustiveArt: never = art;
  return exhaustiveArt;
}

export function ComicWeaponDrawing({ art }: { art: ComicWeaponArt }) {
  return <g data-comic-weapon={art}><ComicProp art={art}/></g>;
}
