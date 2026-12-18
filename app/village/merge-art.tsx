export function MergeItemArt({ level }: { level: number }) {
  return <svg viewBox="0 0 64 64" className="merge-item-art" aria-hidden="true" focusable="false">
    <ellipse cx="32" cy="54" rx="21" ry="4" fill="#3b4e3a" opacity=".09"/>
    {level === 1 ? <><circle cx="32" cy="32" r="20" fill="#879b8c"/><path d="M16 21c13 2 24 14 28 27M13 30c14-2 29 6 34 14M17 45c4-15 15-27 28-25M24 51c0-14 12-30 24-23M13 35c6 4 10 4 15 4" fill="none" stroke="#cdd9bf" strokeWidth="3.5" strokeLinecap="round"/><path d="M44 48c16-3 13 7 6 9" stroke="#879b8c" strokeWidth="3" fill="none" strokeLinecap="round"/></> : null}
    {level === 2 ? <><path d="M26 35 17 55l12-4 4 6 4-22M36 34l11 20-1-12 9 3-11-20" fill="#bb7f86"/><path d="M30 27C8 2 4 25 16 36l16-2C58 49 65 11 47 13Z" fill="#d49b9b" stroke="#a8727c" strokeWidth="2"/><path d="m14 20 15 10m22-10-15 10" stroke="#f4c6b9" strokeWidth="4" strokeLinecap="round"/><rect x="26" y="24" width="13" height="15" rx="5" fill="#f0c6a8"/></> : null}
    {level === 3 ? <><path d="M23 10h19l12 13-16 32-27-13Z" fill="#edd5a2" stroke="#b4986b" strokeWidth="2"/><circle cx="36" cy="18" r="3" fill="#ab906c"/><path d="M36 17C20-5 54 0 47 13" fill="none" stroke="#b4807d" strokeWidth="3"/><g fill="#7a7964" transform="rotate(20 31 34)"><ellipse cx="32" cy="39" rx="9" ry="7"/><ellipse cx="20" cy="30" rx="3.5" ry="5"/><ellipse cx="28" cy="26" rx="3.5" ry="5"/><ellipse cx="37" cy="27" rx="3.5" ry="5"/><ellipse cx="44" cy="33" rx="3.5" ry="5"/></g></> : null}
    {level === 4 ? <><rect x="8" y="17" width="48" height="35" rx="5" fill="#f5e6c8" stroke="#b8a27e" strokeWidth="2"/><path d="m9 19 23 18 23-18M10 50l16-16m28 16L38 34" fill="none" stroke="#cfb798" strokeWidth="2"/><path d="M32 27c-10-12-21 4 0 15 21-11 10-27 0-15" fill="#c7848e"/><path d="m16 9 2-5m31 7 4-4" stroke="#c8a45f" strokeWidth="2" strokeLinecap="round"/></> : null}
    {level >= 5 ? <>
      {level === 10 ? <><path d="M9 29a23 23 0 0 1 46 0" fill="none" stroke="#d69a9c" strokeWidth="5"/><path d="M14 29a18 18 0 0 1 36 0" fill="none" stroke="#e8c582" strokeWidth="5"/><path d="M19 29a13 13 0 0 1 26 0" fill="none" stroke="#93b5a4" strokeWidth="5"/></> : null}
      {level === 7 ? <path d="M16 31V20a16 16 0 0 1 32 0v11" fill="none" stroke="#ac865b" strokeWidth="5"/> : null}
      <rect x="12" y={level === 7 ? 31 : 26} width="40" height={level === 7 ? 22 : 27} rx="4" fill={level >= 9 ? "#6c829e" : level === 8 ? "#9c91ad" : level === 7 ? "#bd9670" : level === 6 ? "#88a18a" : "#d49b92"} stroke={level >= 8 ? "#656b85" : "#93775d"} strokeWidth="2"/>
      <path d="M14 46h36v5H14Z" fill="#fff" opacity=".12"/>
      {level === 7 ? <><path d="M14 36h36m-33 8h30M22 34v17m10-17v17m10-17v17" stroke="#e2c596" strokeWidth="2"/><path d="M16 28c-1-14 11-18 13-5l2 7Zm17 2c-3-12 6-21 12-11l3 11Z" fill="#ecd09c" stroke="#ac865b" strokeWidth="2"/><path d="m22 22 4 1m11-1 4-1" stroke="#ae8356" strokeWidth="2"/></> : <><rect x="9" y="24" width="46" height="10" rx="3" fill={level >= 9 ? "#a9bad0" : level === 8 ? "#c5b6d0" : level === 6 ? "#b8ccad" : "#edbcb0"} stroke={level >= 8 ? "#656b85" : "#93775d"} strokeWidth="2"/><path d="M28 25h8v28h-8Z" fill="#f1d390"/><path d="M31 24c-18 2-22-12-11-12 6 0 10 6 12 12 2-6 6-12 12-12 11 0 7 14-11 12" fill={level >= 8 ? "#efcf83" : "#b77d85"} stroke={level >= 8 ? "#b59a57" : "#a27179"} strokeWidth="1.5"/></>}
      {level === 8 ? <path d="M45 37a8 8 0 1 0 1 12 7 7 0 0 1-1-12" fill="#fff0b8"/> : null}
      {level >= 9 ? <path d="m32 33 3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1Z" fill="#fff0ad" stroke="#c1a265"/> : null}
      {level >= 6 ? <g stroke="#b6a36c" strokeWidth="2" strokeLinecap="round"><path d="M6 13v6m-3-3h6m48 23v6m-3-3h6M51 6v4m-2-2h4"/></g> : null}
    </> : null}
  </svg>;
}

export function MergeCartArt() {
  return <svg viewBox="0 0 112 96" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
    <ellipse cx="57" cy="88" rx="43" ry="5" fill="#4b6640" opacity=".15"/>
    <path d="M20 36h5v45h-5Zm68 0h5v45h-5Z" fill="#8b7658"/>
    <path d="M15 31h84v10H15Z" fill="#6d8d75"/><path d="m25 12-12 20h87L87 12Z" fill="#e5d9b5"/>
    <path d="M30 12h12l-4 20H22Zm27 0h12l6 20H56Zm27 0h5l13 20H89Z" fill="#8da58d"/>
    <path d="M15 33h16v10H15Zm32 0h16v10H47Zm32 0h20v10H79Z" fill="#a1b497"/>
    <path d="M22 62h68v21H22Z" fill="#ad8b64"/><path d="M26 67h60v12H26Z" fill="#e0c49c"/>
    <path d="M19 58h74v6H19Z" fill="#c7ac7e"/>
    <circle cx="31" cy="86" r="6" fill="#655a48"/><circle cx="83" cy="86" r="6" fill="#655a48"/>
    <g transform="translate(23 32) scale(.43)"><MergeItemArt level={5}/></g>
    <g transform="translate(60 29) scale(.48)"><MergeItemArt level={6}/></g>
    <path d="M48 45h17v15H48Z" fill="#383d3d"/><path d="M44 43h8v12h-8Zm17 0h8v12h-8Z" fill="#292e30"/><path d="M49 39h15v9H49Z" fill="#383d3d"/><path d="M51 51h11v5H51Z" fill="#8a908c"/><path d="M51 46h2v2h-2Zm9 0h2v2h-2ZM55 51h3v2h-3Z" fill="#101d25"/>
    <path d="M43 71h27v3H43Z" fill="#9e7f62"/><path d="m51 68 5 6 5-6" fill="none" stroke="#bf8585" strokeWidth="3"/>
  </svg>;
}
