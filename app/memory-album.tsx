"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import type { MemoryEntry, MemoryFeed } from "@/lib/memories";
import type { ParticipantName, PublicState } from "@/lib/shared";
import { PRIVATE_SESSION_CHANGED, PRIVATE_SESSION_CHANNEL, PrivateReadGate } from "@/lib/private-view";
import "./memory-album-privacy.css";

export interface QuestMemoryIntent {
  viewerName: ParticipantName;
  quest: { id: string; revision?: string; title: string; day: string; goal: string };
  memoryId: string | null;
}

type AlbumNotice = { kind: "success" | "error"; text: string } | null;
type PreparedPhoto = { file: File; preview: string };
const MAX_ORIGINAL_BYTES = 20_000_000;
const MAX_PHOTO_PIXELS = 40_000_000;
const MAX_UPLOAD_BYTES = 1_500_000;
const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

function AlbumIcon({ kind = "camera", size = 22 }: { kind?: "camera" | "plus" | "close" | "lock" | "pencil" | "arrow" | "heart"; size?: number }) {
  const shapes: Record<typeof kind, ReactNode> = {
    camera: <><path d="M4 7h4l2-3h4l2 3h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="3.5"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    lock: <><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/></>,
    pencil: <><path d="m14 5 5 5M4 20l5-1L20 8a2.1 2.1 0 0 0-5-5L4 14l-1 7Z"/><path d="M13 21h8"/></>,
    arrow: <path d="M4 12h16m-6-6 6 6-6 6"/>,
    heart: <path d="M20 5c-2-2-6-2-8 1-2-3-6-3-8-1-3 3-1 7 1 9l7 7 7-7c2-2 4-6 1-9Z"/>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[kind]}</svg>;
}

function EmptyPolaroids() {
  return <div className="album-paper-art" aria-hidden="true"><div className="album-art-back"><span className="album-art-lines"/><span className="album-art-lines"/><span className="album-art-lines"/><span className="album-art-heart">♡</span></div><div className="album-art-front"><span className="memory-tape"/><div className="album-art-window"><AlbumIcon kind="heart" size={39}/><span className="album-art-spark">✧</span></div><span className="album-art-caption">little things, lasting memories.</span></div><span className="album-art-label">KEEP THIS MOMENT</span></div>;
}

export function MemoryAlbumTeaser({ revealed = false }: { revealed?: boolean }) {
  return <section className="album-teaser" aria-labelledby="album-teaser-title"><div className="album-teaser-copy"><span className="eyebrow">OUR WINTER, COLLECTED</span><h2 id="album-teaser-title">다정했던 순간들을,<br/><em>한 장씩 모아둘게요.</em></h2><p>살짝 건넨 선물, 몰래 챙긴 작은 마음.<br/>사진과 글로 남겨 두면 우리만의 앨범이 돼요.</p><div className="album-teaser-reveal"><AlbumIcon kind={revealed ? "heart" : "lock"} size={14}/><span>{revealed ? "이제 우리 여섯 명이 함께 보는 앨범" : "12월 16일 오후 4시에 함께 보기"}</span></div><p className="album-teaser-start">{revealed ? <>단톡방 링크를 열면,<br/>우리가 남긴 겨울을 함께 펼칠 수 있어요.</> : <>기존에 로그인한 기기에서,<br/>나만의 첫 기록을 남길 수 있어요.</>}</p></div><EmptyPolaroids/><div className="album-teaser-footer"><span>A SMALL GIFT. A GOOD MEMORY.</span><span>{revealed ? "OPENED TOGETHER" : "TO BE OPENED"} · 12.16 <span aria-hidden="true">✳</span></span></div></section>;
}

