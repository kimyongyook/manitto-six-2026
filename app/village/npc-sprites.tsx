"use client";

import type { NpcId } from "@/lib/village-npcs";
import { PeperoNpcAccessory } from "./pepero-art";
import { usePeperoEvent } from "./pepero-context";

// Integer-coordinate silhouettes keep the neighbors legible at map scale.
// The surrounding NPC button provides the accessible name and interaction.
function Chiikawa() {
  return <g>
    <path fill="#746c60" d="M11 14h8v2h2v8H9v-8h2Zm19 0h8v2h2v8H28v-8h2Z"/>
    <path fill="#fffdf5" d="M12 16h6v2h1v6h-8v-6h1Zm19 0h6v2h1v6h-8v-6h1Z"/>
    <path fill="#efc7c4" d="M13 18h4v5h-4Zm19 0h4v5h-4Z"/>
    <path fill="#746c60" d="M14 20h20v2h6v4h3v5h2v15h-2v6h-5v4h-4v5h-9v-3h-3v3h-9v-5H9v-4H5v-6H3V31h2v-5h3v-4h6Z"/>
    <path fill="#fffdf5" d="M14 22h20v2h5v3h2v5h2v13h-2v6h-5v4h-5v4h-4v-4h-7v4h-5v-4h-5v-4H7v-6H5V32h2v-5h3v-3h4Z"/>
    <path fill="#efece1" d="M7 44h3v7h5v4h5v2h-5v-2h-5v-4H7Zm31 0h3v7h-5v4h-5v2h-4v-2h4v-2h5v-4h2Z"/>
    <path fill="#ffffff" d="M14 24h18v2H12v3H9v-2h3v-3Z"/>
    <path fill="#726357" d="M13 29h5v1h-5Zm17 0h5v1h-5Z"/>
    <path fill="#493f39" d="M14 33h4v5h-4Zm16 0h4v5h-4Z"/>
    <path fill="#ffffff" d="M14 33h1v2h-1Zm16 0h1v2h-1Z"/>
    <path fill="#f1b4b6" d="M8 38h7v4H8Zm25 0h7v4h-7Z"/>
    <path fill="#e6a6a9" d="M10 39h1v2h-1Zm3 0h1v2h-1Zm21 0h1v2h-1Zm3 0h1v2h-1Z"/>
    <path fill="#67564e" d="M20 39h2v2h2v-2h2v2h2v2h-3v-1h-2v1h-3Z"/>
    <path fill="#d6cfc2" d="M11 46h2v4h-2Zm24 0h2v4h-2Z"/>
    <path fill="#fffdf5" d="M12 45h3v4h-3Zm21 0h3v4h-3Z"/>
    <path fill="#f2d8cf" d="M20 51h8v2h-8Z"/>
  </g>;
}

