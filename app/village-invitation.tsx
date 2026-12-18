import "./village-invitation.css";

function LittleVillage() {
  return <svg className="village-invite-art" viewBox="0 0 224 112" fill="none" shapeRendering="crispEdges" aria-hidden="true">
    <path fill="#dce4d1" d="M0 78h224v34H0z"/><path fill="#ded2ba" d="M0 92h224v12H0zM106 60h12v52h-12z"/>
    <path fill="#bccbaa" d="M8 60h26v24H8zM178 64h30v22h-30z"/><path fill="#788c6e" d="M18 40h8v12h8v12H8V52h10zM190 42h8v12h10v14h-30V54h12z"/>
    <path fill="#8c7157" d="M19 75h5v13h-5zM190 77h5v11h-5zM82 45h63v41H82z"/>
    <path fill="#af7658" d="M92 28h43v7h12v7h10v8H70v-8h10v-7h12z"/><path fill="#f5eee0" d="M89 28h48v5H89zM79 35h68v5H79zM69 42h88v5H69z"/>
    <path fill="#ddc8a3" d="M88 52h51v34H88z"/><path fill="#5f745b" d="M108 64h13v22h-13z"/><path fill="#eddea9" d="M93 58h10v11H93zM126 58h9v11h-9z"/>
    <path fill="#665b4e" d="M54 72h5v18h-5zM160 69h5v21h-5z"/><path fill="#bc9069" d="M44 61h25v17H44zM150 58h26v18h-26z"/><path fill="#f6ead1" d="M48 65h17v9H48zM155 62h16v9h-16z"/>
    <path fill="#4c5a45" d="M40 85h12v4H40zM37 89h18v9H37z"/><path fill="#efc6a0" d="M40 89h12v9H40z"/><path fill="#698c81" d="M37 98h18v9H37z"/><path fill="#3c4c43" d="M39 107h6v4h-6zM48 107h6v4h-6z"/>
    <path fill="#75624f" d="M168 84h12v4h-12zM165 88h18v9h-18z"/><path fill="#f0cfab" d="M168 89h12v8h-12z"/><path fill="#c58a73" d="M165 98h18v9h-18z"/><path fill="#3c4c43" d="M167 107h6v4h-6zM176 107h6v4h-6z"/>
    <path fill="#bb9452" d="M29 18h3v5h5v3h-5v5h-3v-5h-5v-3h5zM183 12h3v4h4v3h-4v4h-3v-4h-4v-3h4z"/>
  </svg>;
}

export function VillageInvitation({ ready }: { ready: boolean }) {
  return <section className="village-invitation" aria-labelledby="village-invitation-title">
    <LittleVillage/>
    <div className="village-invitation-copy"><span className="eyebrow">A LITTLE PLACE FOR OUR SIX</span><h2 id="village-invitation-title">편지 사이에, 잠깐 만나.</h2><p>치이카와·우사기와 인사하고, 친구들과 별을 주워요.<br/>꽃밭과 코코아 가게가 있는 우리의 작은 마을.</p><span className="village-invitation-note">{ready ? "마니또 상대가 정해지기 전에도 들어갈 수 있어요." : "기존에 로그인한 기기에서 입장할 수 있어요."}</span></div>
    <a className="village-invitation-link" href={ready ? "/village" : "/"}>{ready ? "겨울 마을 들어가기" : "일정으로 돌아가기"}<span aria-hidden="true">↗</span></a>
  </section>;
}
