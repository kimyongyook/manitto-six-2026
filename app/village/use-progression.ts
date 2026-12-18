"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ParticipantName } from "@/lib/shared";
import type { ProgressionActionInput, ProgressionRequest, ProgressionResponse, ProgressionState } from "@/lib/progression-catalog";
import type { AdventureState } from "@/lib/adventure";
import { InventoryReadBarrier, isCurrentInventoryRequest, mergeProgressionWeaponAppearances, withViewerWeapon } from "@/lib/weapon-sync";

class ProgressionError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
async function data(response: Response): Promise<ProgressionResponse> {
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new ProgressionError(typeof result.error === "string" ? result.error : "소지품을 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.", response.status);
  return result;
}

/** Personal inventories never travel over the shared socket; only refresh signals do. */
export function useProgression({ name, enabled, onSessionLost }: { name: ParticipantName; enabled: boolean; onSessionLost: () => void }) {
  const [state, setState] = useState<ProgressionState | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const settings = useRef({name,enabled,onSessionLost}); settings.current = {name,enabled,onSessionLost};
  const generation = useRef(0), mutation = useRef(false);
  const reads = useRef(new InventoryReadBarrier());
  const current = useRef<ProgressionState | null>(null);
  const ownWeapon = useRef<AdventureState["weapon"]>(null);
  const owner = useRef(name);
  const pending = useRef(new Map<string,ProgressionRequest>());
  const controllers = useRef(new Set<AbortController>());
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);
  const clearOutcome = useCallback(() => setOutcome(null), []);
  const accept = useCallback((next: ProgressionState) => {
    if (settings.current.name !== name) return;
    if (next.viewer !== name) { current.current = null; setState(null); settings.current.onSessionLost(); return; }
    const merged = mergeProgressionWeaponAppearances(current.current, next, name);
    if (merged) { current.current = withViewerWeapon(merged, name, ownWeapon.current); setState(current.current); }
  },[name]);
  const receiveWeapon = useCallback((weapon: AdventureState["weapon"]) => {
    if (settings.current.name !== name || !weapon) return;
    const previous = ownWeapon.current;
    if (previous && (weapon.revision < previous.revision || (weapon.revision === previous.revision && weapon.id === previous.id))) return;
    ownWeapon.current = weapon;
    if (current.current?.viewer === name) {
      current.current = withViewerWeapon(current.current, name, weapon); setState(current.current);
    }
    // Refresh directly too: local equipment must not depend on a socket echo.
    refreshRef.current();
  }, [name]);
  useEffect(() => {
    reads.current.invalidate();
    if (owner.current !== name) {
      owner.current = name; current.current = null; ownWeapon.current = null; pending.current.clear();
      setState(null); setOutcome(null); setError(null);
    }
    const version = ++generation.current;
    let disposed=false, inFlight=false, dirty=false, lastFetch=0;
    let timer:ReturnType<typeof setTimeout>|undefined;
    const allowed = () => !disposed && enabled && !document.hidden;
    const schedule=(delay:number)=>{if(timer)clearTimeout(timer);if(allowed())timer=setTimeout(load,delay);};
    async function load() {
      if(!allowed())return;
      if(inFlight||mutation.current){dirty=true;schedule(750);return;}
      inFlight=true;dirty=false;lastFetch=Date.now();const readTicket=reads.current.capture();
      const controller=new AbortController();controllers.current.add(controller);
      const timeout=setTimeout(()=>controller.abort(),12000);
      try {
        const result=await data(await fetch('/api/village/progression',{credentials:'same-origin',cache:'no-store',headers:{'X-Village-Viewer':encodeURIComponent(name)},signal:controller.signal}));
        if(allowed()&&isCurrentInventoryRequest(name,version,settings.current.name,generation.current)&&reads.current.accepts(readTicket)){accept(result.state);setError(null);}
      } catch(failure) {
        if(disposed||controller.signal.aborted||!isCurrentInventoryRequest(name,version,settings.current.name,generation.current)||!reads.current.accepts(readTicket))return;
        if(failure instanceof ProgressionError&&[401,403].includes(failure.status)){setState(null);settings.current.onSessionLost();return;}
        setError('소지품을 다시 연결하고 있어요.');
      } finally {clearTimeout(timeout);controllers.current.delete(controller);inFlight=false;schedule(dirty?750:15000);}
    }
    // An invalidation can arrive while an older GET is still in flight.
    // Keep that response from replacing inventory or appearances after a change.
    refreshRef.current=()=>{reads.current.invalidate();dirty=true;schedule(Math.max(0,750-(Date.now()-lastFetch)));};
    const visibility=()=>{if(document.hidden){if(timer)clearTimeout(timer);}else refreshRef.current();};
    document.addEventListener('visibilitychange',visibility);if(enabled)void load();
    return ()=>{disposed=true;generation.current++;if(timer)clearTimeout(timer);for(const c of controllers.current)c.abort();controllers.current.clear();document.removeEventListener('visibilitychange',visibility);refreshRef.current=()=>{};};
  },[name,enabled,accept]);
  const act=useCallback(async(input:ProgressionActionInput)=>{
    if(settings.current.name!==name||!settings.current.enabled||document.hidden||mutation.current)return;
    const key=JSON.stringify(input);
    const request=pending.current.get(key)??{...input,requestId:crypto.randomUUID()};
    pending.current.set(key,request);mutation.current=true;reads.current.invalidate();setBusy(true);setOutcome(null);
    const version=generation.current,controller=new AbortController();controllers.current.add(controller);
    const timeout=setTimeout(()=>controller.abort(),15000);
    try {
      const result=await data(await fetch('/api/village/progression',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-Village-Viewer':encodeURIComponent(name)},body:JSON.stringify(request),signal:controller.signal}));
      if(!isCurrentInventoryRequest(name,version,settings.current.name,generation.current))return;pending.current.delete(key);
      accept(result.state);setError(null);setOutcome(result.outcome?.text??'캐릭터에 반영했어요.');
    } catch(failure) {
      if(!isCurrentInventoryRequest(name,version,settings.current.name,generation.current))return;
      if(failure instanceof ProgressionError&&failure.status<500)pending.current.delete(key);
      if(failure instanceof ProgressionError&&[401,403].includes(failure.status)){setState(null);settings.current.onSessionLost();return;}
      setOutcome(failure instanceof ProgressionError?failure.message:'연결을 확인해 주세요. 같은 행동을 다시 누르면 중복 없이 결과를 확인해요.');
    } finally {clearTimeout(timeout);controllers.current.delete(controller);mutation.current=false;setBusy(false);if(isCurrentInventoryRequest(name,version,settings.current.name,generation.current))refreshRef.current();}
  },[name,accept]);
  return {state:state?.viewer===name?state:null,busy,outcome,error,refresh,clearOutcome,act,receiveWeapon};
}
