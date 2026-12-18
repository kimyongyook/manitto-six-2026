"use client";

import { useId, useRef, type CSSProperties, type PointerEvent } from "react";
import type { CareMotion } from "@/lib/puppy-care";
import "./puppy-care-scene.css";

type SceneProps = {
  activityId?: string;
  motion?: CareMotion;
  working?: boolean;
  celebrating?: boolean;
  /** Fraction of the selected activity completed, between zero and one. */
  progress?: number;
  onInteract?: () => void;
  disabled?: boolean;
  label?: string;
};

function Heart({ x = 0, y = 0, scale = 1 }: { x?: number; y?: number; scale?: number }) {
  return <path transform={`translate(${x} ${y}) scale(${scale})`} d="M0 5C-8-3-15 3-12 9C-10 13-4 17 0 20C4 17 10 13 12 9C15 3 8-3 0 5Z" />;
}

function PawPrint({ x = 0, y = 0, scale = 1 }: { x?: number; y?: number; scale?: number }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}><path d="M-7 4C-10 8-10 14-5 15C-2 16-1 14 1 14C3 14 5 16 8 14C12 12 9 7 7 4C4-1-3-2-7 4Z"/><ellipse cx="-9" cy="-4" rx="3.5" ry="5" transform="rotate(-22 -9 -4)"/><ellipse cx="-2" cy="-8" rx="3.5" ry="5"/><ellipse cx="6" cy="-7" rx="3.5" ry="5" transform="rotate(15 6 -7)"/><ellipse cx="12" cy="-1" rx="3" ry="4.5" transform="rotate(32 12 -1)"/></g>;
}

