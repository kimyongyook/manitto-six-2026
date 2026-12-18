const ink = "#152f53";
const paper = "#fff9e8";
const blue = "#2662db";
const red = "#f05443";
const gold = "#ffbd37";

function Spark({ x, y, size = 1, color = gold }: { x: number; y: number; size?: number; color?: string }) {
  return <path transform={`translate(${x} ${y}) scale(${size})`} d="M0-12Q1-2 9 0Q1 2 0 12Q-1 2-9 0Q-1-2 0-12Z" fill={color} />;
}

function Spruce({ x, y, size }: { x: number; y: number; size: number }) {
  return <g transform={`translate(${x} ${y}) scale(${size})`} stroke={ink} strokeWidth="3">
    <path d="M-3 0V-22H4L5 0Z" fill="#a86542" />
    <path d="M0-101L-17-71L-10-72L-23-48L-15-49L-30-18Q1-10 30-19L15-48L23-48L10-73L17-71Z" fill="#1e817b" />
    <path d="M0-101L-17-71Q-11-68-6-73Q1-66 7-73Q10-70 17-71Z" fill="#f7fdff" />
    <path d="M-22-48Q-16-42-10-48Q-3-40 3-47Q14-39 22-48M-27-19Q-16-12-6-19Q4-11 13-19Q20-14 27-19" stroke="#c0e6ed" strokeWidth="5" fill="none" />
  </g>;
}

function Skyline() {
  return <>
    <g fill="#e3f3ff" stroke="#91bde6" strokeWidth="2.5">
      <path d="M80 91Q64 89 69 76Q72 67 86 69C87 43 126 39 134 63Q152 54 158 74Q176 76 171 89Z" />
      <path d="M487 74C478 67 486 54 496 56Q498 40 513 44C516 15 556 16 561 43Q586 37 590 61C610 57 616 73 606 75Z" />
    </g>
    <circle cx="346" cy="76" r="40" fill="#ffcf60" />
    <path d="M288 83H368M339 95H396M284 71H316" stroke={paper} strokeWidth="5" />
    <path d="M32 196Q54 149 104 132Q137 110 176 135Q267 64 339 111Q406 60 472 90Q499 96 524 121Q603 114 650 225L650 242H38Z" fill="#d2ebf9" />
    <g transform="translate(432 0)" stroke="#467aa9" strokeWidth="2.3">
      <path d="M-5 91L-3 51H4L7 91Z" fill="#faf5e2" />
      <path d="M-11 58L-14 45H14L11 58Z" fill="#81baea" />
      <path d="M-17 45H17M-9 40H10M-4 45L-3 28H3L5 45" fill={paper} />
      <path d="M1 28V5" stroke="#ec6551" strokeWidth="3.3" />
      <path d="M-2 19H4M-3 27H5" stroke="#ec6551" />
      <path d="M-12 50H12M-9 55H9" stroke="#f8fbf3" strokeWidth="2.4" />
    </g>
    <path d="M320 140Q369 86 404 86Q432 74 457 84Q482 71 539 134L578 176Z" fill="#afd7ed" />
    <g fill="#9ec9ec">
      <path d="M71 184V127H87V112H99V135H123V104H148V124H163V85H178V76H186V85H195V135H211V104H234V128H264V114H292V186Z" />
      <path d="M319 151V108H335V97H347V108H366V120H383V100H395V114H423V99H439V120H450V108H469V97H490V120H503V88H520V82H528V88H535V135H547V107H568V140H579V117H597V156H613V205H338Z" />
    </g>
    <path d="M172 94V124M180 94V124M188 94V124M135 112V136M511 95V134M519 95V134M527 95V134M553 115V141M561 115V141" stroke="#dff2fb" strokeWidth="3.8" strokeDasharray="4 6" />
    <path d="M30 246Q80 222 127 236L543 221Q609 205 657 241Q584 254 351 248Q107 276 30 246Z" fill="#e1f3ff" />
    <Spruce x={36} y={244} size={0.8} /><Spruce x={72} y={246} size={1.04} />
    <Spruce x={608} y={232} size={1.17} /><Spruce x={645} y={233} size={0.76} />
    <Spark x={208} y={33} size={1.2} /><Spark x={61} y={120} size={0.86} color={blue} />
    <Spark x={630} y={96} size={1.18} /><Spark x={465} y={38} size={0.69} color="#55a1de" />
    <Spark x={125} y={28} size={0.58} color="#55a1de" /><Spark x={388} y={43} size={0.54} color="#55a1de" />
    <g stroke="#78b9eb" strokeWidth="3" fill="none">
      <path d="M237 56v19m-8-15l16 11m-16 0l16-11M579 92v14m-6-11l12 8m-12 0l12-8" />
    </g>
    <g fill="#82bee9">
      {[[47,87],[164,44],[285,25],[468,65],[606,32],[642,129],[41,145],[111,104],[259,49],[398,67],[193,67],[288,63]].map(([x,y]) => <circle key={x} cx={x} cy={y} r="2.4" />)}
    </g>
  </>;
}

