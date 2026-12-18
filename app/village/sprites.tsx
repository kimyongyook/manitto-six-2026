import { NAMES, type ParticipantName } from "@/lib/shared";
import { getCosmetic, type PublicAppearance } from "@/lib/progression-catalog";
import { AvatarComicCostume, AvatarHat, AvatarMask, CostumeEmblem, InstrumentSprite } from "./equipment-art";
import { WeaponSprite } from "./adventure-art";
import { usePeperoEvent } from "./pepero-context";
import { PeperoAvatarAccessory, PeperoWeaponSprite } from "./pepero-art";
import { PEPERO_OUTFITS, peperoWeaponFor } from "@/lib/pepero-event";
import { MAP_OBJECTS, WORLD_HEIGHT, WORLD_WIDTH, type Direction } from "@/lib/village";

const PALETTES = [
  { coat: "#63846b", scarf: "#d5a36b", hair: "#665149", hat: "#e7c58d" },
  { coat: "#a96c67", scarf: "#f0d6ad", hair: "#614c45", hat: "#d99d82" },
  { coat: "#718b9a", scarf: "#ddb77b", hair: "#574f4c", hat: "#a7b8bb" },
  { coat: "#ac8c58", scarf: "#ebe0ba", hair: "#75604a", hat: "#d8c49b" },
  { coat: "#85856d", scarf: "#c28b71", hair: "#5c4f47", hat: "#c0c7a7" },
  { coat: "#9f8297", scarf: "#e7caaa", hair: "#695248", hat: "#d8b8ba" },
];

function AvatarHead({ direction, hair }: { direction: Direction; hair: string }) {
  if (direction === "left" || direction === "right") return <g data-avatar-head="profile" transform={direction === "left" ? "translate(32 0) scale(-1 1)" : undefined}>
    {/* One right-facing profile, mirrored as a whole: hair stays at the back. */}
    <path d="M9 8h13v3h3v5h1v8h-4v3H10v-3H6V13h3Z" fill={hair}/>
    <path d="M17 13h7v3h2v3h2v3h-3v3h-4v2h-6V15h2Z" fill="#f2cfaf"/>
    <path d="M18 14h6v3h-6Z" fill="#f8ddc1"/>
    <path d="M9 11h13v3h-4v3h-3v5h-3v3H8V14h1Z" fill={hair}/>
    <path d="M12 18h4v5h-4Z" fill="#edc4a4"/><path d="M13 19h2v2h-2Z" fill="#ca9b7f"/>
    <path d="M22 18h2v3h-2Z" fill="#514b42"/>
    <path d="M20 22h4v2h-4Z" fill="#d994843d"/>
    <path d="M23 24h2v1h-2Z" fill="#b98169"/>
    <path d="M8 15h2v7H8Z" fill="#ffffff0d"/>
  </g>;
  return <g data-avatar-head={direction === "up" ? "back" : "front"}>
    <path d="M8 8h16v3h3v13h-3v3H8v-3H5V11h3Z" fill={hair}/>
    {direction === "up" ? <><path d="M9 16h2v7H9m10-6h2v7h-2Z" fill="#ffffff0a"/><path d="M12 25h8v2h-8Z" fill="#0000000a"/></> : <>
      <path d="M9 13h14v2h3v8h-3v3H9v-3H6v-8h3Z" fill="#f2cfaf"/>
      <path d="M10 14h12v2H10Z" fill="#f8ddc1"/>
      <path d="M6 12h4v8H6m16-8h4v8h-4M9 11h14v3h-7v2h-3v-2H9Z" fill={hair}/>
      <path d="M10 18h2v3h-2m10-3h2v3h-2Z" fill="#514b42"/>
      <path d="M8 22h4v2H8m12-2h4v2h-4Z" fill="#d994843d"/>
      <path d="M15 23h3v1h-3Z" fill="#b98169"/>
    </>}
  </g>;
}