/** Small, locally drawn tools keep every activity recognizable without emoji rendering differences. */
export function CareActivityIcon({ id }: { id: string }) {
  let drawing;
  switch (id) {
    case "pet": drawing = <><path d="M10 24V14a2 2 0 0 1 4 0V7a2 2 0 0 1 4 0v6V9a2 2 0 0 1 4 0v5v-2a2 2 0 0 1 4 0v8c0 5-4 8-8 8s-7-2-9-5l-4-5a2 2 0 0 1 3-3l3 3" fill="#e8c3a2"/><path d="m4 9 1-3m1 5-3-1"/></>; break;
    case "praise": drawing = <><path d="M5 5h22v15H17l-6 5v-5H5Z" fill="#e9d89e"/><path d="m16 8 1.5 3.4 3.5.3-2.7 2.5.8 3.5-3.1-1.9-3.1 1.9.8-3.5-2.7-2.5 3.5-.3Z" fill="#b68a48" stroke="none"/></>; break;
    case "cuddle": drawing = <><Heart x={16} y={5} scale={.8}/><path d="M4 19c0 8 6 8 12 8s12 0 12-8M4 19l5 4m19-4-5 4" fill="none"/></>; break;
    case "massage": drawing = <><path d="M6 21c0-8 20-8 20 0v6H6Z" fill="#bbb5a7"/><path d="M9 5v9m7-11v9m7-7v9m-16-2 2 3 2-3m3-2 2 3 2-3m3 2 2 3 2-3" fill="none"/></>; break;
    case "water": drawing = <><path d="M5 19h22l-3 9H8Z" fill="#9fc5c7"/><path d="M16 3c-3 5-5 7-5 10a5 5 0 0 0 10 0c0-3-2-5-5-10Z" fill="#8eb9c9"/><path d="M13 13c0 2 1 3 2 3" stroke="#eff7ee" fill="none"/></>; break;
    case "meal": drawing = <><path d="M5 18h22l-3 10H8Z" fill="#c7aa83"/><ellipse cx="16" cy="18" rx="11" ry="3" fill="#8b6b4a"/><path d="m10 15 2-3 3 3m1-2 2-3 3 4m-1 2 3-2" fill="#b59261"/><PawPrint x={16} y={24} scale={.2}/></>; break;
    case "treat": drawing = <><path d="M11 9c-4-6-10 0-6 4c-4 4 2 10 6 5l9 6c3 6 10 1 6-4c4-4-2-10-6-5Z" fill="#d9ba7e"/><path d="m11 13 9 6" stroke="#b9965b"/></>; break;
    case "puzzle-feed": drawing = <><rect x="4" y="6" width="24" height="22" rx="5" fill="#9cb295"/><circle cx="11" cy="13" r="3" fill="#f2ddab"/><circle cx="21" cy="13" r="3" fill="#dba490"/><circle cx="11" cy="22" r="3" fill="#dba490"/><path d="M18 20h6v4h-6" fill="#e1c798"/></>; break;
    case "brush": drawing = <><path d="m8 26 7-10 5 3-8 10Z" fill="#b58a64"/><rect x="12" y="3" width="13" height="17" rx="5" transform="rotate(30 18 11)" fill="#d4b689"/><path d="m13 7 7 4m-9 0 7 4m-9 0 7 4" stroke="#8d7660"/></>; break;
    case "bath": drawing = <><path d="M4 17h24l-3 9H8ZM9 26v3m15-3v3" fill="#b9cecb"/><circle cx="11" cy="13" r="4" fill="#eff6ec"/><circle cx="17" cy="10" r="5" fill="#eff6ec"/><circle cx="23" cy="13" r="3" fill="#eff6ec"/><path d="M5 16V8c0-4 6-4 6 0" fill="none"/></>; break;
    case "paws": drawing = <><rect x="3" y="4" width="26" height="25" rx="6" fill="#e4d6ba"/><g fill="#9e836e" stroke="none"><PawPrint x={15} y={17} scale={.7}/></g></>; break;
    case "teeth": drawing = <><path d="M12 5c3-3 5 0 7-1c8-2 9 6 6 11l-3 8c-2 4-4 2-5-3c-1-4-3-4-4 0c-1 5-3 7-5 2L6 12c-1-5 2-8 6-7Z" fill="#fffdf5"/><path d="m4 28 16-16m-2 0 3-3m-2 5 3-3m-1 4 3-3" stroke="#8baa96" strokeWidth="3"/></>; break;
    case "walk": drawing = <><path d="M8 4c-8 7 0 14 8 8c6-5 13 3 6 7c-6 4-5 7-3 10" fill="none" stroke="#ba9272" strokeWidth="3"/><path d="m17 26 5-1 2 5-6 1Z" fill="#8ca48a"/></>; break;
    case "sniff": drawing = <><path d="M8 26C8 14 19 8 26 7c0 13-7 22-18 19Z" fill="#9cb88d"/><path d="m6 29 16-17M4 8c4-5 7-1 4 2m3-6c4-4 7 0 4 3" fill="none"/></>; break;
    case "fetch": drawing = <><circle cx="17" cy="18" r="10" fill="#dba78a"/><path d="M10 10c8 4 7 13 14 15M23 10c-8 4-7 13-13 15" fill="none" stroke="#fff0d4" strokeWidth="2"/><path d="m5 3 3 3M3 8h4"/></>; break;
    case "tug": drawing = <><path d="M5 9c-6-7 6-8 4 0l14 14c7-2 7 10 0 4L5 9Z" fill="#e4c6a3"/><path d="m8 9 3-2m0 6 3-3m0 6 3-3m0 6 3-3m0 6 3-3" stroke="#af7e71" strokeWidth="2"/></>; break;
    case "potty": drawing = <><path d="M7 13h18v15H7Z" fill="#b8c6a8"/><path d="M12 14V8a4 4 0 0 1 8 0v6" fill="none"/><path d="M12 24h9m-8-3h7m-5-3h3" stroke="#769573"/></>; break;
    case "bedding": drawing = <><path d="M3 20c0-11 26-11 26 0v7H3Z" fill="#b3bc9c"/><ellipse cx="16" cy="20" rx="10" ry="4" fill="#f0dcc0"/><path d="M5 19c2-9 20-9 22 0" fill="none"/></>; break;
    case "bowls": drawing = <><path d="M3 20h13l-2 8H5Zm14-5h12l-2 9h-8Z" fill="#c3b599"/><path d="m7 8 2-4 2 4 4 1-4 2-2 4-2-4-4-2Z" fill="#ead69d" stroke="none"/><circle cx="23" cy="7" r="3" fill="#b9d4d1"/></>; break;
    case "toys": drawing = <><circle cx="11" cy="21" r="8" fill="#d5a891"/><path d="M4 17c5 0 12 6 12 10" stroke="#fff0d4"/><path d="M19 7c-6-4-7 4-3 5c-2 6 6 8 8 3c7 0 6-8 1-8c0-6-7-5-6 0Z" fill="#a6bd9a"/></>; break;
    case "body-check": drawing = <><path d="M7 5v9a7 7 0 0 0 14 0V5M5 5h4m10 0h4m-9 16v3c0 6 12 6 12-1" fill="none"/><circle cx="26" cy="21" r="3" fill="#a7c2bd"/><Heart x={14} y={8} scale={.28}/></>; break;
    case "ears-eyes": drawing = <><path d="M3 19s6-9 13-9s13 9 13 9s-6 9-13 9S3 19 3 19Z" fill="#fff9e8"/><circle cx="16" cy="19" r="5" fill="#849d87"/><circle cx="16" cy="19" r="2" fill="#4e6259"/><path d="m22 3 2 2m4 1-1 3"/></>; break;
    case "nail-care": drawing = <><path d="m8 25 12-20 5 3-11 20Z" fill="#d8c4ad"/><path d="m12 19 6 3m-3-7 5 3m-3-7 5 3" stroke="#ad9b88"/><path d="m5 8 2-3m-4 6 3-1"/></>; break;
    case "vet-visit": drawing = <><rect x="4" y="10" width="24" height="18" rx="3" fill="#c0cbb5"/><path d="M11 10V6h10v4" fill="none"/><path d="M13 14h6v4h4v5h-4v4h-6v-4H9v-5h4Z" fill="#fff9e6" stroke="none"/></>; break;
    case "sit": drawing = <><path d="m16 3 12 8v17H4V11Z" fill="#e4d5b6"/><g fill="#a38c72" stroke="none"><PawPrint x={15} y={18} scale={.55}/></g></>; break;
    case "recall": drawing = <><path d="M7 13h14v11H7Z" fill="#bd9b7a"/><path d="M21 13h7v5h-7M7 13C-1 7 9 0 14 8" fill="none"/><path d="m23 6 2-3m2 6 3-1"/></>; break;
    case "carrier": drawing = <><rect x="3" y="10" width="26" height="19" rx="4" fill="#bfc9b1"/><path d="M11 10V6h10v4M7 17h2m2 0h2m2 0h2" fill="none"/><path d="M20 14h6v12h-6Z" fill="#e4dfc9"/><path d="M23 15v10"/></>; break;
    case "safe-home": drawing = <><path d="m3 15 13-11 13 11M6 13v15h20V13" fill="#e0c7a4"/><path d="M16 14c3 2 5 2 7 2c0 6-3 9-7 11c-4-2-7-5-7-11c2 0 4 0 7-2Z" fill="#9eaf93"/><path d="m12 20 3 3 5-5" fill="none" stroke="#fff7e3"/></>; break;
    case "paw": drawing = <><path d="m5 26 5-5 14-2 4 4-8 6-15-1Z" fill="#e6c2a1"/><g fill="#7f897c" stroke="none"><PawPrint x={16} y={12} scale={.62}/></g></>; break;
    case "foot": drawing = <><path d="M14 4h9l-1 14 6 5c3 4 0 6-4 6H12c-4 0-7-4-4-7l6-6Z" fill="#9ba98f"/><path d="m13 24 1 4m5-3 1 4" fill="none"/></>; break;
    case "roll": drawing = <><path d="M6 12a11 11 0 1 1-1 8M5 6l1 7 7-2" fill="none" stroke="#97ae8c" strokeWidth="2.5"/><g fill="#b3967b" stroke="none"><PawPrint x={16} y={17} scale={.46}/></g></>; break;
    case "spin": drawing = <><path d="M4 13c2-9 22-9 24 0m-4-5 4 5-6 2M28 21c-2 9-22 9-24 0m4 5-4-5 6-2" fill="none" stroke="#b9987d" strokeWidth="2.5"/><path d="m16 9 2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="#e5ca8c" stroke="none"/></>; break;
    case "bow": drawing = <><path d="M6 26h20M11 23l3-13 9 5 3 8m-12-13-7 6 3 4" fill="none" strokeWidth="3" stroke="#9cae8e"/><circle cx="16" cy="6" r="3" fill="#d3b795"/></>; break;
    case "high-five": drawing = <><g fill="#afbb9e" stroke="none"><PawPrint x={12} y={17} scale={.72}/></g><path d="m23 7 3-3m-1 9h5m-8-11V0" stroke="#cfaa72" strokeWidth="2"/><path d="m19 25 8-5 3 5-5 6Z" fill="#e3c1a1"/></>; break;
    case "wait": drawing = <><circle cx="16" cy="16" r="12" fill="#d2d9b9"/><path d="M13 9v14m6-14v14" stroke="#849576" strokeWidth="3.5"/></>; break;
    case "play-dead": drawing = <><path d="M7 24c-6-3-3-10 2-9l12 1c7-2 11 4 6 8Z" fill="#969c8d"/><path d="m13 15-1-8m7 9 2-8m-9 0-3-3m12 3 3-3" stroke="#969c8d" strokeWidth="3"/><path d="m6 19 3 2m-3 0 3-2" stroke="#f8f0dc"/></>; break;
    case "ear-sniff": drawing = <><path d="M10 27C3 21 4 5 13 4c12-1 14 11 7 18c-4 3-3 5-6 5" fill="#b6bca7"/><path d="M12 19c-5-7 4-12 7-7c2 3-5 5-3 9m8 3q5-3 3-7m1 11q4-3 3-7" fill="none"/></>; break;
    case "paw-sniff": drawing = <><g fill="#b0b79d" stroke="none"><PawPrint x={13} y={15} scale={.74}/></g><path d="M20 25q6-1 3-6m3 10q7-4 2-9" fill="none"/><path d="m6 27-3 2m9-2-1 4" stroke="#d5b17d"/></>; break;
    default: drawing = <g fill="#b3a18b" stroke="none"><PawPrint x={15} y={17} scale={.9}/></g>;
  }
  return <svg viewBox="0 0 32 32" fill="#e7b1a7" stroke="#776956" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className="puppy-care-activity-icon">{drawing}</svg>;
}