function koreanToday(timestamp: string): string {
  return new Date(Date.parse(timestamp) + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function displayDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${Number(month)}월 ${Number(day)}일`;
}

function photoURL(entry: MemoryEntry): string {
  return `/api/memories/${encodeURIComponent(entry.id)}/photo?v=${encodeURIComponent(entry.updatedAt)}`;
}

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error && /[가-힣]/.test(error.message) ? error.message : fallback;
}

async function responseData(response: Response) {
  const data = await response.json().catch(() => ({})) as { error?: string; message?: string };
  if (!response.ok) {
    const message = typeof data.error === "string" ? data.error : typeof data.message === "string" ? data.message : "";
    if (/[가-힣]/.test(message)) throw new Error(message);
    if (response.status === 401 || response.status === 403) throw new Error("본인 확인이 필요해요. 페이지를 새로고침하고 다시 로그인해 주세요.");
    if (response.status === 413) throw new Error("사진이 너무 커요. 더 작은 사진을 골라 주세요.");
    if (response.status === 429) throw new Error("잠시 뒤에 다시 시도해 주세요.");
    throw new Error("요청을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.");
  }
  return data;
}

async function preparePhoto(file: File): Promise<File> {
  if (file.size === 0) throw new Error("비어 있는 사진이에요. 다른 사진을 골라 주세요.");
  if (file.size > MAX_ORIGINAL_BYTES) throw new Error("20MB 이하의 사진을 골라 주세요.");
  if (/\.(gif|svg|svgz)$/i.test(file.name) || /image\/(gif|svg\+xml)/i.test(file.type)) throw new Error("움직이는 사진과 SVG는 넣을 수 없어요. JPG, PNG, WEBP 사진을 골라 주세요.");
  const header = new Uint8Array(await file.slice(0, 40).arrayBuffer());
  const text = (start: number, end: number) => String.fromCharCode(...header.slice(start, end));
  const jpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const png = header[0] === 0x89 && text(1, 4) === "PNG" && header[4] === 0x0d && header[5] === 0x0a;
  const webp = text(0, 4) === "RIFF" && text(8, 12) === "WEBP";
  const heic = text(4, 8) === "ftyp" && /heic|heix|hevc|hevx|mif1|msf1/.test(text(8, 40)) && !/avif|avis/.test(text(8, 40));
  if (!jpeg && !png && !webp && !heic) throw new Error("JPG, PNG, WEBP 사진을 골라 주세요. HEIC는 이 브라우저가 지원할 때 사용할 수 있어요.");

  let source: ImageBitmap | HTMLImageElement;
  let sourceURL: string | null = null;
  try {
    try {
      source = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      sourceURL = URL.createObjectURL(file);
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("decode"));
        image.src = sourceURL!;
      });
      source = image;
    }
  } catch {
    if (sourceURL) URL.revokeObjectURL(sourceURL);
    throw new Error(heic ? "이 브라우저에서 HEIC 사진을 열 수 없어요. JPG로 저장하거나 스크린샷으로 올려 주세요." : "사진을 열 수 없어요. 다른 사진을 골라 주세요.");
  }

  try {
    const width = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
    const height = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
    if (!width || !height || width * height > MAX_PHOTO_PIXELS) throw new Error("4,000만 화소 이하의 사진을 골라 주세요. 사진을 조금 줄여서 다시 올릴 수 있어요.");
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("사진을 준비하지 못했어요. 다른 브라우저에서 다시 시도해 주세요.");
    let scale = Math.min(1, 1600 / Math.max(width, height));
    let quality = 0.82;
    for (let attempt = 0; attempt < 7; attempt++) {
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!blob) throw new Error("사진을 준비하지 못했어요. 다른 사진을 골라 주세요.");
      if (blob.size <= MAX_UPLOAD_BYTES) return new File([blob], "manitto-memory.jpg", { type: "image/jpeg" });
      scale *= 0.82;
      quality = Math.max(0.6, quality - 0.06);
    }
    throw new Error("사진을 충분히 줄이지 못했어요. 다른 사진을 골라 주세요.");
  } finally {
    if ("close" in source) source.close();
    if (sourceURL) URL.revokeObjectURL(sourceURL);
  }
}

function AlbumDialog({ children, className = "", labelledBy, onClose, closeDisabled = false }: { children: ReactNode; className?: string; labelledBy: string; onClose: () => void; closeDisabled?: boolean }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { dialog?.close(); document.body.style.overflow = previousOverflow; };
  }, []);
  return <dialog ref={dialogRef} className={`album-dialog ${className}`} aria-labelledby={labelledBy} onCancel={(event) => { event.preventDefault(); if (!closeDisabled) onClose(); }}><button type="button" className="album-close" aria-label="닫기" disabled={closeDisabled} onClick={onClose}><AlbumIcon kind="close" size={20}/></button>{children}</dialog>;
}

function QuestMemoryLabel({ quest, editor = false }: { quest: QuestMemoryIntent["quest"]; editor?: boolean }) {
  return <aside className={`memory-quest-label ${editor ? "is-editor" : ""}`} aria-label="이 기록의 일일 미션"><span><AlbumIcon kind="lock" size={12}/>{displayDate(quest.day)}의 일일 미션{editor ? " · 자동 연결" : ""}</span><strong>{quest.title}</strong><p>{quest.goal}</p>{editor ? <small>미션 정보는 자동으로 붙여 두었어요. 아래에는 실제로 해 본 일을 자유롭게 남겨 주세요.</small> : null}</aside>;
}

function MemoryEditor({ entry, today, revealed, quest: questIntent, onClose, onSave }: { entry: MemoryEntry | null; today: string; revealed: boolean; quest?: QuestMemoryIntent["quest"]; onClose: () => void; onSave: (form: FormData, id?: string) => Promise<void> }) {
  const quest = entry?.quest ?? questIntent;
  const initialTitle = entry?.title ?? (quest ? "오늘의 미션을 마치고" : "");
  const initialDay = entry?.happenedOn ?? quest?.day ?? today;
  const [title, setTitle] = useState(initialTitle);
  const [note, setNote] = useState(entry?.note ?? "");
  const [happenedOn, setHappenedOn] = useState(initialDay);
  const [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const photoVersion = useRef(0);
  const currentPhoto = useRef<PreparedPhoto | null>(null);
  const operationActive = useRef(false);
  const mounted = useRef(true);
  const busy = saving || processing;
  const dirty = title !== initialTitle || note !== (entry?.note ?? "") || happenedOn !== initialDay || photo !== null || removePhoto;
  const visiblePhoto = photo?.preview ?? (entry?.hasPhoto && !removePhoto ? photoURL(entry) : null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; photoVersion.current++; if (currentPhoto.current) URL.revokeObjectURL(currentPhoto.current.preview); };
  }, []);

  function requestClose() {
    if (busy) return;
    if (dirty) setDiscarding(true);
    else onClose();
  }

  async function selectPhoto(file?: File) {
    if (!file || busy || operationActive.current) return;
    operationActive.current = true;
    const version = ++photoVersion.current;
    setProcessing(true); setError(null); setDragOver(false);
    try {
      const prepared = await preparePhoto(file);
      if (!mounted.current || version !== photoVersion.current) return;
      if (currentPhoto.current) URL.revokeObjectURL(currentPhoto.current.preview);
      const next = { file: prepared, preview: URL.createObjectURL(prepared) };
      currentPhoto.current = next;
      setPhoto(next); setRemovePhoto(false);
    } catch (cause) { if (mounted.current && version === photoVersion.current) setError(messageFrom(cause, "사진을 준비하지 못했어요.")); }
    finally { if (version === photoVersion.current) { operationActive.current = false; if (mounted.current) setProcessing(false); } }
  }

  function changePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    void selectPhoto(file);
  }

  function clearPhoto() {
    if (currentPhoto.current) URL.revokeObjectURL(currentPhoto.current.preview);
    currentPhoto.current = null; setPhoto(null); setRemovePhoto(Boolean(entry?.hasPhoto));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || operationActive.current) return;
    if (!title.trim()) { setError("이 순간에 짧은 제목을 붙여 주세요."); return; }
    if (quest && !note.trim()) { setError("미션으로 실제로 해 본 일을 한 줄만 남겨 주세요. 사진은 없어도 괜찮아요."); return; }
    operationActive.current = true; setSaving(true); setError(null);
    const form = new FormData();
    form.set("title", title.trim()); form.set("note", note.trim()); form.set("happenedOn", happenedOn);
    if (quest && !entry) form.set("questId", quest.id);
    if (photo) form.set("photo", photo.file);
    else if (removePhoto) form.set("removePhoto", "true");
    try { await onSave(form, entry?.id); }
    catch (cause) { if (mounted.current) setError(messageFrom(cause, "기록을 저장하지 못했어요.")); }
    finally { operationActive.current = false; if (mounted.current) setSaving(false); }
  }

  return <AlbumDialog className="memory-editor" labelledBy="memory-editor-title" onClose={requestClose} closeDisabled={busy}><div className="editor-top"><span className="eyebrow">A LITTLE KINDNESS, KEPT</span><h2 id="memory-editor-title">{entry ? "한 장의 마음을 다듬어요." : quest ? "미션의 순간을 한 장 남겨요." : "오늘의 다정함을 붙여요."}</h2><p>{revealed ? "기록을 남기면 우리 여섯 명이 함께 볼 수 있어요." : "12월 16일 오후 4시부터 단톡방 링크에 공개되는 기록이에요."}</p></div>{quest ? <QuestMemoryLabel quest={quest} editor/> : null}<form onSubmit={(event) => void save(event)}>
    <div className="editor-layout"><div className="editor-photo-column"><div className={`photo-mount ${dragOver ? "is-dragging" : ""} ${visiblePhoto ? "has-photo" : ""}`} onDragOver={(event) => { event.preventDefault(); if (!busy) setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={(event) => { event.preventDefault(); setDragOver(false); if (!busy) void selectPhoto(event.dataTransfer.files?.[0]); }}><span className="memory-tape"/>{visiblePhoto ? <><img className="editor-photo" src={visiblePhoto} alt="기록에 붙일 선물 사진"/><div className="photo-mount-actions"><button type="button" disabled={busy} onClick={() => photoInput.current?.click()}>사진 바꾸기</button><button type="button" disabled={busy} onClick={clearPhoto}>사진 빼기</button></div></> : <button type="button" className="photo-picker" disabled={busy} onClick={() => photoInput.current?.click()}><span className="photo-picker-icon"><AlbumIcon size={30}/></span><strong>{processing ? "사진을 준비하고 있어요…" : "사진 한 장 붙이기"}</strong><span>여기에 놓거나 눌러서 골라 주세요</span><small>사진 없이 글만 남겨도 좋아요.</small></button>}{processing ? <div className="photo-processing" role="status"><span className="album-spinner"/>사진을 예쁘게 준비하는 중…</div> : null}</div><input ref={photoInput} type="file" accept={PHOTO_ACCEPT} className="sr-only" tabIndex={-1} aria-label="선물 사진 파일 선택" disabled={busy} onChange={changePhoto}/><p className="photo-help">JPG · PNG · WEBP, 원본 20MB까지<br/>휴대폰 사진은 알맞은 크기로 줄여서 보관해요.</p><div className="editor-sticker" aria-hidden="true">small gift,<br/><em>big smile.</em><span>✳</span></div></div>
      <div className="editor-fields"><div className="memory-field"><label htmlFor="memory-date">마음을 건넨 날</label><input id="memory-date" name="happenedOn" type="date" value={happenedOn} max={today} required disabled={busy} onChange={(event) => setHappenedOn(event.target.value)}/></div><div className="memory-field"><div className="memory-field-label"><label htmlFor="memory-title">이 순간의 제목 <span aria-hidden="true">*</span></label><span>{title.length}/80</span></div><input id="memory-title" name="title" type="text" value={title} required maxLength={80} placeholder="어떤 마음을 전했나요?" disabled={busy} onChange={(event) => setTitle(event.target.value)}/></div><div className="memory-field"><div className="memory-field-label"><label htmlFor="memory-note">{quest ? "미션으로 해 본 일" : "오래 기억하고 싶은 이야기"} {quest ? <span aria-hidden="true">*</span> : <span className="optional-label">선택</span>}</label><span>{note.length}/1,200</span></div><textarea id="memory-note" name="note" rows={6} value={note} required={Boolean(quest)} maxLength={1200} placeholder={quest ? "실제로 해 본 일을 한 줄만 남겨 주세요. 기억에 남는 순간이나 계획과 달라진 이야기도 좋아요. 사진은 없어도 괜찮아요." : "준비할 때의 마음, 건네던 순간, 들키지 않으려던 작은 작전까지."} disabled={busy} onChange={(event) => setNote(event.target.value)}/></div><p className="editor-privacy"><AlbumIcon kind={revealed ? "heart" : "lock"} size={13}/>{revealed ? "우리 여섯 명에게만 공개되는 앨범이에요." : "공개일 전에는 작성한 나만 볼 수 있어요."}</p></div></div>
    <div className="memory-form-notice" aria-live="polite" aria-atomic="true">{error ? <p className="notice error">{error}</p> : null}</div>{discarding ? <div className="discard-confirm" role="alert"><p>작성 중인 내용을 닫을까요?<br/><span>아직 저장하지 않은 내용은 사라져요.</span></p><div><button type="button" className="album-outline-button" onClick={() => setDiscarding(false)}>계속 쓰기</button><button type="button" className="album-danger-text" onClick={onClose}>저장하지 않고 닫기</button></div></div> : <div className="editor-actions"><button type="button" className="album-text-button" disabled={busy} onClick={requestClose}>다음에 쓸게요</button><button type="submit" className="album-primary-button" disabled={busy}>{saving ? "앨범에 붙이는 중…" : processing ? "사진 준비 중…" : entry ? "수정한 기록 저장" : "앨범에 한 장 남기기"}<AlbumIcon kind="arrow" size={18}/></button></div>}
  </form></AlbumDialog>;
}

function MemoryPhoto({ entry, onOpen }: { entry: MemoryEntry; onOpen: () => void }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div className="memory-photo-error"><AlbumIcon/><span>사진을 불러오지 못했어요.</span><button type="button" className="album-text-button" onClick={() => setFailed(false)}>다시 보기</button></div>;
  // These same-origin image requests carry the session cookie; a public image optimizer must not fetch them.
  return <button type="button" className="memory-photo-button" onClick={onOpen} aria-label={`${entry.title} 사진 크게 보기`}><img src={photoURL(entry)} alt={`${entry.title}의 선물 사진`} loading="lazy" decoding="async" onError={() => setFailed(true)}/><span className="photo-zoom-label">사진 크게 보기 <span aria-hidden="true">↗</span></span></button>;
}

function MemoryCard({ entry, index, revealed, own, disabled, onEdit, onDelete, onPhoto }: { entry: MemoryEntry; index: number; revealed: boolean; own: boolean; disabled: boolean; onEdit: () => void; onDelete: () => void; onPhoto: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const longNote = entry.note.length > 180;
  return <article className={`memory-card memory-card-${index % 3} ${entry.hasPhoto ? "with-photo" : "note-only"}`}><span className="memory-tape" aria-hidden="true"/><div className="memory-card-top"><span>MEMORY {String(index + 1).padStart(2, "0")}</span><time dateTime={entry.happenedOn}>{displayDate(entry.happenedOn)}</time></div>{entry.hasPhoto ? <MemoryPhoto key={`${entry.id}-${entry.updatedAt}`} entry={entry} onOpen={onPhoto}/> : <div className="memory-note-flourish" aria-hidden="true"><AlbumIcon kind="heart" size={24}/><span>a moment to remember</span></div>}<div className="memory-card-writing"><h3>{entry.title}</h3>{entry.quest ? <QuestMemoryLabel quest={entry.quest}/> : null}{entry.note ? <><p id={`memory-note-${entry.id}`} className={`memory-note ${longNote && !expanded ? "is-folded" : ""}`}>{entry.note}</p>{longNote ? <button type="button" className="memory-read-more" aria-expanded={expanded} aria-controls={`memory-note-${entry.id}`} onClick={() => setExpanded((value) => !value)}>{expanded ? "이야기 접기 −" : "이야기 더 읽기 +"}</button> : null}</> : null}<div className="memory-signature">{revealed ? <><span>From. <strong>{entry.giver}</strong></span><span className="signature-arrow" aria-hidden="true">→</span><span>To. <strong>{entry.recipient}</strong></span></> : <><AlbumIcon kind="lock" size={11}/><span>아직은 나만의 비밀 기록</span></>}</div></div>{own ? <div className="memory-card-actions"><button type="button" disabled={disabled} onClick={onEdit} aria-label={`${entry.title} 기록 수정`}><AlbumIcon kind="pencil" size={12}/>수정</button><button type="button" disabled={disabled} onClick={onDelete} aria-label={`${entry.title} 기록 삭제`}>삭제</button></div> : null}</article>;
}

function DeleteMemoryDialog({ entry, onClose, onDelete }: { entry: MemoryEntry; onClose: () => void; onDelete: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    if (busy) return;
    setBusy(true); setError(null);
    try { await onDelete(); }
    catch (cause) { setError(messageFrom(cause, "기록을 지우지 못했어요.")); setBusy(false); }
  }
  return <AlbumDialog className="memory-delete-dialog" labelledBy="delete-memory-title" onClose={onClose} closeDisabled={busy}><span className="eyebrow">ONE LESS PAGE</span><h2 id="delete-memory-title">이 기록을 앨범에서 뺄까요?</h2><p className="delete-memory-name">“{entry.title}”</p><p className="delete-memory-help">사진과 글이 함께 삭제돼요.<br/>삭제한 기록은 되돌릴 수 없어요.</p><div aria-live="polite">{error ? <p className="notice error">{error}</p> : null}</div><div className="delete-memory-actions"><button type="button" className="album-outline-button" onClick={onClose} disabled={busy} autoFocus>그대로 둘게요</button><button type="button" className="album-danger-button" onClick={() => void remove()} disabled={busy}>{busy ? "삭제 중…" : "기록 삭제하기"}</button></div></AlbumDialog>;
}

export function MemoryAlbum({ state, questIntent, onQuestIntentClose, onQuestSaved }: { state: PublicState; questIntent: QuestMemoryIntent | null; onQuestIntentClose: () => void; onQuestSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [questSaved, setQuestSaved] = useState(false);
  const activeQuest = questIntent?.viewerName === state.viewer?.name ? questIntent : null;
  useEffect(() => {
    if (questIntent) { setOpen(false); setQuestSaved(false); }
  }, [questIntent]);


  useEffect(() => {
    const conceal = () => { setOpen(false); setQuestSaved(false); onQuestIntentClose(); };
    const visibility = () => { if (document.hidden) conceal(); };
    // Native file pickers blur the window. Keep a deliberate editing session
    // intact there; switching apps/tabs still conceals it on visibilitychange.
    const blur = () => { if (!document.querySelector("dialog[open]")) conceal(); };
    window.addEventListener("blur", blur);
    window.addEventListener("pagehide", conceal);
    document.addEventListener("visibilitychange", visibility);
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(PRIVATE_SESSION_CHANNEL);
        channel.onmessage = event => { if (event.data === PRIVATE_SESSION_CHANGED) conceal(); };
      }
    } catch { /* Page visibility also protects browsers without BroadcastChannel. */ }
    return () => {
      window.removeEventListener("blur", blur);
      window.removeEventListener("pagehide", conceal);
      document.removeEventListener("visibilitychange", visibility);
      channel?.close();
    };
  }, [onQuestIntentClose]);

  return <div className={`sealed-album ${open ? "is-open" : ""}`}>
    <div className="sealed-album-cover">
      <span className="sealed-album-icon" aria-hidden="true"><AlbumIcon kind={open ? "camera" : "lock"} size={25}/></span>
      <div className="sealed-album-copy"><span className="eyebrow">OUR WINTER, SAFELY KEPT</span><h2>내 폴라로이드 기록</h2><p>{open ? "다 봤다면 앨범을 다시 접어 두세요." : "사진과 이야기는 펼칠 때만 보여요."}</p></div>
      <button type="button" className="album-outline-button" aria-expanded={open} aria-controls="private-album-contents" onClick={() => setOpen(value => !value)}>{open ? "앨범 접어 두기" : "앨범 펼쳐 보기"}<AlbumIcon kind={open ? "lock" : "arrow"} size={16}/></button>
    </div>
    {questSaved ? <p className="sealed-album-saved" role="status">미션 이름과 함께 폴라로이드를 남겼어요.{!open ? " 앨범은 접어 두었어요." : ""}</p> : null}
    <div id="private-album-contents">{open && !activeQuest ? <MemoryAlbumContents state={state} onQuestSaved={onQuestSaved}/> : null}</div>
    {activeQuest ? <QuestMemoryComposer state={state} intent={activeQuest} onClose={onQuestIntentClose} onSaved={() => { setQuestSaved(true); onQuestSaved(); onQuestIntentClose(); }}/>: null}
  </div>;
}

function QuestMemoryComposer({ state, intent, onClose, onSaved }: { state: PublicState; intent: QuestMemoryIntent; onClose: () => void; onSaved: () => void }) {
  const [loaded, setLoaded] = useState<{ entry: MemoryEntry | null; revealed: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const reads = useRef(new PrivateReadGate());
  const mutation = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const viewerName = state.viewer?.name;

  useEffect(() => {
    mounted.current = true;
    reads.current.resume();
    const ticket = reads.current.begin();
    setLoaded(null); setError(null);
    async function load() {
      if (!ticket || document.hidden || viewerName !== intent.viewerName) return;
      try {
        // The album stays sealed. Load only to find this participant's linked
        // record and to enforce the server's current writing permissions.
        const response = await fetch("/api/memories", { credentials: "same-origin", cache: "no-store", headers: { "X-Memory-Viewer": encodeURIComponent(intent.viewerName) }, signal: ticket.signal });
        if (!response.ok) await responseData(response);
        const feed = await response.json() as MemoryFeed;
        if (!mounted.current || !reads.current.accepts(ticket) || document.hidden) return;
        const entry = feed.entries.find(item => item.giver === intent.viewerName && item.quest?.id === intent.quest.id) ?? null;
        if (!entry && !feed.canWrite) throw new Error("새 기록을 남길 수 없어요. 앨범의 남은 자리를 확인해 주세요. 미션 완료 표시는 유지돼요.");
        setLoaded({ entry, revealed: feed.revealed });
      } catch (cause) {
        if (mounted.current && reads.current.accepts(ticket)) setError(messageFrom(cause, "기록장을 준비하지 못했어요. 잠시 뒤 다시 열어 주세요."));
      }
    }
    void load();
    return () => { mounted.current = false; reads.current.pause(); mutation.current?.abort(); mutation.current = null; };
  }, [attempt, intent, viewerName]);

  async function save(form: FormData, id?: string) {
    if (!mounted.current || mutation.current || document.hidden || viewerName !== intent.viewerName) return;
    const controller = new AbortController(); mutation.current = controller;
    try {
      // Only the stable ID is sent. The server supplies the mission label and
      // verifies that it belongs to this participant and is already completed.
      if (!id) {
        form.set("questId", intent.quest.id);
        if (intent.quest.revision) form.set("questRevision", intent.quest.revision);
      }
      const response = await fetch(id ? `/api/memories/${encodeURIComponent(id)}` : "/api/memories", { method: id ? "PATCH" : "POST", credentials: "same-origin", cache: "no-store", headers: { "X-Memory-Viewer": encodeURIComponent(intent.viewerName) }, body: form, signal: controller.signal });
      await responseData(response);
      if (mounted.current && !controller.signal.aborted && !document.hidden) onSaved();
    } finally { if (mutation.current === controller) mutation.current = null; }
  }

  if (loaded) return <MemoryEditor entry={loaded.entry} quest={intent.quest} today={koreanToday(state.serverNow)} revealed={state.phase === "revealed" || loaded.revealed} onClose={onClose} onSave={save}/>;
  return <AlbumDialog className="quest-memory-loading" labelledBy="quest-memory-loading-title" onClose={onClose}><span className="eyebrow">ONE MISSION, ONE MEMORY</span><h2 id="quest-memory-loading-title">미션의 순간을 담을 한 장</h2>{error ? <><p className="notice error" role="alert">{error}</p><button type="button" className="album-primary-button" onClick={() => setAttempt(value => value + 1)}>기록장 다시 열기</button></> : <p role="status"><span className="album-spinner"/>폴라로이드를 준비하고 있어요…</p>}<p className="quest-memory-completed-note">미션 완료는 저장됐어요. 기록은 나중에 남겨도 괜찮아요.</p></AlbumDialog>;
}

function MemoryAlbumContents({ state, onQuestSaved }: { state: PublicState; onQuestSaved: () => void }) {
  const [feed, setFeed] = useState<MemoryFeed | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<AlbumNotice>(null);
  const [editor, setEditor] = useState<{ entry: MemoryEntry | null } | null>(null);
  const [deleting, setDeleting] = useState<MemoryEntry | null>(null);
  const [photo, setPhoto] = useState<MemoryEntry | null>(null);
  const [filter, setFilter] = useState<"all" | "mine">("all");
  const [mutating, setMutating] = useState(false);
  const reads = useRef(new PrivateReadGate());
  const mutationController = useRef<AbortController | null>(null);
  const mutationVersion = useRef(0);
  const mutationActive = useRef(false);
  const mounted = useRef(true);
  const name = state.viewer?.name;

  const clearPrivate = useCallback(() => {
    mutationVersion.current += 1;
    mutationController.current?.abort(); mutationController.current = null;
    mutationActive.current = false;
    setFeed(null); setEditor(null); setDeleting(null); setPhoto(null); setNotice(null); setMutating(false);
  }, []);

  const refresh = useCallback(async (): Promise<boolean> => {
    if (!mounted.current || document.hidden || !name) return false;
    const ticket = reads.current.begin();
    if (!ticket) return false;
    try {
      const response = await fetch("/api/memories", { cache: "no-store", credentials: "same-origin", headers: { "X-Memory-Viewer": encodeURIComponent(name) }, signal: ticket.signal });
      if (!response.ok) await responseData(response);
      const next = await response.json() as MemoryFeed;
      if (!mounted.current || !reads.current.accepts(ticket)) return false;
      setFeed(next); setLoadError(null); return true;
    } catch (cause) {
      if (mounted.current && reads.current.accepts(ticket)) {
        clearPrivate();
        setLoadError(messageFrom(cause, "앨범을 가져오지 못했어요. 잠시 뒤 다시 열어 주세요."));
      }
      return false;
    } finally { if (mounted.current && reads.current.accepts(ticket)) setLoading(false); }
  }, [clearPrivate, name]);

  useEffect(() => {
    mounted.current = true;
    const conceal = () => { reads.current.pause(); clearPrivate(); setLoading(true); };
    const revalidate = () => {
      conceal();
      if (!document.hidden) { reads.current.resume(); void refresh(); }
    };
    const visibility = () => { if (document.hidden) conceal(); else revalidate(); };
    const refocus = () => { if (!mutationActive.current && !document.hidden) { reads.current.resume(); void refresh(); } };
    revalidate();
    const timer = window.setInterval(() => { if (!document.hidden && !mutationActive.current) void refresh(); }, 30_000);
    window.addEventListener("focus", refocus);
    window.addEventListener("pagehide", conceal); window.addEventListener("pageshow", revalidate);
    document.addEventListener("visibilitychange", visibility);
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        channel = new BroadcastChannel(PRIVATE_SESSION_CHANNEL);
        channel.onmessage = event => { if (event.data === PRIVATE_SESSION_CHANGED) revalidate(); };
      }
    } catch { /* Session checks still run on focus and visibility changes. */ }
    return () => {
      mounted.current = false; reads.current.pause(); mutationVersion.current += 1;
      mutationController.current?.abort(); mutationController.current = null;
      window.clearInterval(timer); window.removeEventListener("focus", refocus);
      window.removeEventListener("pagehide", conceal); window.removeEventListener("pageshow", revalidate);
      document.removeEventListener("visibilitychange", visibility); channel?.close();
    };
  }, [clearPrivate, refresh, state.phase, name]);

  async function save(form: FormData, id?: string) {
    if (mutationActive.current || !name || document.hidden) return;
    mutationActive.current = true; setMutating(true); setNotice(null);
    reads.current.invalidate();
    const version = ++mutationVersion.current;
    const controller = new AbortController(); mutationController.current = controller;
    try {
      const response = await fetch(id ? `/api/memories/${encodeURIComponent(id)}` : "/api/memories", { method: id ? "PATCH" : "POST", credentials: "same-origin", cache: "no-store", headers: { "X-Memory-Viewer": encodeURIComponent(name) }, body: form, signal: controller.signal });
      if (response.status === 401 || response.status === 403) { clearPrivate(); setLoadError("본인 확인이 필요해요. 페이지를 새로고침해 주세요."); }
      await responseData(response);
      if (!mounted.current || controller.signal.aborted || version !== mutationVersion.current) return;
      setEditor(null);
      if (form.has("questId")) onQuestSaved();
      const loaded = await refresh();
      if (mounted.current && version === mutationVersion.current) setNotice({ kind: "success", text: loaded ? id ? "다듬은 마음을 앨범에 다시 붙였어요." : "다정한 순간을 한 장 남겼어요." : "기록을 저장했어요. 목록은 다시 불러와 주세요." });
    } finally { if (version === mutationVersion.current) { mutationActive.current = false; mutationController.current = null; if (mounted.current) setMutating(false); } }
  }

  async function remove(entry: MemoryEntry) {
    if (mutationActive.current || !name || document.hidden) return;
    mutationActive.current = true; setMutating(true); setNotice(null);
    reads.current.invalidate();
    const version = ++mutationVersion.current;
    const controller = new AbortController(); mutationController.current = controller;
    try {
      const response = await fetch(`/api/memories/${encodeURIComponent(entry.id)}`, { method: "DELETE", credentials: "same-origin", cache: "no-store", headers: { "X-Memory-Viewer": encodeURIComponent(name) }, signal: controller.signal });
      if (response.status === 401 || response.status === 403) { clearPrivate(); setLoadError("본인 확인이 필요해요. 페이지를 새로고침해 주세요."); }
      await responseData(response);
      if (!mounted.current || controller.signal.aborted || version !== mutationVersion.current) return;
      setDeleting(null);
      if (entry.quest) onQuestSaved();
      const loaded = await refresh();
      if (mounted.current && version === mutationVersion.current) setNotice({ kind: "success", text: loaded ? "앨범에서 기록을 뺐어요." : "기록을 삭제했어요. 목록은 다시 불러와 주세요." });
    } finally { if (version === mutationVersion.current) { mutationActive.current = false; mutationController.current = null; if (mounted.current) setMutating(false); } }
  }

  const revealed = feed?.revealed === true;
  const ownCount = feed?.entries.filter((entry) => entry.giver === name).length ?? 0;
  const entries = feed?.entries.filter((entry) => !revealed || filter === "all" || entry.giver === name) ?? [];
  const limit = feed?.limit ?? 30;
  const today = koreanToday(state.serverNow);
  const canCreate = Boolean(feed?.canWrite) && !mutating;

  return <section className={`memory-album ${revealed ? "is-revealed" : "is-private"}`} aria-labelledby="memory-album-title"><div className="album-heading"><div><span className="eyebrow">THE LITTLE THINGS WE DID</span><h2 id="memory-album-title">{revealed ? "우리의 선물 앨범" : "내가 남긴 기록"}<span aria-hidden="true">✳</span></h2><p>{revealed ? <>이제야 알게 된 마음들, 오래 기억할 순간들.<br/>여섯 사람이 남긴 겨울을 함께 펼쳐 보세요.</> : <>선물도, 작은 마음도. 사진과 글로 한 장씩 남겨요.<br/>12월 16일 오후 4시부터 단톡방 링크로 함께 볼 수 있어요.</>}</p></div><div className="album-heading-action"><span className="album-visibility"><AlbumIcon kind={revealed ? "heart" : "lock"} size={13}/>{revealed ? "여섯 명이 함께 보는 앨범" : "여기서는 내 기록만 보여요"}</span><button type="button" className="album-primary-button" disabled={!canCreate} onClick={() => { setNotice(null); setEditor({ entry: null }); }}><AlbumIcon kind="plus" size={17}/>{ownCount >= limit ? "30장의 마음을 모두 담았어요" : "기록 한 장 남기기"}</button>{feed ? <span className="album-page-count">내가 남긴 기록 <strong>{ownCount}</strong> / {limit}장</span> : null}</div></div>
    {revealed && feed ? <div className="album-filterbar"><div className="album-filters" role="group" aria-label="앨범 기록 보기"><button type="button" aria-pressed={filter === "all"} className={filter === "all" ? "is-active" : ""} onClick={() => setFilter("all")}>함께 모은 기록 <span>{feed.entries.length}</span></button><button type="button" aria-pressed={filter === "mine"} className={filter === "mine" ? "is-active" : ""} onClick={() => setFilter("mine")}>내가 남긴 기록 <span>{ownCount}</span></button></div><span>최근의 마음부터 차곡차곡</span></div> : <div className="album-private-line"><span>MY SECRET SCRAPBOOK</span><span>MY RECORDS · 12.16</span></div>}
    <div className="album-notices" aria-live="polite" aria-atomic="true">{notice ? <p className={`notice ${notice.kind}`}>{notice.text}</p> : null}{loadError ? <p className="notice error">{loadError} <button type="button" className="album-text-button" disabled={mutating} onClick={() => void refresh()}>다시 불러오기</button></p> : null}</div>
    {loading && !feed ? <div className="album-loading" role="status"><span className="album-spinner"/><p>우리의 순간들을 펼치고 있어요.</p></div> : !feed ? <div className="album-unavailable"><AlbumIcon size={28}/><p>앨범을 잠시 펼치지 못했어요.<br/>위의 다시 불러오기를 눌러 주세요.</p></div> : entries.length ? <div className="memory-grid">{entries.map((entry, index) => <MemoryCard key={entry.id} entry={entry} index={index} revealed={revealed} own={entry.giver === name} disabled={mutating} onEdit={() => { setNotice(null); setEditor({ entry }); }} onDelete={() => setDeleting(entry)} onPhoto={() => setPhoto(entry)}/>)}</div> : <div className="album-empty"><EmptyPolaroids/><div><span className="eyebrow">THE FIRST PAGE IS YOURS</span><h3>{revealed && filter === "all" ? "우리의 앨범이 첫 순간을 기다려요." : "아직 붙이지 않은 첫 페이지"}</h3><p>거창한 선물이 아니어도 좋아요.<br/>누군가를 떠올린 오늘의 마음이면 충분해요.</p>{canCreate ? <button type="button" className="album-text-button" onClick={() => setEditor({ entry: null })}>첫 기록 남기기 <AlbumIcon kind="arrow" size={16}/></button> : null}</div></div>}
    {feed && ownCount >= limit ? <p className="album-limit-note">한 사람당 30장까지 보관해요. 이미 남긴 기록은 언제든 다듬을 수 있어요.</p> : null}<div className="album-bottomline"><span>EVERY LITTLE KINDNESS HAS A STORY.</span><span aria-hidden="true">♡</span></div>
    {editor ? <MemoryEditor entry={editor.entry} today={today} revealed={revealed} onClose={() => setEditor(null)} onSave={save}/> : null}
    {deleting ? <DeleteMemoryDialog entry={deleting} onClose={() => setDeleting(null)} onDelete={() => remove(deleting)}/> : null}
    {photo ? <AlbumDialog className="memory-lightbox" labelledBy="memory-photo-title" onClose={() => setPhoto(null)}><div className="lightbox-photo"><img src={photoURL(photo)} alt={`${photo.title}의 선물 사진`}/></div><div className="lightbox-caption"><div><span className="eyebrow">{displayDate(photo.happenedOn)}의 기록</span><h2 id="memory-photo-title">{photo.title}</h2></div><span>{revealed ? `${photo.giver} → ${photo.recipient}` : "나만의 비밀 기록"}</span></div></AlbumDialog> : null}
  </section>;
}
