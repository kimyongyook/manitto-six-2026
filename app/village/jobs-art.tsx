import type { JobKind } from "@/lib/jobs";

export function JobItemSprite({ kind, weed = false }: { kind: JobKind; weed?: boolean }) {
  return <svg className={`jobs-item-art jobs-item-${kind}`} viewBox="0 0 48 48" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <path fill="#6b785329" d="M10 40h28v3H10Z"/>
    {kind === "wood" ? <>
      <path fill="#876241" d="M21 19h8v21h-8Z"/><path fill="#b08a54" d="M23 22h3v18h-3Z"/>
      <path fill="#54724c" d="M21 3h8v5h6v5h6v7h-4v8H11v-8H7v-7h6V8h8Z"/>
      <path fill="#7c985d" d="M21 6h7v5h5v5h5v4H12v-5h4v-4h5Z"/>
      <path fill="#a6b67c" d="M21 8h5v4h-5Zm-7 9h7v3h-7Z"/>
      <path fill="#395c44" d="M12 24h25v4H12Z"/><path fill="#d8bd87" d="M20 37h11v4H20Z"/>
    </> : kind === "carrot" ? <>
      <path fill="#58774b" d="M23 6h4v13h-4ZM13 8h5v5h5v6h-5v-5h-5Zm19-1h5v6h-5v6h-5v-7h5Z"/>
      <path fill="#8fa367" d="M24 4h3v10h-3Zm10 3h3v5h-3ZM14 8h4v4h-4Z"/>
      <path fill="#b56b3e" d="M16 18h16v4h3v8h-4v5h-5v5h-6V30h-4Z"/>
      <path fill="#e7a15d" d="M18 20h12v3h3v6h-4v5h-5v4h-2V28h-4Z"/>
      <path fill="#f8c47e" d="M19 21h6v3h-6Zm4 5h3v5h-3Z"/><path fill="#ca804c" d="M27 25h5v2h-5Zm-4 8h5v2h-5Z"/>
    </> : kind === "cabbage" ? <>
      <path fill="#627d4a" d="M15 12h18v5h6v18h-6v6H15v-6H9V17h6Z"/>
      <path fill="#8ea560" d="M16 14h16v5h5v15h-5v5H16v-5h-5V19h5Z"/>
      <path fill="#bccd87" d="M19 13h10v6h4v17h-4v4H19v-4h-4V19h4Z"/>
      <path fill="#e6e8b7" d="M22 16h4v7h3v14h-3v3h-4V28h-3v-5h3Z"/>
      <path fill="#6a874e" d="M12 22h3v6h4v7h-3v-4h-4Zm20-2h4v4h-4v7h-4v-4h4Z"/>
    </> : <>
      <path fill="#9c805e" d="M10 27h28v8h-4v5H14v-5h-4Z"/><path fill="#c8aa7a" d="M13 29h22v4h-3v5H16v-5h-3Z"/>
      <path fill="#7ba5a6" d="M14 27h20v5H14Z"/><path fill="#b4d0c2" d="M16 28h9v2h-9Z"/>
      <path fill="#7ba5a6" d="M23 7h3v5h3v5h-3v3h-5v-3h-2v-5h4Z"/>
    </>}
    {weed ? <g><path fill="#446e46" d="M7 32h3v11H7Zm-5-6h4v6h4v4H6v-4H2Zm11 1h4v5h-4v5H9v-5h4Z"/><path fill="#a1b971" d="M3 27h3v3H3Zm11 1h3v3h-3Z"/></g> : null}
  </svg>;
}

export function CareToolSprite({ target }: { target: number }) {
  return <svg className="jobs-care-tool" viewBox="0 0 48 48" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    {target === 0 ? <><path fill="#6c979b" d="M12 22h24v12h-4v5H16v-5h-4Z"/><path fill="#b4d8cd" d="M14 24h20v5H14Z"/><path fill="#6c979b" d="M23 5h3v6h3v5h-3v3h-5v-3h-2v-5h4Z"/><path fill="#d7e9db" d="M22 12h2v4h-2Z"/></> : target === 1 ? <><path fill="#ac7852" d="M11 25h26v9h-4v6H15v-6h-4Z"/><path fill="#ddb98a" d="M13 27h22v5H13Z"/><path fill="#765a3e" d="M17 18h6v6h-6Zm9 2h6v6h-6Zm-4-7h6v6h-6Z"/><path fill="#a9865a" d="M18 19h3v2h-3Zm9 2h3v2h-3Z"/></> : <><path fill="#6c6856" d="M14 7h20v4h4v14h-4v4h-8v12h-6V29h-6v-4h-4V11h4Z"/><path fill="#c6a47f" d="M15 10h18v3h2v10h-3v3H16v-3h-3V13h2Z"/><path fill="#e7cfaa" d="M18 13h2v10h-2Zm6 0h2v10h-2Zm6 0h2v10h-2Z"/><path fill="#a98462" d="M22 29h3v10h-3Z"/></>}
  </svg>;
}

export function FarmWorkSprite() {
  return <svg className="farm-work-sprite" viewBox="0 0 96 64" shapeRendering="crispEdges" aria-hidden="true" focusable="false" style={{ imageRendering: "pixelated" }}>
    <path fill="#79865d25" d="M5 55h86v6H5Z"/>
    <path fill="#ae9570" d="M7 31h61v25H7Z"/><path fill="#c6b08a" d="M9 33h57v21H9Z"/>
    <path fill="#927c58" d="M10 38h55v2H10Zm0 8h55v2H10Z"/>
    <g transform="translate(7 19) scale(.42)"><JobItemBody/></g>
    <g transform="translate(25 19) scale(.42)"><JobItemBody/></g>
    <g transform="translate(43 19) scale(.42)"><JobItemBody/></g>
    <g fill="#db965c"><path d="M19 46h7v5h-4v3h-3Zm18 0h7v5h-4v3h-3Zm18 0h7v5h-4v3h-3Z"/></g>
    <path fill="#71905a" d="M20 41h2v6h-2Zm4 0h2v6h-2Zm14 0h2v6h-2Zm4 0h2v6h-2Zm14 0h2v6h-2Zm4 0h2v6h-2Z"/>
    <path fill="#886947" d="M72 25h4v31h-4Z"/><path fill="#e7d4a8" d="M65 17h24v15H65Z"/><path fill="#9c8155" d="M65 17h24v2H65Zm0 13h24v2H65Z"/>
    <path fill="#617a4b" d="M71 22h3v3h3v-4h3v4h3v3H71Z"/>
    <path fill="#a38256" d="M73 44h18v9H73Z"/><path fill="#d2b17c" d="M73 44h4v9h-4Zm10 0h3v9h-3Z"/>
    <path fill="#688054" d="M81 4h4v8h-4Zm-6 5h5v5h-5Zm11 1h5v5h-5Z"/>
    <path fill="#b2bd86" d="M6 26h4v3H6Zm51-9h3v4h-3Z"/>
  </svg>;
}

function JobItemBody() {
  return <g><path fill="#67804d" d="M12 10h22v6h6v21h-7v6H13v-6H6V16h6Z"/><path fill="#9fb676" d="M14 12h18v7h5v15h-6v6H15v-6H9V19h5Z"/><path fill="#e1e7b8" d="M21 15h6v8h3v15h-9V28h-4v-8h4Z"/></g>;
}