export function WinterSprite({ name, direction, wave = false, appearance }: { name: ParticipantName; direction: Direction; wave?: boolean; appearance?: PublicAppearance }) {
  const festival = usePeperoEvent();
  const outfit = festival.active ? PEPERO_OUTFITS.find(item => item.id === festival.outfits.find(person => person.name === name)?.outfitId) : undefined;
  const colors = PALETTES[NAMES.indexOf(name)];
  const back = direction === "up";
  const worn = appearance?.name === name ? appearance : undefined;
  const wardrobe = outfit ? undefined : worn;
  const hat = getCosmetic(wardrobe?.equipped.hat), top = getCosmetic(wardrobe?.equipped.top);
  const mask = getCosmetic(wardrobe?.equipped.mask);
  const bottom = getCosmetic(wardrobe?.equipped.bottom), shoes = getCosmetic(wardrobe?.equipped.shoes), gloves = getCosmetic(wardrobe?.equipped.gloves);
  const coat = outfit ? ["#795044", "#e89cad", "#8cc5ac", "#efdfbb"][outfit.variant] : top?.color ?? colors.coat, scarf = top?.trim ?? colors.scarf;
  const weaponX = direction === "left" ? -7 : 20;
  const instrumentX = direction === "left" ? 19 : -8;
  const weapon = festival.active ? <svg x={weaponX - 2} y="17" width="24" height="29" viewBox="0 0 80 80" overflow="visible"><PeperoWeaponSprite variant={peperoWeaponFor(name).variant}/></svg> : worn?.weaponId ? <svg x={weaponX} y="22" width="20" height="23" viewBox="0 0 80 80" overflow="visible"><WeaponSprite id={worn.weaponId}/></svg> : null;
  return <svg className={`winter-sprite facing-${direction} ${wave ? "is-waving" : ""}`} viewBox="0 0 32 44" overflow="visible" shapeRendering="crispEdges" aria-hidden="true">
    <ellipse cx="16" cy="41" rx="11" ry="2" fill="#45644e29"/>
    {!back && worn?.instrumentCatalogId ? <InstrumentSprite id={worn.instrumentCatalogId} x={instrumentX} y="15" width="23" height="28"/> : null}
    {back ? weapon : null}
    <path d="M9 33h6v6H9zm9 0h6v6h-6Z" fill={bottom?.color ?? "#5f6255"}/>
    {bottom ? <path d="M9 36h6v2H9m9-2h6v2h-6Z" fill={bottom.trim}/> : null}
    {bottom?.comicTheme ? <AvatarComicCostume item={bottom} direction={direction}/> : null}
    <path d="M8 38h7v3H8zm10 0h7v3h-7Z" fill={shoes?.color ?? "#665448"}/>
    {shoes ? <path d="M8 40h7v2H8m10-2h7v2h-7Z" fill={shoes.trim}/> : null}
    {shoes?.comicTheme ? <AvatarComicCostume item={shoes} direction={direction}/> : null}
    <path d={top || bottom ? "M9 24h14v3h3v8H7v-8h2Z" : "M9 24h14v3h3v11H7V27h2Z"} fill={coat}/><path d="M9 27h3v7H9zm11 0h3v7h-3Z" fill="#ffffff15"/>
    <path d="M15 29h2v6h-2Z" fill="#ffffff38"/><path d="M15 30h2v2h-2zm0 4h2v1h-2Z" fill={top?.trim ?? "#f0ddb5"}/>
    {top && !back ? <g transform="translate(10 30) scale(.45)" color={top.trim}><CostumeEmblem bossId={top.bossId}/></g> : null}
    {top?.comicTheme ? <AvatarComicCostume item={top} direction={direction}/> : null}
    {!back ? weapon : null}
    <g className="sprite-hand"><path d="M5 26h5v8H5Z" fill={coat}/><path d="M5 33h5v4H5Z" fill={gloves?.color ?? "#edc4a4"}/>{gloves ? <path d="M5 32h5v2H5Z" fill={gloves.trim}/> : null}</g><path d="M23 27h4v8h-4Z" fill={coat}/><path d="M23 34h4v3h-4Z" fill={gloves?.color ?? "#edc4a4"}/>{gloves ? <path d="M23 33h4v2h-4Z" fill={gloves.trim}/> : null}
    {gloves?.comicTheme ? <AvatarComicCostume item={gloves} direction={direction}/> : null}
    {back && worn?.instrumentCatalogId ? <InstrumentSprite id={worn.instrumentCatalogId} x="3" y="19" width="25" height="26"/> : null}
    <AvatarHead direction={direction} hair={colors.hair}/>
    {mask ? <AvatarMask item={mask} direction={direction}/> : null}
    {outfit ? null : hat ? <AvatarHat item={hat} direction={direction}/> : <><path d="M9 6h14v2h3v7H6V8h3Z" fill={colors.hat}/><path d="M5 12h22v4H5Z" fill="#e9e2c9"/><path d="M13 2h6v6h-6Z" fill="#eee4cc"/></>}
    {!top?.comicTheme ? <><path d="M8 26h16v4H8Z" fill={scarf}/><path d={back ? "M10 29h4v5h-4Z" : "M18 29h4v6h-4Z"} fill={scarf}/></> : null}
    {outfit ? <PeperoAvatarAccessory variant={outfit.variant} direction={direction}/> : null}
  </svg>;
}