function Cheeks({ x = 17, y = 5 }: { x?: number; y?: number }) {
  return <g fill="#ff9880" stroke="none"><ellipse cx={-x} cy={y} rx="4.4" ry="2.7" /><ellipse cx={x} cy={y} rx="4.4" ry="2.7" /></g>;
}

function Passenger({ index }: { index: number }) {
  switch (index) {
    case 0:
      return <>
        <path fill="#c9814c" d="M-21-12C-39-23-17-37-11-21Q0-25 10-21C20-35 36-20 22-11C30 3 23 20 0 20C-24 20-29 4-21-12Z" />
        <path d="M-21-21l3 2M18-18l3-2" stroke="#8a4c35" />
        <ellipse cx="1" cy="6" rx="10" ry="8" fill="#ffdfae" stroke="none" />
        <path d="M-11-4v2M12-4v2M-1 3h4" strokeWidth="4.4" />
        <path d="M1 5v2m-4 1q4 3 8-1" fill="none" strokeWidth="2" /><Cheeks />
      </>;
    case 1:
      return <>
        <path fill={paper} d="M-14-13C-31-37-12-52-5-16L4-16C4-54 26-40 14-13C35 1 23 21 0 20C-25 21-32-1-14-13Z" />
        <path d="M-15-29l4 9M13-31l-2 10" stroke="#f8a392" strokeWidth="3.7" />
        <path d="M-11 0v1M10 0v1" strokeWidth="4.2" />
        <path d="M-3 5q3 5 6 0M-3 9l3-2 3 2" strokeWidth="2" fill="none" />
        <Cheeks x={16} y={7} />
      </>;
    case 2:
      return <>
        <path d="M-24-3L-24-25L-10-17Q-2-20 9-17L23-25L24-4C33 24-34 28-24-3Z" fill="#ffb250" />
        <path d="M-18-14v-3l4 3M18-14v-3l-4 3" fill="#e56f51" stroke="#e56f51" />
        <path d="M-7-15l2 5M1-16v7M8-15l-1 4M-22-1l5 2M22-1l-5 2" stroke="#c76b34" strokeWidth="3.8" />
        <path d="M-12 0q4-6 8 0M6-1q4-6 8-1M-4 6q3 4 5-1q3 4 5 0" strokeWidth="2.4" fill="none" />
        <path d="M0 3h2" strokeWidth="3" /><Cheeks x={15} y={6} />
      </>;
    case 3:
      return <>
        <path d="M-17-13C-29-13-33-2-29 3Q-33 15-22 14Q-18 14-15 9M16-14C28-14 32-6 29 0Q33 14 23 13Q17 14 15 7" fill="#263349" />
        <path d="M-21-4Q-29-17-19-20Q-18-29-8-26Q0-34 7-26Q18-30 20-19Q29-15 21-4C25 22-23 24-21-4Z" fill="#394252" />
        <path d="M-15-18q2-5 7-3M0-23q4-3 7 1M12-16q4-3 6 2" stroke="#697486" fill="none" strokeWidth="2.6" />
        <path d="M-11-4v2M11-4v2" strokeWidth="5" stroke="#0d1b2b" />
        <path d="M-11-5h.6M11-5h.6" strokeWidth="2.1" stroke="#fff" />
        <path d="M-13 7Q-13 1-7 1Q-1-3 5 1Q12-1 13 7Q14 12 9 13Q3 20-3 15Q-12 17-13 7Z" fill="#a5abb2" strokeWidth="1.5" />
        <path d="M-4 9v3q4 8 8 0V9" fill="#ff9e99" strokeWidth="1.7" />
        <path d="M-2 4h4" strokeWidth="5" /><path d="M-5 8q3 3 5-1q2 3 5 1" fill="none" strokeWidth="1.9" />
      </>;
    case 4:
      return <>
        <path d="M-23 8C-32-35 25-37 24 4C24 24-22 25-23 8Z" fill="#254178" />
        <path d="M-19 6C-20-11-7-17 0-6C11-18 23-3 18 10C14 22-18 21-19 6Z" fill={paper} stroke="none" />
        <path d="M-10-1v2M10-1v2" strokeWidth="4.4" /><Cheeks x={14} y={7} />
        <path d="M-6 6Q0 0 6 6L0 11Z" fill={gold} strokeWidth="1.8" />
        <path d="M-7-22q0-6 3-8M-4-22q1-6 6-7" fill="none" strokeWidth="3.2" />
      </>;
    default:
      return <>
        <path d="M-21-6Q-28-14-26-22L-24-28Q-13-27-8-17Q2-20 9-17Q15-27 25-27Q29-16 22-5L27 4Q24 18 0 20Q-21 19-27 6Z" fill="#e88145" />
        <path d="M-24 3Q-13 1 0 10Q13 0 24 3Q18 17 0 18Q-20 16-24 3Z" stroke="none" fill="#fff5d5" />
        <path d="M-20-21l5 4M21-21l-5 4" stroke="#8d4a36" strokeWidth="3.5" />
        <path d="M-15-1q4-6 8 0" strokeWidth="2.6" fill="none" /><path d="M10-3v2M-1 6h3" strokeWidth="4.3" />
        <path d="M-3 11q3 3 7-1" fill="none" strokeWidth="2" /><Cheeks x={17} y={4} />
      </>;
  }
}