function Room({ outdoor, uid }: { outdoor: boolean; uid: string }) {
  return <>
    <rect width="520" height="260" rx="24" fill={outdoor ? "#edf0da" : "#f5eddb"}/>
    {outdoor ? <>
      <path d="M0 117Q65 98 130 114T260 113T390 109T520 119V260H0Z" fill="#dce4c7"/>
      <path d="M0 151Q122 123 250 154T520 149V260H0Z" fill="#cedab8"/>
      <path className="puppy-scene-path" d="M0 193Q117 159 250 192T520 188V260H0Z" fill="#e8d8b7"/>
      <g fill="#fff9e5"><ellipse cx="110" cy="53" rx="37" ry="13"/><circle cx="97" cy="46" r="16"/><circle cx="117" cy="42" r="19"/><ellipse cx="421" cy="71" rx="31" ry="11"/><circle cx="414" cy="61" r="14"/></g>
      <circle cx="370" cy="47" r="23" fill="#ebd18b"/><circle cx="370" cy="47" r="30" fill="#ebd18b" opacity=".16"/>
      <g stroke="#94ab79" strokeWidth="3" strokeLinecap="round"><path d="m43 158 5-9 3 8m408 18 4-10 5 9m-326 59 5-10 4 10m283 2 4-8 5 7"/></g>
      <g fill="#a5bc8b"><ellipse cx="43" cy="105" rx="28" ry="30"/><ellipse cx="27" cy="111" rx="24" ry="22"/><ellipse cx="478" cy="118" rx="33" ry="30"/><ellipse cx="507" cy="124" rx="23" ry="24"/></g>
      <g fill="#e7bc9b"><circle cx="76" cy="177" r="4"/><circle cx="438" cy="213" r="4"/></g><g fill="#f7e9bc"><circle cx="77" cy="176" r="1.5"/><circle cx="438" cy="212" r="1.5"/></g>
      <g className="puppy-scene-travel-marks" stroke="#c3b18e" strokeWidth="3" strokeLinecap="round"><path d="M104 215h25m-44-13h18m291 32h21m10-18h13"/></g>
    </> : <>
      <path d="M0 170H520V260H0Z" fill="#e8d9bf"/><path d="M0 171H520" stroke="#d4c1a4" strokeWidth="5"/>
      <g stroke="#d7c4a6" strokeWidth="1.2" opacity=".7"><path d="M0 211h520M0 246h520M88 173v38m163 0v35m164-73v38M70 246v14m352-14v14"/></g>
      <rect x="39" y="28" width="103" height="103" rx="10" fill="#c8b292"/><rect x="46" y="35" width="89" height="89" rx="6" fill="#cddbd4"/>
      <g clipPath={`url(#${uid}-window)`}><circle cx="112" cy="55" r="17" fill="#f4e3ad"/><path d="M45 111Q72 85 102 104T142 99V128H45Z" fill="#a9b99c"/><path d="M45 119Q91 104 136 116V129H45Z" fill="#bac8ac"/></g>
      <path d="M91 36v87M47 79h88" stroke="#f1e8d4" strokeWidth="4"/>
      <path d="M34 28h29l-5 72-25 9ZM147 28h-29l5 72 25 9Z" fill="#e8c5b2"/><path d="m42 30-3 64m11-63-4 64m94-64 2 63m-13-63 4 64" stroke="#d8ae99" strokeWidth="2" opacity=".65"/>
      <path d="M30 27h122" stroke="#a38a6e" strokeWidth="5" strokeLinecap="round"/>
      <rect x="176" y="38" width="40" height="49" rx="3" fill="#cbb393"/><rect x="181" y="43" width="30" height="39" rx="1" fill="#fff7e6"/><g fill="#bba084"><PawPrint x={195} y={62} scale={.57}/></g>
      <g transform="translate(446 72)"><circle r="24" fill="#c9b495"/><circle r="20" fill="#faf4e4"/><path d="M0-13V0l9 5" fill="none" stroke="#8c8b70" strokeWidth="2.5" strokeLinecap="round"/><circle r="2" fill="#8c8b70"/><path d="M0-17v2m0 30v2m-17-17h2m30 0h2" stroke="#c7b79b"/></g>
      <g transform="translate(450 149)"><path d="M-15 3h31l-5 27h-21Z" fill="#ba8f72"/><path d="M1 4V-32" stroke="#819675" strokeWidth="3"/><path d="M0-15c-22 2-26-13-20-18C-5-34 1-22 0-15Zm2-8c19 3 25-11 20-17C8-40 2-30 2-23Z" fill="#9dae85"/><path d="M1-2c-20 1-25-9-20-16C-5-18 1-9 1-2Z" fill="#b2bf98"/></g>
      <g transform="translate(68 180)"><path d="M-29-1h57l-4 35h-48Z" fill="#b6b794"/><path d="M-25 6h50m-46 8h42m-39 8h36" stroke="#969d7b" strokeWidth="1.5"/><circle cx="10" cy="-6" r="11" fill="#dbac90"/><path d="M5-15c12 4 3 16 12 17" fill="none" stroke="#f9dfb9" strokeWidth="2"/><path d="M-20-2c-6-8 1-13 7-6l8 9c8-2 9 7 3 9Z" fill="#efe1bf"/></g>
      <ellipse cx="271" cy="220" rx="145" ry="27" fill="#b1bb9e"/><ellipse cx="271" cy="220" rx="132" ry="21" fill="none" stroke="#d1d7ba" strokeWidth="1.5" strokeDasharray="5 4"/>
    </>}
  </>;
}