function Usagi() {
  return <g className="npc-usagi-body">
    {/* Long upright pink-lined ears and one round cream-yellow silhouette. */}
    <path fill="#665341" d="M13 2h5v2h2v21H10V5h1V3h2Zm17-1h5v2h2v23H27V4h1V2h2Z"/>
    <path fill="#fff0b9" d="M13 4h4v2h1v20h-6V6h1Zm17-1h4v2h1v21h-6V5h1Z"/>
    <path fill="#eeb8ba" d="M14 6h2v17h-2Zm17-1h2v18h-2Z"/>
    <path fill="#665341" d="M16 21h16v2h6v3h4v5h2v7h1v8h-2v5h-4v4h-6v3h-2v4h-6v-3h-3v3h-6v-4h-3v-3H9v-4H5v-6H3v-9h2v-7h3v-4h4v-2h4Z"/>
    <path fill="#fff0b9" d="M16 23h16v2h5v3h3v4h2v7h1v6h-2v5h-4v3h-6v3h-2v4h-2v-3h-7v3h-2v-4h-4v-3h-4v-4H7v-5H5v-7h2v-7h3v-4h6Z"/>
    <path fill="#fff7d5" d="M17 25h12v1H15v2h-4v3H9v-3h3v-2h5Z"/>
    <path fill="#ead49b" d="M7 45h2v4h4v4h5v3h2v1h-3v-2h-5v-3H8v-4H7Zm33 0h1v4h-4v4h-6v3h-2v-2h2v-2h5v-3h4Z"/>
    <path fill="#725b42" d="M13 31h4v1h-4Zm17 0h4v1h-4Z"/>
    <path fill="#554333" d="M13 34h4v1h1v4h-1v1h-4v-1h-1v-4h1Zm17 0h4v1h1v4h-1v1h-4v-1h-1v-4h1Z"/>
    <path fill="#fffcef" d="M14 35h2v2h-2Zm17 0h2v2h-2Z"/>
    <path fill="#edb4aa" d="M7 40h8v4H7Zm26 0h8v4h-8Z"/>
    <path fill="#b88778" d="M9 40h1v3H9Zm3 0h1v3h-1Zm23 0h1v3h-1Zm3 0h1v3h-1Z"/>
    {/* Small mischievous mouth, rather than a human grin or prominent teeth. */}
    <path fill="#69503d" d="M22 38h3v2h-3Zm-3 3h1v2h3v-2h1v2h3v-2h1v3h-3v3h-3v-3h-3Z"/>
    <path fill="#e39c94" d="M23 44h1v2h-1Z"/>
    <path fill="#9b8057" d="M9 46h1v4h2v1h-3Zm28 0h1v5h-3v-1h2Z"/>
  </g>;
}

function Hachiware() {
  return <g className="npc-hachiware-body">
    <path fill="#5d5860" d="M36 45h5v-3h4v2h2v8h-3v4h-8Z"/>
    <path fill="#97c6e2" d="M38 47h5v-3h1v6h-3v4h-5Z"/>
    {/* Blue pointed ears and the split, eight-shaped blue cap identify Hachiware. */}
    <path fill="#5d5860" d="M8 11h3v2h3v2h3v3h14v-3h3v-2h3v-2h3v3h2v15H6V15h2Z"/>
    <path fill="#98c8e4" d="M9 14h2v2h3v2h3v5H8v-7h1Zm28 0h2v2h1v7h-9v-5h3v-2h3Z"/>
    <path fill="#e4c3c7" d="M10 17h2v2h2v3h-5v-3h1Zm26 0h2v5h-5v-3h3Z"/>
    <path fill="#5d5860" d="M17 19h14v2h7v3h4v5h2v7h1v10h-2v6h-5v4h-5v5h-8v-3h-3v3h-8v-5H9v-4H5v-6H3V35h2v-7h3v-4h4v-3h5Z"/>
    <path fill="#fffef8" d="M17 21h14v2h6v3h3v4h2v7h1v8h-2v5h-5v4h-5v5h-4v-3h-7v3h-4v-5h-5v-4H7v-5H5V36h2v-7h3v-3h3v-3h4Z"/>
    <path fill="#9ccbe6" d="M17 21h14v2h6v3h3v4h2v5h-4v-2h-5v-2h-5v-3h-3v-3h-2v3h-3v3h-5v2h-5v2H7v-6h3v-3h3v-3h4Z"/>
    <path fill="#c4e0ef" d="M17 22h7v2h-7v2h-5v3h-2v-3h3v-2h4Zm11 0h3v2h5v2h-5v-2h-3Z"/>
    <path fill="#e8e7dd" d="M7 46h2v4h4v4h5v2h-2v-2h-5v-4H7Zm32 0h2v4h-5v4h-5v2h-4v-2h4v-2h5v-2h3Z"/>
    <path fill="#67564f" d="M12 34h5v1h-5Zm18 0h5v1h-5Z"/>
    <path fill="#4d403c" d="M13 37h4v1h1v4h-1v1h-4v-1h-1v-4h1Zm17 0h4v1h1v4h-1v1h-4v-1h-1v-4h1Z"/>
    <path fill="#ffffff" d="M14 38h2v2h-2Zm17 0h2v2h-2Z"/>
    <path fill="#efb5bf" d="M7 43h8v4H7Zm26 0h8v4h-8Z"/>
    <path fill="#c78f9b" d="M9 44h1v2H9Zm3 0h1v2h-1Zm23 0h1v2h-1Zm3 0h1v2h-1Z"/>
    <path fill="#66504a" d="M22 42h3v2h-3Zm-3 3h2v2h2v-2h1v2h3v-2h1v3h-3v3h-3v-3h-3Z"/>
    <path fill="#e4a1ad" d="M23 48h1v2h-1Z"/>
    <path fill="#ada399" d="M10 49h1v3h2v1h-3Zm26 0h1v4h-3v-1h2Z"/>
  </g>;
}

