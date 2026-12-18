import { memo, type CSSProperties } from "react";
import { emptyEquipment, getInstrument, type InstrumentCatalogId, type PublicAppearance } from "@/lib/progression-catalog";
import type { ParticipantName } from "@/lib/shared";
import { InstrumentSprite } from "./equipment-art";
import { WinterSprite } from "./sprites";

/** A two-tile entrance: one third of the width of the village houses. */
export function RehearsalEntranceSprite() {
  return <svg className="jam-entrance-sprite" viewBox="0 0 64 72" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <ellipse cx="32" cy="67" rx="28" ry="4" fill="#5b71562b"/>
    <path d="M9 27h46v36H9Z" fill="#a88a68"/><path d="M12 29h40v31H12Z" fill="#dfc49c"/>
    <path d="M5 27 14 11h36l10 16v6H5Z" fill="#697c6d"/><path d="M9 24h47v4H9M17 15h31v3H17Z" fill="#8b9a7d"/>
    <path d="M12 10h40v4H12M5 27h55v4H5Z" fill="#f4edda"/>
    <path d="M26 2h4v7h-4v3h-5V7h5m5-7h10v3H31m7 0h3v6h-3v3h-5V7h5Z" fill="#c7a26c"/>
    <path d="M22 37h22v26H22Z" fill="#75644f"/><path d="M25 40h16v23H25Z" fill="#d7ae75"/>
    <path d="M28 42h10v10H28Z" fill="#f3df9f"/><path d="M32 42h2v10h-2Z" fill="#b38c5a"/><path d="M37 55h3v3h-3Z" fill="#f7e9bd"/>
    <path d="M13 35h7v14h-7Z" fill="#7c8f7c"/><path d="M15 37h3v9h-3Z" fill="#e8d798"/>
    <path d="M44 35h7v14h-7Z" fill="#7c8f7c"/><path d="M46 37h3v9h-3Z" fill="#e8d798"/>
    <path d="M18 31h29v8H18Z" fill="#f8ecd2"/><text x="32.5" y="36.6" textAnchor="middle" fontSize="4.7" fontFamily="sans-serif" fill="#596b57">겨울 합주실</text>
    <path d="M19 62h29v4H19m-3 4h35v3H16Z" fill="#b2b49b"/>
    <path d="M3 50h6v13H3m52-13h6v13h-6Z" fill="#77725b"/><path d="M4 52h4v3H4m0 3h4v3H4m52-9h4v3h-4m0 3h4v3h-4Z" fill="#b9be9c"/>
  </svg>;
}

function Amp({ x, y, small = false }: { x: number; y: number; small?: boolean }) {
  return <g transform={`translate(${x} ${y}) scale(${small ? .75 : 1})`}>
    <path d="M5 0h28v5H5M0 5h39v52H0Z" fill="#626258"/><path d="M4 9h31v42H4Z" fill="#444e47"/>
    <path d="M7 12h25v5H7Z" fill="#a59c79"/><path d="M9 13h2v2H9m4-2h2v2h-2m4-2h2v2h-2Z" fill="#e0c98c"/>
    <path d="M9 24h21v3h3v15h-3v3H9v-3H6V27h3Z" fill="#798174"/><path d="M12 28h15v3h3v8h-3v3H12v-3H9v-8h3Z" fill="#59675b"/><path d="M16 32h8v6h-8Z" fill="#8a907c"/>
    <path d="M4 55h7v4H4m24-4h7v4h-7Z" fill="#645944"/>
  </g>;
}