function Poodle() {
  return <g className="puppy-dog">
    <ellipse className="puppy-dog-shadow" cx="270" cy="218" rx="67" ry="11" fill="#657361" opacity=".18"/>
    <g className="puppy-dog-body">
      <g className="puppy-dog-tail" fill="#353b3a" stroke="#29302f" strokeWidth="2"><path d="M304 168q29-15 26-35q-2-8 4-11q10-6 15 4q6 14-4 25q-12 16-32 26Z"/><circle cx="337" cy="125" r="12"/><circle cx="343" cy="132" r="9"/><circle cx="329" cy="128" r="8"/><path d="M335 120q8-5 11 4" fill="none" stroke="#515754"/></g>
      <g className="puppy-dog-back-leg" fill="#303735" stroke="#272e2c" strokeWidth="2"><path d="M291 172c15-2 26 7 25 19l-1 20h-20l-8-20Z"/><ellipse cx="307" cy="212" rx="14" ry="8"/><circle cx="302" cy="210" r="6"/><circle cx="312" cy="210" r="6"/></g>
      <g className="puppy-dog-back-leg-other" fill="#404744" stroke="#303735" strokeWidth="2"><path d="M276 178h18l-1 28h-19Z"/><ellipse cx="281" cy="211" rx="13" ry="7"/></g>
      <path d="M231 148c9-13 31-11 43-3c12-8 34-2 41 13c12 13 8 33-5 40c-17 9-53 7-68-1c-17-5-26-20-20-35Z" fill="#3b4240" stroke="#29302f" strokeWidth="2.5"/>
      <g fill="#424947"><circle cx="230" cy="162" r="10"/><circle cx="234" cy="178" r="10"/><circle cx="246" cy="151" r="11"/><circle cx="269" cy="151" r="12"/><circle cx="289" cy="153" r="11"/><circle cx="307" cy="160" r="11"/><circle cx="312" cy="178" r="10"/></g>
      <g className="puppy-dog-front-leg-other" fill="#3b4240" stroke="#29302f" strokeWidth="2"><path d="M248 178h18l-1 33h-20Z"/><ellipse cx="252" cy="214" rx="13" ry="7"/></g>
      <g className="puppy-dog-front-leg" fill="#424947" stroke="#2d3432" strokeWidth="2"><path d="M228 172c-9 4-9 20-7 31l2 10h21l1-28Z"/><ellipse cx="231" cy="214" rx="15" ry="8"/><circle cx="224" cy="211" r="6"/><circle cx="234" cy="210" r="7"/><path d="M224 215v3m8-4v4" fill="none" stroke="#68706a" strokeWidth="1.2"/></g>
      <g stroke="#57605a" strokeWidth="1.5" fill="none" opacity=".65"><path d="M266 163q-6-8 3-10m13 20q6-9 12-2m-37 15q-5 7 2 10m40-8q-1 8 6 8m-37-30q-2 7 4 7"/></g>
      <g className="puppy-dog-head">
        <g className="puppy-dog-ear puppy-dog-ear-far"><path d="M260 92c11-10 25-2 28 10l3 28c1 13-7 23-18 20c-11-3-16-18-16-31Z" fill="#282f2d" stroke="#222927" strokeWidth="2"/><circle cx="282" cy="133" r="11" fill="#313835"/><circle cx="276" cy="143" r="9" fill="#343b37"/></g>
        <path d="M215 85c12-17 43-17 55-1c18 10 20 39 7 56c-8 15-40 23-59 14c-17-4-28-18-27-36c-1-14 9-29 24-33Z" fill="#3b4240" stroke="#272e2c" strokeWidth="2.5"/>
        <g fill="#454c48"><circle cx="207" cy="102" r="13"/><circle cx="218" cy="87" r="14"/><circle cx="237" cy="81" r="15"/><circle cx="255" cy="85" r="14"/><circle cx="270" cy="97" r="13"/><circle cx="278" cy="111" r="11"/></g>
        <g className="puppy-dog-ear puppy-dog-ear-near" stroke="#262d2a" strokeWidth="2"><path d="M207 94c-13-9-28 0-29 14l-1 27c-2 14 9 26 21 21c13-5 15-27 14-39Z" fill="#303734"/><circle cx="180" cy="124" r="8" fill="#353c38" stroke="none"/><circle cx="180" cy="139" r="9" fill="#353c38" stroke="none"/><circle cx="188" cy="151" r="9" fill="#3b423d" stroke="none"/><path d="M191 106q-5 11-3 24m5 7q-6 6-1 11" stroke="#525b52" strokeWidth="1.5" fill="none"/></g>
        <g fill="none" stroke="#60675e" strokeWidth="1.6" opacity=".7"><path d="M221 91q-9-6-3-11m15 4q1-8 8-6m12 13q9-4 7-11m-46 25q-6-5-1-11m53 13q8-2 6-8"/></g>
        <g className="puppy-dog-eyes-open"><ellipse cx="226" cy="119" rx="8" ry="10" fill="#1a211e"/><ellipse cx="260" cy="116" rx="7.5" ry="9.5" fill="#1a211e"/><ellipse cx="228" cy="117" rx="3" ry="3.6" fill="#fff7dc"/><ellipse cx="262" cy="114" rx="2.8" ry="3.3" fill="#fff7dc"/><circle cx="223" cy="123" r="1.3" fill="#b1b39f"/><circle cx="257" cy="120" r="1.2" fill="#b1b39f"/></g>
        <g className="puppy-dog-eyes-happy" fill="none" stroke="#171e1a" strokeWidth="3.5" strokeLinecap="round"><path d="M218 119q8-8 16 0m19-3q7-7 14 0"/></g>
        <path d="M231 132c8-8 25-9 34-3c10 4 12 13 5 20c-4 7-15 11-25 10c-14 0-26-8-25-17c0-4 5-9 11-10Z" fill="#95968b"/>
        <g fill="#a9aa9d"><circle cx="228" cy="141" r="7"/><circle cx="234" cy="150" r="8"/><circle cx="246" cy="154" r="7"/><circle cx="259" cy="150" r="8"/><circle cx="268" cy="140" r="6"/></g>
        <path d="M240 134q8-6 16-2q5 3-2 8q-6 5-13 0q-5-3-1-6Z" fill="#202923"/><path d="M244 133q4-2 7-1" stroke="#6b7367" strokeWidth="1.7" strokeLinecap="round"/><path d="M248 141v5m0 0q-6 5-11 0m11 0q6 5 11-1" fill="none" stroke="#51594f" strokeWidth="2" strokeLinecap="round"/>
        <g className="puppy-dog-tongue"><path d="M242 146h13v7c0 8-12 9-13 1Z" fill="#d79991"/><path d="M248 148v7" stroke="#b87978" strokeWidth="1.2"/></g>
        <path d="M217 154q26 15 51-2l-3 10q-22 12-43 1Z" fill="#baa17a"/><path d="m232 161 9 5-8 8-6-10Z" fill="#b89369"/><circle cx="245" cy="168" r="5" fill="#e5c28b" stroke="#9c805e" strokeWidth="1.3"/><circle cx="245" cy="168" r="1.4" fill="#a48c69"/>
      </g>
    </g>
  </g>;
}