function Postmaster() {
  return <g>
    <path fill="#866345" d="M7 40h5v7h3v10H9v-3H5v-4H3v-6h4Z"/>
    <path fill="#cc9561" d="M7 42h3v7h3v6H9v-3H7v-4H5v-3h2Z"/>
    <path fill="#f2e1c2" d="M5 44h5v5H7v-2H5Z"/>
    <path fill="#554f43" d="M14 51h8v10H12v-4h2Zm13 0h8v6h2v4H27Z"/>
    <path fill="#77604c" d="M14 56h6v3h-6Zm15 0h6v3h-6Z"/>
    <path fill="#455d4b" d="M15 35h18v3h4v5h3v10h-5v3H13v-3H8V42h3v-4h4Z"/>
    <path fill="#64826a" d="M16 37h16v3h3v5h3v6h-5v3H15v-3h-5v-8h3v-3h3Z"/>
    <path fill="#80977a" d="M15 40h5v12h-5Zm18 2h2v9h-2Z"/>
    <path fill="#e9d9b7" d="M20 36h9v4h-3v13h-3V40h-3Z"/>
    <path fill="#bd6654" d="M21 37h7v3h-7Zm3 3h4v5h-4Z"/>
    <path fill="#d9bd78" d="M24 46h2v2h-2Zm0 4h2v2h-2Z"/>
    <path fill="#78573f" d="M11 14h5l3 6h10l4-6h5v18h-3v4h-5v3H19v-3h-5v-4h-3Z"/>
    <path fill="#d69c62" d="M13 16h2l4 7h10l5-7h2v15h-3v4h-4v2h-9v-2h-4v-4h-3Z"/>
    <path fill="#a97057" d="M14 18h2v5h-2Zm19 0h2v5h-2Z"/>
    <path fill="#f5dfb8" d="M14 28h4v2h5v-2h4v2h5v-2h3v4h-3v3h-4v2h-8v-2h-4v-3h-2Z"/>
    <path fill="#4c443a" d="M17 25h3v4h-3Zm12 0h3v4h-3Zm-6 5h5v2h-5Zm1 3h2v2h-2Z"/>
    <path fill="#efc39b" d="M15 30h4v2h-4Zm16 0h3v2h-3Z"/>
    <path fill="#815045" d="M15 7h17v2h4v5h2v6H10v-6h2V9h3Z"/>
    <path fill="#be6c58" d="M16 9h15v2h3v5H13v-4h3Z"/>
    <path fill="#d98f72" d="M17 10h12v2H15v2h-2v-2h2v-2Z"/>
    <path fill="#974e42" d="M10 17h29v3H10Z"/><path fill="#6e5142" d="M16 20h20v2H16Z"/>
    <path fill="#f4dfad" d="M21 12h7v5h-7Z"/><path fill="#a56949" d="M22 13h1v1h1v1h1v-1h1v-1h1v1h-1v1h-1v1h-1v-1h-1v-1h-1Z"/>
    <path fill="#a57d52" d="M13 38h3v3h3v3h3v3h3v3h4v3h-5v-3h-3v-3h-3v-3h-3v-3h-2Z"/>
    <path fill="#775a41" d="M29 46h13v12H29Z"/><path fill="#bd9461" d="M31 48h9v8h-9Z"/>
    <path fill="#dfc395" d="M30 46h11v5H30Z"/><path fill="#8b6b49" d="M35 49h2v3h-2Z"/>
    <path fill="#f5e9d2" d="M7 44h7v7H7Z"/><path fill="#c2a27e" d="M8 45h1v1h1v1h1v-1h1v-1h1v1h-1v1h-1v1h-1v-1H9v-1H8Z"/>
  </g>;
}

