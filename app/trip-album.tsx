"use client";
import { useEffect, useRef, useState } from "react";
import type { PhotoCard, Trip } from "@/lib/outing-types";
import { Icon } from "./trip-icons";

function Photo({ item }: { item: PhotoCard }) {
  const [failed, setFailed] = useState(false);
  if (!item.hasPhoto || failed) return <div className="trip-post"><Icon name="mail" size={45}/>{failed ? "사진을 다시 열어 주세요." : item.giver + "의 편지"}</div>;
  return <img alt={item.title} loading="lazy" src={`/api/outing/photos/${item.id}`} onError={() => setFailed(true)}/>;
}

function Lightbox({ items, selected, close }: { items: PhotoCard[]; selected: number; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(selected);
  const touch = useRef(0);
  const item = items[index];
  const go = (delta: number) => setIndex(i => (i + delta + items.length) % items.length);
  useEffect(() => {
    const el = dialog.current!;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden"; el.showModal();
    return () => { el.close(); document.body.style.overflow = prev; };
  }, []);
  return <dialog ref={dialog} aria-label="추억 크게 보기" className="trip-dialog"
    onClick={e => { if (e.target === e.currentTarget) close(); }}
    onCancel={close} onKeyDown={e => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }}>
    <div><div className="trip-dialog-head"><b>{item.giver} → {item.recipient}</b><span>{index + 1} / {items.length}</span>
      <button aria-label="닫기" onClick={close}><Icon name="close"/></button></div>
      <div key={item.id} className="trip-dialog-content" onTouchStart={e => {touch.current = e.touches[0].clientX;}}
        onTouchEnd={e => {const dx=e.changedTouches[0].clientX-touch.current;if(Math.abs(dx)>70) go(dx<0 ? 1 : -1);}}>
        <Photo item={item}/><article><small>{item.happenedOn.replaceAll("-", ". ")}</small><h3>{item.title}</h3>
          {item.questTitle && <b>미션 · {item.questTitle}</b>}<p>{item.note}</p></article>
      </div>
      {items.length > 1 && <div className="trip-dialog-nav"><button onClick={() => go(-1)}><Icon name="prev"/>이전</button><button onClick={() => go(1)}>다음<Icon name="next"/></button></div>}
    </div>
  </dialog>;
}
export function TripAlbum({ trip, countdown, reload, failed }: { trip: Trip | null; countdown: string; reload: () => void; failed: boolean }) {
  const [selected, setSelected] = useState<number | null>(null);
  const [giver, setGiver] = useState("");
  const items = (trip?.memories ?? []).filter(item => !giver || giver === item.giver);
  if (!trip?.pairings) return <section id="album" className="trip-lock">
    <div className="lock-graphic"><Icon name="mail" size={56}/><span><Icon name="lock" size={20}/></span></div>
    <div><small>12.16 WED　/　16:00 KST</small><h2>누가 내 마니또였을까?</h2>
      <p>{failed ? "앨범을 연결하지 못했어요. 잠시 후 다시 열어 주세요." : trip?.stay ? "오후 4시가 되면 여섯 명의 배정표와 사진, 이야기가 여기서 열려요." : "단톡방 전용 링크로 들어오면 12월 16일 오후 4시부터 함께 볼 수 있어요."}</p></div>
    {failed ? <button onClick={reload}>다시 연결하기</button> : <strong>{countdown}</strong>}
  </section>;
  return <section id="album" className="trip-gallery">
    <div className="trip-heading"><h2><Icon name="mail" size={26}/>우리의 마니또</h2><button onClick={reload}><Icon name="refresh" size={16}/>새로고침</button></div>
    <p>왼쪽이 챙겨 준 사람, 오른쪽이 받은 사람이에요. 한 쌍을 누르면 그 사람이 남긴 기록만 보여요.</p>
    <div className="trip-pairs">{trip.pairings.map(pair => <button key={pair.giver} aria-pressed={giver === pair.giver} onClick={() => { setGiver(giver === pair.giver ? "" : pair.giver);setSelected(null); }}>
      <span>{pair.giver}</span><Icon name="arrow"/><b>{pair.recipient}</b></button>)}</div>
    <div className="trip-heading"><h2><Icon name="album" size={24}/>{giver ? giver + "의 기록" : "우리의 폴라로이드"} <small>{items.length}장</small></h2>{giver && <button onClick={() => setGiver("")}>전체 보기</button>}</div>
    {items.length === 0 ? <p>아직 남긴 기록이 없어요.</p> : <div className="trip-photos">{items.map((item,i) => <button key={item.id} onClick={() => setSelected(i)}>
      <Photo item={item}/><small>{item.happenedOn.replaceAll("-", ". ")}　·　{item.giver} → {item.recipient}</small><b>{item.title}</b>
      {item.note && <span>{item.note}</span>}</button>)}</div>}
    {selected !== null && items[selected] && <Lightbox key={items.map(i=>i.id).join()} selected={selected} items={items} close={() => setSelected(null)}/>}
  </section>;
}