function Lantern({ x, y }: { x: number; y: number }) {
  return <g transform={`translate(${x} ${y})`}><rect x="-7" y="-3" width="22" height="28" fill="#f5d89c18"/><path d="M2-5h4v7H2M-2 2h12v3H-2M-2 16h12v3H-2" fill="#6b7355"/><rect x="0" y="5" width="8" height="11" fill="#efd085"/><rect x="3" y="6" width="3" height="8" fill="#fff0bf"/></g>;
}

function FlowerPatch({ x, y, pink = false }: { x: number; y: number; pink?: boolean }) {
  return <g transform={`translate(${x} ${y})`}><path d="M0 16h35v3H0M3 12h29v4H3" fill="#aabd973d"/>{[2, 13, 25].map((flowerX, i) => <g key={flowerX} transform={`translate(${flowerX} ${i % 2 ? 3 : 0})`}><path d="M4 6h2v8H4M0 9h4v3H0M6 7h4v3H6" fill="#81966c"/><path d="M2 0h6v2h2v5H0V2h2Z" fill={pink ? "#d99c9c" : "#eee5c1"}/><rect x="3" y="2" width="4" height="3" fill="#ddb267"/></g>)}</g>;
}

function House({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const w = width * 32, h = height * 32, cafe = x > WORLD_WIDTH / 2;
  const roof = cafe ? "#aa7771" : "#557760";
  return <g transform={`translate(${x * 32} ${y * 32})`}>
    <rect x="3" y={h - 5} width={w - 6} height="10" rx="5" fill="#596f4930"/>
    <rect x={w - 43} y="-6" width="15" height="30" fill={cafe ? "#ac8b73" : "#8f9b82"}/><rect x={w - 46} y="-8" width="21" height="5" fill="#f0eee1"/>
    <path d={`M${w - 34} -15h7v-4h-7m4-6h9v-3h-9`} fill="#f2f0e380"/>
    <path d={`M8 ${h * .42}h${w - 16}v${h * .58 - 4}H8Z`} fill="#d1b188"/><path d={`M14 ${h * .45}h${w - 28}v${h * .55 - 10}H14Z`} fill={cafe ? "#f0ddbf" : "#eddbc0"}/>
    <path d={`M14 78h${w - 28}M14 88h${w - 28}`} stroke="#d9bd96" strokeWidth="2"/>
    <path d={`M2 ${h * .43} 12 ${h * .2} 22 ${h * .2} 22 ${h * .08} ${w - 22} ${h * .08} ${w - 22} ${h * .2} ${w - 12} ${h * .2} ${w - 2} ${h * .43}Z`} fill={roof}/>
    <path d={`M25 24h${w - 50}M16 34h${w - 32}`} stroke={cafe ? "#c58f84" : "#78947a"} strokeWidth="2"/>
    <path d={`M12 ${h * .18}h10v${-h * .12}h${w - 44}v${h * .12}h10v8H12Z`} fill="#eef0e3"/>
    <rect x="1" y={h * .4} width={w - 2} height="8" rx="2" fill={cafe ? "#8c615c" : "#3f604e"}/>
    <path d={`M10 47 36 51 62 47M${w - 62} 47l26 4 26-4`} fill="none" stroke="#668065" strokeWidth="3"/>
    {[19, 34, 49, w - 49, w - 34, w - 19].map((lightX, i) => <rect key={lightX} x={lightX} y={i % 3 === 1 ? 50 : 47} width="3" height="4" fill={i % 2 ? "#e9bd70" : "#c88878"}/>)}
    {[20, w - 43].map((windowX) => <g key={windowX}><rect x={windowX} y={h * .55} width="25" height="26" fill="#997b5a"/><rect x={windowX + 3} y={h * .55 + 3} width="19" height="20" fill="#eabd71"/><rect x={windowX + 4} y={h * .55 + 4} width="7" height="8" fill="#f6daa0"/><path d={`M${windowX + 12} ${h * .55 + 3}v20m-9-10h18`} stroke="#a18157" strokeWidth="2"/><rect x={windowX - 2} y={h * .55 + 26} width="29" height="4" fill="#b28c64"/><path d={`M${windowX + 1} 82h23v6h-23`} fill={cafe ? "#a77f67" : "#7c9473"}/><path d={`M${windowX + 3} 80h5v4h-5m7-3h4v3h-4m6-4h5v4h-5`} fill="#d69b91"/></g>)}
    <rect x={w / 2 - 11} y={h - 35} width="22" height="31" fill="#8e6c50"/><rect x={w / 2 - 7} y={h - 31} width="14" height="14" fill="#d9b577"/><rect x={w / 2 + 5} y={h - 15} width="3" height="3" fill="#f3dcaa"/><rect x={w / 2 - 16} y={h - 4} width="32" height="6" fill="#b7b49b"/>
    <rect x={w / 2 - 33} y="47" width="66" height="15" rx="1" fill="#fff0d4"/><rect x={w / 2 - 31} y="49" width="62" height="11" fill="none" stroke="#d3bd93"/>
    <text x={w / 2} y="57" textAnchor="middle" fontSize="7" fill={cafe ? "#94685f" : "#607850"} fontFamily="sans-serif">{cafe ? "작은 겨울 찻집" : "마니또 우체국"}</text>
    <Lantern x={59} y={66}/><Lantern x={w - 67} y={66}/>
    {cafe ? <g transform="translate(84 23)"><path d="M0 0h17v10H2v-2H0Zm17 2h5v5h-5" fill="#f6e5c3"/><path d="M0 12h22" stroke="#e9cc9f" strokeWidth="2"/><path d="M4-8v5m6-7v6" stroke="#f3e5ce" strokeWidth="2"/></g> : <g transform="translate(84 25)"><rect width="24" height="14" fill="#f1dfbb"/><path d="m0 0 12 8L24 0M0 14l8-6m16 6-8-6" stroke="#a7b194" strokeWidth="2" fill="none"/></g>}
  </g>;
}

export function WinterGround() {
  return <svg className="winter-ground" viewBox={`0 0 ${WORLD_WIDTH * 32} ${WORLD_HEIGHT * 32}`} aria-hidden="true" shapeRendering="crispEdges"><defs>
    <pattern id="village-snow-pattern" width="64" height="64" patternUnits="userSpaceOnUse"><rect width="64" height="64" fill="#dce5d0"/><path d="M8 12h5v2H8zm32 32h6v2h-6zm11-19h3v3h-3ZM20 52h3v3h-3Z" fill="#f0f1e4"/><path d="M13 43h3v5h-3zm4 2h3v3h-3Z" fill="#cbd7bd"/></pattern>
    <pattern id="village-path-pattern" width="48" height="36" patternUnits="userSpaceOnUse"><rect width="48" height="36" fill="#e6d8b9"/><path d="M4 8h17v2H4zm22 21h16v2H26Z" fill="#d3c3a2"/><path d="M8 11h12v1H8zm20 21h11v1H28Z" fill="#f3e7cf"/></pattern>
  </defs>
    <rect width="768" height="512" fill="url(#village-snow-pattern)"/><path d="M0 251h768v74H0ZM349 0h70v512h-70Z" fill="url(#village-path-pattern)"/>
    <path d="M8 8h752v496H8Z" fill="none" stroke="#a7b997" strokeWidth="5"/><path d="M16 14h736M16 498h736" stroke="#ecedde" strokeWidth="4"/>
    {Array.from({length: 23}, (_, index) => <g key={index}><rect x={20 + index * 32} y="4" width="5" height="19" fill="#b0b99c"/><rect x={20 + index * 32} y="1" width="5" height="5" fill="#f1f0e4"/><rect x={20 + index * 32} y="489" width="5" height="22" fill="#b0b99c"/><rect x={20 + index * 32} y="486" width="5" height="5" fill="#f1f0e4"/></g>)}
    {/* Quiet edges leave the play space clear; only interactive objects occupy the paths. */}
    <FlowerPatch x={40} y={40} pink/><FlowerPatch x={690} y={40}/>
    <FlowerPatch x={40} y={454}/><FlowerPatch x={690} y={454} pink/>
    <g transform="translate(292 103)"><ellipse cx="9" cy="35" rx="13" ry="3" fill="#71886123"/><rect x="7" y="19" width="5" height="16" fill="#8a8268"/><path d="M0 4h3V1h13v3h3v19H0Z" fill="#bd8277"/><rect x="2" y="5" width="15" height="4" fill="#d49c8c"/><rect x="4" y="10" width="11" height="2" fill="#795b54"/><rect x="5" y="16" width="9" height="5" fill="#f1deba"/><path d="m5 16 4 3 5-3" fill="none" stroke="#c3987c"/><rect x="0" y="1" width="19" height="3" fill="#f0eddd"/></g>
    <g transform="translate(588 392)">
      <ellipse cx="35" cy="72" rx="43" ry="5" fill="#73815b25"/>
      <path d="M2 14h5v52H2m60-52h5v52h-5" fill="#8c7357"/>
      <path d="M-6 12 3 0h60l10 12v9H-6Z" fill="#66806a"/><path d="M-6 12h79v4H-6" fill="#f0e8cc"/>
      <path d="M5 3h10v18H5m12-18h10v18H27m12-18h10v18H49" fill="#d6d7b7"/>
      <path d="M-7 0h79v4H-7" fill="#f2edda"/>
      <rect x="11" y="-12" width="46" height="14" fill="#b28b62"/><rect x="13" y="-10" width="42" height="10" fill="#f1e2bf"/>
      <text x="34" y="-3" textAnchor="middle" fontFamily="sans-serif" fontSize="6" fill="#52674e">겨울 악기점</text>
      <path d="M0 45h68v22H0" fill="#b18d68"/><path d="M-3 43h74v5H-3" fill="#e1c99d"/><path d="M5 51h58v12H5" fill="#997a57"/>
      <path d="M7 55h50M7 59h50" stroke="#b9956b" strokeWidth="2"/>
      <path d="M14 21h5v20h-5m-7-11h19v12H7" fill="#a4776d"/><path d="M15 20h3v18h-3M12 33h10v6H12" fill="#e4d0a2"/>
      <path d="M31 33h28v10H31" fill="#687967"/><path d="M33 37h24v5H33" fill="#eee6ce"/><path d="M36 37h2v3h-2m5-3h2v3h-2m5-3h2v3h-2m5-3h2v3h-2" fill="#5b6253"/>
      <path d="M44 20h8v3h-5v7h-3v2h-4v-5h4Z" fill="#ddbf79"/>
      <path d="M5 67h9v5H5m40-5h9v5h-9" fill="#726c55"/>
      <g transform="translate(69 43)"><path d="M0 0h15v26H0" fill="#6f6c5b"/><path d="M3 3h9v7H3m-1 4h11v9H2" fill="#464f43"/><path d="M5 16h5v5H5" fill="#a4ad85"/></g>
    </g>
    {[[39, 183], [715, 188]].map(([x, y]) => <path key={`${x}-${y}`} d={`M${x} ${y - 4}v10m-5-5h10m-8-3 6 6m0-6-6 6`} stroke="#f5f3e7" strokeWidth="2"/>)}
    {MAP_OBJECTS.map((object, index) => object.kind === "house" ? <House key={index} {...object}/> : <g key={index} transform={`translate(${object.x * 32} ${object.y * 32})`}><ellipse cx={object.width * 16} cy={object.height * 32 - 3} rx={object.width * 14} ry="5" fill="#63805821"/><rect x={object.width * 16 - 4} y={object.height * 32 - 18} width="8" height="17" fill="#997c5c"/><path d={`M${object.width * 16} 2 ${object.width * 32 - 3} ${object.height * 32 - 12}H3Z`} fill="#658268"/><path d={`M${object.width * 16} 2 ${object.width * 16 + 7} 14h-14Z`} fill="#e9eee0"/><path d="M8 16h16v3H8M4 22h7v2H4m18-2h7v2h-7" fill="#dce7d5"/><rect x="9" y="22" width="3" height="3" fill="#ce9c78"/><rect x="21" y="17" width="3" height="3" fill="#e1bf7c"/></g>)}
    <text x="384" y="304" textAnchor="middle" fontFamily="serif" fontSize="11" fill="#aa9877" letterSpacing="3">OUR LITTLE WINTER</text>
  </svg>;
}

export function BoardSprite({ ideas = false }: { ideas?: boolean }) {
  return <svg viewBox="0 0 48 56" shapeRendering="crispEdges" aria-hidden="true"><ellipse cx="24" cy="53" rx="18" ry="3" fill="#5c725a22"/><path d="M9 30h5v23H9zm25 0h5v23h-5Z" fill="#917458"/><rect x="3" y="7" width="42" height="34" fill="#a5815c"/><rect x="6" y="10" width="36" height="28" fill={ideas ? "#d8c19e" : "#7b9476"}/><rect x="1" y="4" width="46" height="6" fill="#e9ebdd"/><rect x="10" y="15" width="13" height="16" fill="#f5ead0"/><rect x="26" y="17" width="12" height="15" fill="#ead9b7"/><path d="M13 20h7m-7 4h6m10-1h6m-6 4h5" stroke="#b5aa8a" strokeWidth="1.5"/><rect x="15" y="14" width="3" height="3" fill="#ba7b5e"/><rect x="30" y="16" width="3" height="3" fill="#769079"/></svg>;
}

export function StarSprite() {
  return <svg viewBox="0 0 24 26" shapeRendering="crispEdges" aria-hidden="true"><ellipse cx="12" cy="24" rx="7" ry="2" fill="#a58b5122"/><path d="M10 1h4v5h5v4h4v5h-6v6h-4v-3h-3v3H6v-6H1v-5h5V6h4Z" fill="#b28c47"/><path d="M10 1h4v5h5v4h4v3h-8v5h-2v-3h-3v3H8v-5H1v-3h5V6h4Z" fill="#f1ce71"/><path d="M10 5h3v4h-3Z" fill="#fff0b7"/></svg>;
}