function SceneTools({ motion, activityId }: { motion: CareMotion; activityId?: string }) {
  return <g className="puppy-scene-tools">
    {(motion === "drink" || (motion === "eat" && activityId !== "treat" && activityId !== "puzzle-feed")) && <g className="puppy-bowl" transform="translate(-85 4)"><path d="M322 197h66l-8 25h-51Z" fill={motion === "drink" ? "#a3bebd" : "#cca887"} stroke="#9b9c83" strokeWidth="1.5"/><ellipse cx="355" cy="197" rx="33" ry="7" fill={motion === "drink" ? "#8db7c2" : "#8c7151"}/>{motion === "eat" ? <g fill="#c7a273"><ellipse cx="339" cy="195" rx="5" ry="3"/><ellipse cx="352" cy="198" rx="5" ry="3"/><ellipse cx="366" cy="194" rx="5" ry="3"/><ellipse cx="361" cy="199" rx="4" ry="2"/></g> : <g className="puppy-water-ripple" fill="none" stroke="#d3e5df"><ellipse cx="355" cy="197" rx="22" ry="3"/><path d="m346 188 1-8m14 6 2-6"/></g>}<g fill="#eee3cd"><PawPrint x={355} y={211} scale={.35}/></g></g>}
    {motion === "eat" && activityId === "treat" && <g className="puppy-treat-tool"><ellipse cx="270" cy="216" rx="28" ry="7" fill="#e6d7ba"/><path d="M256 200c-5-7-11-1-7 3c-4 5 3 11 7 6l22 3c4 7 11 1 7-4c5-4-2-11-6-6Z" fill="#d5b27d" stroke="#ae8b5c" strokeWidth="1.5"/><path d="m261 204 13 2" stroke="#edd09b" strokeWidth="2"/></g>}
    {motion === "eat" && activityId === "puzzle-feed" && <g className="puppy-puzzle-tool"><path d="M236 197h68l7 23h-81Z" fill="#a7b995" stroke="#879f78" strokeWidth="1.5"/><g fill="#7e9772"><ellipse cx="248" cy="206" rx="8" ry="4"/><ellipse cx="270" cy="206" rx="8" ry="4"/><ellipse cx="292" cy="206" rx="8" ry="4"/><ellipse cx="258" cy="214" rx="8" ry="3"/><ellipse cx="281" cy="214" rx="8" ry="3"/></g><g fill="#d3b17f"><ellipse cx="270" cy="206" rx="4" ry="2"/><ellipse cx="280" cy="214" rx="4" ry="2"/></g></g>}
    {motion === "fetch" && <g className="puppy-fetch-ball"><circle cx="375" cy="200" r="14" fill="#d8a083" stroke="#b7836e" strokeWidth="1.5"/><path d="M366 189c15 5 2 20 18 22m0-22c-15 5-2 20-18 22" fill="none" stroke="#fae0b5" strokeWidth="2"/></g>}
    {motion === "tug" && <g className="puppy-tug-rope" strokeLinecap="round"><path d="M275 144q30-16 56-1q16 6 0 18q-25 11-56-17Z" fill="#d9a076" stroke="#b5815d" strokeWidth="1.5"/><path d="m301 140-2 9m16-7-2 10m8-3 2 7" stroke="#efc49b" strokeWidth="2"/><path d="M330 149q3-23 12-18q5 4-3 18q15-17 19-9q3 6-18 13q21-3 19 6q-4 7-24-2Z" fill="#9eaf82" stroke="#87986f" strokeWidth="1.2"/></g>}
    {(motion === "walk" || (motion === "travel" && activityId !== "carrier" && activityId !== "vet-visit")) && <g className="puppy-walk-lead"><path d="M260 162q58-15 96-72" fill="none" stroke="#ba9272" strokeWidth="3" strokeLinecap="round"/><path d="m353 81 12 7-6 12-12-7Z" fill="#92a48a" stroke="#7d8f75" strokeWidth="1.5"/></g>}
    {motion === "travel" && (activityId === "carrier" || activityId === "vet-visit") && <g className="puppy-carrier-tool"><path d="M355 170q0-20 20-20h38q18 0 18 20v53h-76Z" fill="#bdc8ad" stroke="#90a084" strokeWidth="2"/><path d="M380 150v-12h23v12" fill="none" stroke="#8e9c7c" strokeWidth="4" strokeLinecap="round"/><path d="M372 223v-46q0-17 16-17h15q16 0 16 17v46Z" fill="#ece8cc" stroke="#9cac8e" strokeWidth="2"/><path d="m381 179 28 0m-28 10h28m-28 10h28M387 169v40m12-40v40" stroke="#b4bca0" strokeWidth="1.5"/><path d="M373 217q20-8 45 0" stroke="#d1b89c" strokeWidth="8" strokeLinecap="round"/><path d="M358 171h8m-8 7h8m-8 7h8" stroke="#91a282" strokeWidth="2"/></g>}
    {motion === "sniff" && <g className="puppy-sniff-leaf"><path d="M329 209c-2-23 18-28 32-30c-1 18-11 34-32 30Z" fill="#9dae7c"/><path d="m323 215 28-27" stroke="#839762" strokeWidth="2"/><g className="puppy-scent" fill="none" stroke="#8c9d78" strokeWidth="2" strokeLinecap="round"><path d="M331 171q-9-6 0-13m13 15q9-9 0-16"/></g></g>}
    {motion === "brush" && <g className="puppy-brush-tool" transform="translate(292 119)"><path d="m3 6 22-22 8 8-21 23Z" fill="#ac8666" stroke="#907457" strokeWidth="1.5"/><rect x="-8" y="-1" width="27" height="19" rx="7" fill="#caae85" stroke="#9b8263" strokeWidth="1.5"/><path d="M-3 5h17M-3 10h17M-3 15h17" stroke="#7f7765" strokeWidth="1.5"/></g>}
    {motion === "wash" && activityId !== "bowls" && <><g className="puppy-bath-tub"><path d="M183 191h157l-13 38H199Z" fill="#b7ceca" stroke="#8fa8a1" strokeWidth="2"/><path d="M193 199h137" stroke="#dfeae0" strokeWidth="3"/><path d="M206 229v5m113-5v5" stroke="#9b9880" strokeWidth="4" strokeLinecap="round"/></g><g className="puppy-bath-bubbles" fill="#f7fbef" stroke="#c8dfd9" strokeWidth="1"><circle cx="209" cy="190" r="12"/><circle cx="228" cy="189" r="13"/><circle cx="246" cy="188" r="9"/><circle cx="270" cy="189" r="14"/><circle cx="295" cy="188" r="12"/><circle cx="315" cy="190" r="10"/><circle className="puppy-floating-bubble" cx="181" cy="161" r="7"/><circle className="puppy-floating-bubble puppy-bubble-late" cx="328" cy="147" r="10"/><circle cx="239" cy="81" r="7"/><circle cx="248" cy="82" r="5"/></g></>}
    {motion === "wash" && activityId === "bowls" && <g className="puppy-bowls-washing"><path d="M339 198h68l-7 25h-54Z" fill="#b3c7bf" stroke="#8da29a" strokeWidth="1.5"/><ellipse cx="373" cy="198" rx="34" ry="6" fill="#e4eddf"/><path d="m363 190 22-6 5 13-22 5Z" fill="#e0c17e" stroke="#baa168"/><g fill="#fbfff4" stroke="#c8dfd9"><circle cx="356" cy="195" r="7"/><circle cx="371" cy="194" r="9"/><circle cx="388" cy="195" r="7"/><circle className="puppy-floating-bubble" cx="407" cy="175" r="6"/></g><path d="m339 177 2-5 2 5 5 2-5 2-2 5-2-5-5-2Z" fill="#e7cf8e"/></g>}
    {motion === "dry" && <g className="puppy-towel"><path d="M270 117q38-7 57 17l-6 60q-22-12-49-6l8-47Z" fill="#e7c6ac" stroke="#caad93" strokeWidth="1.5"/><path d="m280 131 35 8m-38 36 41 7m-41-1 40 7" stroke="#f6dfc0" strokeWidth="3"/><path d="m283 130-4 36m14-31-4 36m14-30-4 34" stroke="#d8b69a" strokeWidth="1.5"/></g>}
    {motion === "paw" && <g className="puppy-paw-cloth"><path d="m197 199 48-8 18 33-55 11Z" fill="#d9c9e0" stroke="#b7a6bc" strokeWidth="1.5"/><path d="m205 201 13 26m1-29 13 25m-23-13 33-6m-28 16 35-6" stroke="#f2e5ee" strokeWidth="1.5"/></g>}
    {motion === "teeth" && <g className="puppy-toothbrush"><path d="m274 150 45 24" stroke="#9abbb3" strokeWidth="7" strokeLinecap="round"/><path d="m274 150-10-6" stroke="#eee4d3" strokeWidth="8" strokeLinecap="round"/><path d="m269 147 3-6m1 8 3-6m1 8 3-6" stroke="#faf7e6" strokeWidth="2"/></g>}
    {motion === "sleep" && <><path className="puppy-blanket" d="M249 169q43-8 76 10l8 37q-46 21-95-2Z" fill="#b4bf9d" stroke="#9eae87" strokeWidth="1.5"/><path d="m248 205 77-5m-70-20 68 3" fill="none" stroke="#dce1c8" strokeWidth="2"/><g className="puppy-sleep-z" fill="#9aab8a" fontSize="21" fontFamily="Georgia,serif" fontWeight="bold"><text x="300" y="113">z</text><text x="320" y="94" fontSize="26">z</text><text x="343" y="71" fontSize="32">z</text></g></>}
    {motion === "clean" && <g className="puppy-clean-basket"><path d="M354 182h50l-7 41h-36Z" fill="#b2c2a6" stroke="#90a086" strokeWidth="1.5"/><path d="M365 181v-9q14-17 27 0v9" fill="none" stroke="#92a386" strokeWidth="3"/><path d="m363 191 5 5m20 7 5 5m-11-21 5 5" stroke="#e1e7ca" strokeWidth="2"/><path d="m345 159 4-8 4 8 8 4-8 3-4 8-4-8-8-3Z" fill="#ead499"/></g>}
    {motion === "check" && <g className="puppy-check-tool"><rect x="340" y="122" width="43" height="61" rx="4" fill="#c4af8d"/><rect x="344" y="128" width="35" height="50" rx="2" fill="#fff6de"/><rect x="351" y="118" width="20" height="9" rx="3" fill="#97ad94"/><path d="m350 142 4 4 7-8m-11 19 4 4 7-8m3-10h9m-9 15h9m-23 10h23" stroke="#8fa383" strokeWidth="2" fill="none" strokeLinecap="round"/></g>}
    {motion === "train" && <g className="puppy-train-star" fill="#e4c580"><path d="m347 119 5 12 13 1-10 9 3 13-11-7-11 7 3-13-10-9 13-1Z"/><path d="m334 166 2 5 6 1-4 3 1 6-5-3-4 3 1-6-4-3 5-1Z" opacity=".7"/></g>}
    {(motion === "give-paw" || motion === "give-foot" || motion === "high-five") && <g className="puppy-trick-paw-glow" fill="#e6ce92"><g transform={motion === "give-foot" ? "translate(285 183)" : "translate(183 163)"}><PawPrint scale={.6}/></g><path d={motion === "give-foot" ? "m293 164 2-5 2 5 5 2-5 2-2 5-2-5-5-2Z" : "m164 135 2-5 2 5 5 2-5 2-2 5-2-5-5-2Z"}/></g>}
    {(motion === "roll" || motion === "spin") && <g className="puppy-trick-turn" fill="none" stroke="#a1b18d" strokeWidth="2.5" strokeLinecap="round"><path d="M189 222c17 17 113 20 145-3m-7-3 9 2-3 9"/><path d="M322 199c-19-8-91-8-114 0" strokeDasharray="4 7" opacity=".5"/></g>}
    {motion === "bow" && <g className="puppy-bow-flower" transform="translate(359 186)"><g fill="#dfbba9"><circle cx="0" cy="-6" r="6"/><circle cx="6" cy="-1" r="6"/><circle cx="4" cy="6" r="6"/><circle cx="-4" cy="6" r="6"/><circle cx="-6" cy="-1" r="6"/></g><circle r="4" fill="#e6ca82"/></g>}
    {motion === "wait" && <g className="puppy-wait-sign" transform="translate(354 157)"><circle r="20" fill="#e5eacb" stroke="#b8c49d" strokeWidth="1.5"/><path d="M-5-8V8M5-8V8" stroke="#97a581" strokeWidth="4" strokeLinecap="round"/></g>}
    {motion === "play-dead" && <g className="puppy-pretend-spark" fill="#ddc184"><path d="m365 141 4-8 3 8 9 3-9 3-3 8-4-8-8-3Z"/><path d="m371 177 2-5 2 5 5 2-5 2-2 5-2-5-5-2Z"/></g>}
    {motion === "ear-sniff" && <g className="puppy-ear-wisps" stroke="#aaad8c" strokeWidth="2" strokeLinecap="round" fill="none"><path d="M156 128q-10-7-1-15q8-8-2-14m-15 35q-9-7-1-15q8-9-2-14"/><path d="m158 86 2-4 2 4 4 2-4 2-2 4-2-4-4-2Z" fill="#dfc78d" stroke="none"/></g>}
    {motion === "paw-shy" && <g className="puppy-shy-marks" fill="none" stroke="#bba68a" strokeWidth="2.5" strokeLinecap="round"><path d="m195 194-7-1m12 9-7 4m19 5-4 7"/><path d="m286 113 5-5m-3 13h7" stroke="#d4bb86"/></g>}
  </g>;
}