/** Static pixel scenery stays separate from the animated musicians. */
function RehearsalRoomDrawing() {
  return <svg className="jam-room-art" viewBox="0 0 768 460" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="jam-wood-floor" x="0" y="120" width="96" height="36" patternUnits="userSpaceOnUse"><path d="M0 0h96v36H0Z" fill="#c8a47b"/><path d="M0 0h96v2H0m0 16h96v2H0M28 0v16m39 2v18" stroke="#b48d65" strokeWidth="2"/><path d="M6 7h15m18 17h20m17-17h12" stroke="#d7b790" strokeWidth="2"/></pattern>
      <pattern id="jam-wall-panel" width="24" height="90" patternUnits="userSpaceOnUse"><path d="M0 0h24v90H0Z" fill="#799181"/><path d="M0 0h2v90H0m4-90h1v90H4Z" fill="#9aab8e"/></pattern>
      <pattern id="jam-rug" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 0h20v20H0Z" fill="#a36859"/><path d="m10 1 9 9-9 9-9-9Z" fill="none" stroke="#bd8970" strokeWidth="2"/></pattern>
    </defs>
    <path d="M0 0h768v460H0Z" fill="#5c6556"/><path d="M8 7h752v146H8Z" fill="#e1ceab"/>
    <path d="M8 13h752v109H8Z" fill="#eadbc0"/><path d="M8 94h752v61H8Z" fill="url(#jam-wall-panel)"/>
    <path d="M8 89h752v7H8m0 53h752v7H8Z" fill="#576e5d"/><path d="M8 94h752v3H8Z" fill="#b2b596"/>
    <path d="M8 157h752v295H8Z" fill="url(#jam-wood-floor)"/><path d="M8 156h752v7H8Z" fill="#927657"/>
    <path d="M8 13h752v6H8M8 7h9v445H8m743-445h9v445h-9M8 446h752v6H8Z" fill="#a38865"/>
    <path d="M25 26h718v3H25m-3-1 43 12 46-1 43 11 46-1 43 10 46-1 46 6 47-2 46 2 46-6 46 1 43-10 46 1 43-11 46 1 43-12" stroke="#a39e79" strokeWidth="2" fill="none"/>
    {[64, 154, 244, 334, 434, 524, 614, 704].map((x, index) => <g key={x}><path d={`M${x} ${index > 2 && index < 5 ? 51 : index > 0 && index < 7 ? 43 : 32}h4v9h-4Z`} fill="#c6a15e"/><path d={`M${x - 2} ${index > 2 && index < 5 ? 57 : index > 0 && index < 7 ? 49 : 38}h8v8h-8Z`} fill={index % 2 ? "#f3d898" : "#f7e8b7"}/></g>)}
    <g transform="translate(327 32)"><path d="M0 0h114v52H0Z" fill="#a88d68"/><path d="M4 4h106v44H4Z" fill="#f7e9cb"/><text x="57" y="24" textAnchor="middle" fontSize="13" fontFamily="serif" fontWeight="bold" fill="#4f6858">겨울 합주실</text><text x="57" y="39" textAnchor="middle" fontSize="6" letterSpacing="2" fontFamily="sans-serif" fill="#9d906c">SIX LITTLE SOUNDS</text></g>
    <g transform="translate(66 49)"><path d="M0 0h87v72H0Z" fill="#a88d69"/><path d="M5 5h77v62H5Z" fill="#688c95"/><path d="M8 8h71v55H8Z" fill="#9bb7b4"/><path d="M7 48h72v15H7Z" fill="#dbe2cf"/><path d="m19 49 9-19 10 19m13-1 10-22 10 22" fill="#749080"/><path d="M40 5h5v62h-5M5 33h77v4H5Z" fill="#dfca9e"/><path d="M-4 69h95v7H-4Z" fill="#c0a481"/><path d="M8 12h9v3H8m52 9h7v2h-7m-6-13h3v5h-3" fill="#e9e9d4"/></g>
    <g transform="translate(601 53)"><path d="M0 0h69v65H0Z" fill="#af956f"/><path d="M4 4h61v57H4Z" fill="#d8aa8c"/><path d="M17 12h35v5H17m4 5h27v3H21Z" fill="#f2dfb6"/><path d="M24 30h4v17h-4v4h-8v-8h8m4-16h17v4H28m13 0h4v15h-4v4h-8v-8h8Z" fill="#795f55"/><path d="M15 55h40" stroke="#f0d4a9" strokeWidth="2"/></g>
    <path d="M51 174h666v207H51Z" fill="#927257"/><path d="M51 174h666v194H51Z" fill="#dab78a"/><path d="M57 180h654v181H57Z" fill="#b48260"/>
    <path d="M76 185h616v173H76Z" fill="#e0c394"/><path d="M82 191h604v161H82Z" fill="url(#jam-rug)"/><path d="M87 196h594v151H87Z" fill="none" stroke="#d6b28a" strokeWidth="3"/>
    <path d="M76 191h-6m6 12h-6m6 12h-6m6 12h-6m6 12h-6m6 12h-6m6 12h-6m6 12h-6m6 12h-6m6 12h-6m6 12h-6m6 12h-6m622-144h6m-6 12h6m-6 12h6m-6 12h6m-6 12h6m-6 12h6m-6 12h6m-6 12h6m-6 12h6m-6 12h6m-6 12h6m-6 12h6m-6 12h6" stroke="#e0c394" strokeWidth="2"/>
    <path d="M62 368h643v5H62m275 8h94v9h-94m-11 0h116v9H326Z" fill="#b99b73"/><path d="M337 381h94v3h-94m-11 6h116v3H326Z" fill="#e5c998"/>
    <path d="M68 227h-8v138h89m550-138h9v138h-89M234 306v46h72m229-46v46h-72" fill="none" stroke="#77644e" strokeWidth="2"/>
    <Amp x={32} y={207}/><Amp x={697} y={207}/><Amp x={205} y={151} small/><Amp x={534} y={151} small/>
    <g transform="translate(28 350)"><path d="M0 25h36v37H0Z" fill="#b08a63"/><path d="M-3 23h42v7H-3Z" fill="#d2b181"/><path d="M9 10h5v17H9m10-25h5v25h-5m10-12h4v12h-4Z" fill="#759274"/><path d="M3 8h12v8H3m12-13h15v8H15m10 6h13v8H25Z" fill="#97ab81"/></g>
    <g transform="translate(682 363)"><path d="M0 12h54v35H0Z" fill="#a88865"/><path d="M3 15h48v29H3Z" fill="#d5bd95"/><path d="M7 21h40v4H7m0 8h29v3H7Z" fill="#b39773"/><path d="M15 0h25v12H15Z" fill="#6e8373"/><path d="M18 3h19v4H18Z" fill="#d5cd9d"/><path d="M3 45h6v5H3m36-5h6v5h-6Z" fill="#7f7157"/></g>
    <path d="M290 420h188v3H290Z" fill="#b28f6c"/><text x="384" y="438" textAnchor="middle" fill="#8a745a" fontSize="8" fontFamily="sans-serif" letterSpacing="3">STAY A LITTLE, PLAY TOGETHER</text>
  </svg>;
}