function CocoaMerchant() {
  return <g>
    <path fill="#725340" d="M9 13h8v2h2v9H7v-9h2Zm23 0h7v2h2v9H30v-9h2Z"/>
    <path fill="#bd946d" d="M10 15h6v2h1v5H9v-5h1Zm23 0h5v2h1v5h-7v-5h1Z"/>
    <path fill="#d8b18b" d="M11 17h4v5h-4Zm23 0h3v5h-3Z"/>
    <path fill="#70513e" d="M15 35h18v3h4v7h4v7h-5v5h-2v4h-9v-4h-3v4h-9v-4h-2v-5H7v-7h4v-7h4Z"/>
    <path fill="#b1835c" d="M16 37h16v3h3v7h4v3h-5v6h-3v3h-4v-5h-7v5h-5v-3h-2v-6H9v-3h4v-7h3Z"/>
    <path fill="#c89d74" d="M13 40h4v10h-4Zm21 2h2v7h-2Z"/>
    <path fill="#70513e" d="M14 19h20v2h5v4h3v12h-3v4h-7v3H16v-3H9v-4H6V25h3v-4h5Z"/>
    <path fill="#bc9169" d="M15 21h18v2h5v3h2v10h-3v3h-6v3H17v-3h-6v-3H8V26h3v-3h4Z"/>
    <path fill="#d0a77e" d="M15 23h15v2H12v3h-2v-3h3v-2Z"/>
    <path fill="#ead2ad" d="M19 31h11v2h3v5h-4v2h-9v-2h-3v-5h2Z"/>
    <path fill="#4f3e32" d="M14 28h4v4h-4Zm17 0h4v4h-4Zm-9 5h6v2h-2v2h-2v-2h-2Z"/>
    <path fill="#7e5842" d="M21 37h3v1h3v-1h2v2h-8Z"/>
    <path fill="#dcaa89" d="M10 33h6v3h-6Zm25 0h4v3h-4Z"/>
    <path fill="#597264" d="M16 41h3v5h11v-5h3v14H16Z"/>
    <path fill="#f3e6c9" d="M18 45h13v4h2v8H16v-8h2Z"/>
    <path fill="#d8c6a3" d="M18 54h13v3H18Z"/><path fill="#c5a476" d="M21 49h7v4h-7Z"/>
    <path fill="#fff2d9" d="M22 50h5v2h-5Z"/>
    <path fill="#94684b" d="M6 43h12v3h3v7h-4v3H8v-3H6Z"/>
    <path fill="#e4bd85" d="M8 45h8v9H8Zm9 3h2v3h-2Z"/>
    <path fill="#71503a" d="M8 45h8v2H8Z"/><path fill="#f7e7c6" d="M10 45h4v1h-4Zm0 4h3v4h-3Z"/>
    <path fill="#f5efe1" d="M10 37h2v3h-2v2H8v-3h2Zm5-2h2v3h-2v3h-2v-3h2Z"/>
    <path fill="#a8b59b" d="M19 18h10v2H19Z"/><path fill="#e5d8b7" d="M20 15h8v4h-8Z"/>
  </g>;
}