export function PuppyCareScene({ activityId, motion = "idle", working = false, celebrating = false, progress = 0, onInteract, disabled = false, label = "몽실를 살살 쓰다듬어 주세요" }: SceneProps) {
  const uid = useId().replace(/:/g, "");
  const gesture = useRef<{ id: number; x: number; y: number; distance: number; fired: boolean } | null>(null);
  const suppressClick = useRef(false);
  const outdoor = motion === "walk" || motion === "sniff" || motion === "fetch" || motion === "travel";
  const inactive = disabled || !onInteract;

  function pointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (inactive || !event.isPrimary || event.button !== 0) return;
    suppressClick.current = false;
    gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0, fired: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current;
    if (inactive || !current || current.id !== event.pointerId || current.fired) return;
    current.distance += Math.hypot(event.clientX - current.x, event.clientY - current.y);
    current.x = event.clientX;
    current.y = event.clientY;
    if (current.distance >= 40) {
      current.fired = true;
      suppressClick.current = true;
      onInteract?.();
    }
  }

  return <button
    type="button"
    className={`puppy-care-scene${working ? " is-working" : ""}${celebrating ? " is-celebrating" : ""}${outdoor ? " is-outdoors" : ""}`}
    data-motion={motion}
    data-activity={activityId}
    style={{ "--puppy-care-progress": `${Math.max(0, Math.min(1, progress)) * 100}%` } as CSSProperties}
    aria-label={`${label}. 몽실를 누르거나 살살 문질러 주세요.`}
    disabled={inactive}
    onPointerDown={pointerDown}
    onPointerMove={pointerMove}
    onPointerUp={() => { gesture.current = null; }}
    onPointerCancel={() => { gesture.current = null; suppressClick.current = false; }}
    onClick={(event) => {
      if (inactive) return;
      if (event.detail !== 0 && suppressClick.current) { suppressClick.current = false; return; }
      suppressClick.current = false;
      onInteract?.();
    }}
  >
    <svg className="puppy-care-scene-art" viewBox="0 0 520 260" aria-hidden="true" focusable="false">
      <defs><clipPath id={`${uid}-window`}><rect x="46" y="35" width="89" height="89" rx="6"/></clipPath></defs>
      <Room outdoor={outdoor} uid={uid}/>
      <g className="puppy-scene-nameplate"><rect x="367" y="25" width="123" height="25" rx="12" fill="#fffaf0" opacity=".85"/><g fill="#9dad88"><PawPrint x={384} y={36} scale={.35}/></g><text x="400" y="41" fill="#7e856b" fontSize="10" letterSpacing="1.3" fontFamily="Georgia,serif">PUPPY&apos;S DAY</text></g>
      <Poodle/>
      <SceneTools motion={motion} activityId={activityId}/>
      <g className="puppy-affection-hearts" fill="#d9a294"><g className="puppy-heart-one"><Heart x={194} y={76} scale={.65}/></g><g className="puppy-heart-two"><Heart x={295} y={69} scale={.8}/></g><g className="puppy-heart-three"><Heart x={268} y={39} scale={.45}/></g></g>
      <g className="puppy-celebration-sparkles" fill="#dec47f"><path d="m163 117 3-8 3 8 8 3-8 3-3 8-3-8-8-3Zm183-30 3-8 3 8 8 3-8 3-3 8-3-8-8-3Zm-12 100 2-5 2 5 5 2-5 2-2 5-2-5-5-2Z"/></g>
    </svg>
    <span className="puppy-care-scene-hint" aria-hidden="true"><span className="puppy-care-scene-hint-dot"/>{celebrating ? "몽실가 마음을 활짝 열었어요" : working ? "몽실와 눈을 맞추는 중…" : inactive ? "몽실가 편안하게 기다려요" : "몽실를 누르거나 살살 문질러 주세요"}</span>
    <span className="puppy-care-scene-progress" aria-hidden="true"><span/></span>
  </button>;
}