function JamMusicianDrawing({ name, instrumentCatalogId, appearance, playing, waiting, index, isYou }: {
  name: ParticipantName; instrumentCatalogId: InstrumentCatalogId; appearance?: PublicAppearance;
  playing: boolean; waiting: boolean; index: number; isYou: boolean;
}) {
  const instrument = getInstrument(instrumentCatalogId)!;
  const cleanAppearance: PublicAppearance = {name, equipped: appearance?.equipped ?? emptyEquipment(), weaponId:null, instrumentCatalogId:null};
  const style = {"--jam-seat": index, "--jam-note-delay": `${index * -.17}s`} as CSSProperties;
  return <div className={`jam-musician jam-family-${instrument.family} jam-seat-${index} ${playing ? "is-playing" : ""} ${isYou ? "is-you" : ""}`} style={style} aria-label={`${name}${isYou ? " (나)" : ""}, ${instrument.name}, ${playing ? "연주 중" : waiting ? "다음 마디에 시작" : "쉬는 중"}`}>
    <span className="jam-musician-status" aria-hidden="true">{playing ? "연주 중" : waiting ? "곧 시작" : "쉬는 중"}</span>
    <div className="jam-musician-art" aria-hidden="true">
      <WinterSprite name={name} direction="down" appearance={cleanAppearance}/>
      <div className="jam-playing-instrument"><InstrumentSprite id={instrumentCatalogId}/></div>
      {instrument.family === "drums" ? <div className="jam-drumsticks"><i/><i/></div> : null}
      {instrument.family === "keyboard" ? <div className="jam-piano-hands"><i/><i/></div> : null}
      {instrument.family === "mic" ? <span className="jam-vocal-wave"/> : null}
      <span className="jam-music-note note-one">♪</span><span className="jam-music-note note-two">♫</span>
    </div>
    <span className="jam-musician-name">{name}{isYou ? <small>나</small> : null}</span>
  </div>;
}

export const RehearsalRoomArt = memo(RehearsalRoomDrawing);
export const JamMusician = memo(JamMusicianDrawing);