function WindowSeat({ index }: { index: number }) {
  const [scarf, coat, paw] = [
    [red,"#5c97d7","#d6925f"],["#54b9b0","#fc7c67",paper],["#dd5244","#ffbf3b","#ffb250"],
    [gold,"#da6154","#40485a"],["#fa675a","#243e70",paper],["#27a99c","#e58a4b","#ffe1b3"],
  ][index];
  return <g transform={`translate(${108 + index * 78} 184)`} stroke={ink} strokeWidth="2.9">
    <rect x="-34" y="-39" width="68" height="78" rx="13" fill="#c3e6f8" strokeWidth="4" />
    <path d="M-31-23Q-31-36-20-36H21Q30-36 31-26Z" stroke="none" fill="#8ac1e6" />
    <path d="M-29-12l12-13M19-14l9-10" stroke="#edfaff" strokeWidth="3.6" />
    <path d="M-24 36Q-23 14 0 16Q23 16 24 36Z" fill={coat} />
    <g transform={`rotate(${[-6,6,-5,5,-5,6][index]})`}>
      <path d="M-10 21l-3 11 9 1 4-12" fill={scarf} strokeWidth="2.2" />
      <path d="M-18 14Q0 8 19 14Q24 18 19 23Q0 29-18 23Q-25 20-18 14Z" fill={scarf} strokeWidth="2.5" />
      <path d="M8 19l-1 5M14 18l-1 5" stroke={paper} strokeWidth="2.4" />
      <Passenger index={index} />
    </g>
    <path d="M-28 38Q0 40 27 38" stroke={ink} fill="none" strokeWidth="4" />
    {[0,2,3,5].includes(index) && <path d="M-26 37Q-24 27-16 30Q-10 32-11 38Q-19 42-26 37Z" fill={paw} strokeWidth="2.4" />}
    {[0,1,3,4].includes(index) && <path d="M13 38Q11 31 20 30Q28 30 27 37Q20 42 13 38Z" fill={paw} strokeWidth="2.4" />}
  </g>;
}