function Momonga() {
  return <g className="npc-momonga-body">
    <g className="npc-momonga-tail">
      <path fill="#62636b" d="M36 17h5v3h3v5h2v7h1v15h-2v6h-4v4h-7v3H24V48h4V32h3v-8h3v-5h2Z"/>
      <path fill="#a5d2e9" d="M37 20h3v3h2v5h2v6h1v12h-2v6h-4v3h-6v3h-7V49h4V33h3v-8h2v-3h2Z"/>
      <path fill="#d4eaf4" d="M37 23h2v6h2v7h2v9h-2V34h-2v-6h-2Z"/>
      <path fill="#749fb9" d="M39 25h3v1h-3Zm2 8h3v1h-3Zm1 8h3v1h-3Zm-2 8h3v1h-3Zm-3 5h3v1h-3Z"/>
    </g>
    {/* White round body, little raised paws, pink round ears and a three-tuft fringe. */}
    <path fill="#62606a" d="M10 39h20v4h3v6h2v7h-4v5h-8v-3h-3v3h-8v-5H8v-6H6v-6h4Z"/>
    <path fill="#fffefa" d="M12 41h16v4h3v6h2v3h-4v5h-4v-3h-7v3h-4v-5h-4v-5H8v-3h4Z"/>
    <path fill="#dfeaf0" d="M29 46h2v6h2v2h-4v3h-3v-3h2v-6h1ZM12 53h3v3h3v1h-4v-2h-2Z"/>
    <path fill="#62606a" d="M8 13h5v2h3v10H5V17h1v-2h2Zm19 0h5v2h3v2h1v8H25V17h2Z"/>
    <path fill="#fffefa" d="M8 15h4v2h2v7H7v-7h1Zm20 0h3v2h2v2h1v5h-7v-7h1Z"/>
    <path fill="#eabdc7" d="M9 17h2v2h1v4H8v-4h1Zm20 0h2v2h1v4h-4v-4h1Z"/>
    <path fill="#62606a" d="M15 21h3v-2h3v2h3v-2h2v3h5v2h4v4h3v6h1v7h-3v4h-6v3H12v-3H6v-4H3v-9h2v-5h4v-3h6Z"/>
    <path fill="#fffefa" d="M15 23h4v-1h1v1h5v-1h1v2h4v2h4v3h2v6h1v5h-3v3h-5v3H13v-3H7v-3H5v-7h2v-5h4v-3h4Z"/>
    <path fill="#d6e6ef" d="M31 26h3v3h2v6h1v5h-3v3h-5v2h-2v-2h5v-3h2v-9h-1v-3h-2Z"/>
    <path fill="#71616b" d="M11 28h4v1h2v1h-3v-1h-3Zm16 0h4v1h-3v1h-3v-1h2Z"/>
    <path fill="#403e47" d="M11 32h5v1h1v6h-1v1h-5v-1h-1v-6h1Zm15 0h5v1h1v6h-1v1h-5v-1h-1v-6h1Z"/>
    <path fill="#fffefa" d="M11 33h3v3h-3Zm15 0h3v3h-3Z"/>
    <path fill="#8bacc7" d="M13 38h3v1h-3Zm15 0h3v1h-3Z"/>
    <path fill="#f0b8c7" d="M5 40h8v3H5Zm25 0h7v3h-7Z"/>
    <path fill="#c991a5" d="M7 40h1v2H7Zm3 0h1v2h-1Zm22 0h1v2h-1Zm3 0h1v2h-1Z"/>
    <path fill="#65505e" d="M20 37h3v2h-3Zm-2 3h1v2h3v-1h2v-1h1v3h-3v2h-3v-2h-1Z"/>
    <path fill="#e5a2b3" d="M20 43h2v1h-2Z"/>
    <path fill="#77707a" d="M7 43h3v2h3v5h-4v-2H6v-4h1Zm24 0h3v1h2v4h-3v2h-4v-5h2Z"/>
    <path fill="#fffefa" d="M8 45h2v2h1v1H9v-2H8Zm23 0h2v1h1v1h-3v1h-1v-2h1Z"/>
  </g>;
}