export function WinterTrain() {
  return <svg className="train-art" width="100%" viewBox="0 0 680 325" fill="none" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="서울의 겨울 풍경을 지나 파란 전철을 타고 가는 동물 친구 여섯">
    <Skyline />
    <g transform="rotate(-3.2 340 195)" stroke={ink} strokeWidth="4">
      <path d="M12 288Q122 279 294 281L643 284Q691 294 626 298L107 300Q49 301 12 288Z" fill="#c4e1fa" stroke="none" />
      <path d="M35 282H648M90 291H200M535 291H613" strokeWidth="4.5" />
      <path d="M216 293H473M37 289H69M635 290H657" stroke="#76a9d9" strokeWidth="3" />
      <path d="M105 249L118 273H217L236 255H434L452 273H558L579 248Z" fill="#486481" />
      {[134,197,467,534].map(x => <g key={x}>
        <circle cx={x} cy="265" r="15.5" fill="#293c5b" />
        <circle cx={x} cy="265" r="7.8" fill="#a9d0ea" strokeWidth="3" />
      </g>)}
      <path d="M232 122L277 96L245 79M229 79H277M265 122L299 96L270 79" strokeWidth="4.5" />
      <path d="M104 122v-8q0-5 6-5h56q6 0 6 5v8M412 122v-8q0-5 7-5h44q7 0 7 5v8" fill="#7da5cd" />
      <path d="M55 157Q55 120 92 120L541 120Q575 120 592 156L629 221Q644 257 609 260H74Q55 260 55 241Z" fill={blue} strokeWidth="5" />
      <path d="M60 163H588L625 228H59Z" fill="#f8f3dd" stroke="none" />
      <path d="M59 168H595M59 229H618" stroke="#162e50" strokeWidth="3.3" />
      <path d="M60 137Q66 119 97 119H539Q566 119 579 137Z" fill={paper} />
      <path d="M71 132Q79 125 99 125H524" stroke="white" strokeWidth="4.5" />
      <path d="M62 249H628Q623 257 606 257H74Q64 257 62 249Z" fill="#174ba6" stroke="none" />
      <path d="M57 241H540" stroke="#74bafa" strokeWidth="4" />
      {Array.from({length:6}, (_,i) => <WindowSeat index={i} key={i} />)}
      <path d="M546 146H585L624 214H557Q546 214 546 201Z" fill="#204c84" strokeWidth="4.3" />
      <path d="M554 153H578L607 205H560Q554 205 554 198Z" fill="#97d7f6" stroke="none" />
      <path d="M557 173L571 158M557 187L578 164" stroke="#e4f6ff" strokeWidth="4.5" />
      <path d="M604 205H580L594 189Z" fill="#639ad1" stroke="none" />
      <path d="M545 224V249" stroke="#153f8c" strokeWidth="3" />
      <path d="M601 232Q598 222 606 222H626Q632 228 632 236H608Q603 236 601 232Z" fill={gold} strokeWidth="3.8" />
      <path d="M609 227H620" stroke={paper} strokeWidth="3" />
      <path d="M85 243h28M122 243h7" stroke={paper} strokeWidth="3.5" />
      <path d="M574 246C572 243 562 238 563 232C564 226 571 226 575 231C580 225 587 227 587 233Q587 238 574 246Z" fill="#ff6856" stroke="#fff6d9" strokeWidth="2.8" />
      <path d="M8 217H43M22 229H34M5 243H41M20 260H75" strokeWidth="4.6" />
      <path d="M13 209H31M31 270H95M647 236h18M645 226l12-4" stroke="#588fcd" strokeWidth="3.5" />
    </g>
    <Spark x={648} y={188} size={0.94} />
    <Spark x={596} y={292} size={0.8} color={red} />
    <Spark x={63} y={286} size={0.7} />
  </svg>;
}