function Puppy() {
  return <g className="npc-puppy-body">
    {/* A seated body, small front paws, and a curled tail behind the haunch. */}
    <path fill="#292a2b" d="M34 48h3v-4h5v2h3v6h-2v3h-7v3H13v-3H9v-6h3v-5h4v-7h16v7h3v4Z"/>
    <path fill="#414344" d="M36 49h3v-3h3v2h1v3h-3v2h-4Zm-19-9h13v5h3v5h3v6H13v-6h2v-5h2Z"/>
    <path fill="#555759" d="M39 47h3v2h-3Zm-23 1h3v5h-4v3h-2v-5h3Zm15 0h2v3h3v5h-3v-3h-2Z"/>
    <path fill="#303235" d="M17 43h6v10h2V43h6v15h3v3H14v-3h3Z"/>
    <path fill="#4c5051" d="M18 46h3v9h-3Zm9 0h2v9h-2Z"/>
    <path fill="#45484b" d="M15 56h7v3h-7Zm11 0h7v3h-7Z"/>
    <path fill="#25282a" d="M18 57h1v2h-1Zm11 0h1v2h-1Z"/>
    {/* Stepped scallops and short highlights suggest curls without fine noise. */}
    <path fill="#27292b" d="M14 16h5v-3h5v-2h5v3h6v3h3v4h4v4h2v6h-1v7h-2v5h-5v-2H12v2H7v-4H5v-7H4v-6h2v-5h4v-3h4Z"/>
    <path fill="#35383b" d="M9 23h6v17h-3v2H9v-4H7v-6H6v-5h3Zm25 0h5v3h3v6h-1v6h-2v4h-3v-2h-3Z"/>
    <path fill="#4a4e51" d="M9 25h3v3H9v3H7v-4h2Zm0 9h3v3h-2v3H9Zm28-8h3v3h-2v3h-2v-4h1Zm0 9h3v3h-2v2h-2v-3h1Z"/>
    <path fill="#414548" d="M15 18h6v-3h4v-2h2v3h6v3h3v5h2v11h-3v5h-5v3H19v-3h-6v-5h-2V25h2v-4h2Z"/>
    <path fill="#565b5e" d="M16 20h5v2h-3v2h-3v-2h1Zm7-4h4v2h-2v2h-3v-2h1Zm7 3h3v3h2v2h-4v-2h-1Z"/>
    <path fill="#34383c" d="M19 23h5v2h-3v2h-4v-2h2Zm7-2h4v3h-2v2h-3v-2h1Z"/>
    <path fill="#686861" d="M15 28h5v2h-5Zm13 0h5v2h-5Z"/>
    <path fill="#181c1e" d="M16 29h4v5h-4Zm12 0h4v5h-4Z"/>
    <path fill="#e2ded0" d="M17 29h1v2h-1Zm12 0h1v2h-1Z"/>
    {/* The grey stays around the muzzle, leaving the rest of the coat black. */}
    <path fill="#7a7d7c" d="M20 34h3v-1h3v1h4v2h3v3h-2v3h-4v2h-6v-2h-4v-3h-1v-3h4Z"/>
    <path fill="#929590" d="M18 36h4v2h-2v2h-2Zm9 0h4v3h-2v1h-2Zm-5 5h5v2h-5Z"/>
    <path fill="#a9aea6" d="M18 37h1v2h-1Zm12 0h1v2h-1Zm-8 5h1v1h-1Zm4-1h1v2h-1Z"/>
    <path fill="#202629" d="M21 34h7v3h-2v2h-3v-2h-2Zm2 5h2v2h-2Z"/>
    <path fill="#5b6263" d="M22 34h3v1h-3Z"/>
    <path fill="#454c4e" d="M20 40h3v1h-3Zm5 0h3v1h-3Z"/>
  </g>;
}

export function NpcSprite({ id }: { id: NpcId }) {
  const { active } = usePeperoEvent();
  return <svg className={`npc-sprite npc-sprite-${id}${active ? " npc-sprite-pepero" : ""}`} viewBox="0 0 48 64" shapeRendering="crispEdges" aria-hidden="true" focusable="false" style={{ imageRendering: "pixelated" }}>
    <path fill="#52634b29" d="M12 59h24v1h5v2h-5v1H12v-1H7v-2h5Z"/>
    {id === "chiikawa" ? <Chiikawa/> : id === "usagi" ? <Usagi/> : id === "momonga" ? <Momonga/> : id === "hachiware" ? <Hachiware/> : id === "postmaster" ? <Postmaster/> : id === "puppy" ? <Puppy/> : <CocoaMerchant/>}
    {active ? <PeperoNpcAccessory id={id}/> : null}
  </svg>;
}
