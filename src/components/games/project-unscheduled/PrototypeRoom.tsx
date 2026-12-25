import { useEffect, useRef, useState, type PointerEvent as ReactPointer } from "react";
import { ASSET_ROOT } from "@/games/project-unscheduled/config";
import { CHARACTERS } from "@/games/project-unscheduled/characters";
import { THEMES } from "@/games/project-unscheduled/themes";
import { loadTilesetPack } from "@/games/project-unscheduled/editor/drafts";
import type { PrototypeInput, PrototypeAssets } from "@/games/project-unscheduled/editor/prototypeScene";
import { loadPrivateGameFiles } from "../private-game-files";

const numbered = CHARACTERS.filter(c=>c.temporary && /^character_\d{2}$/.test(c.id));
const btn = "min-h-11 rounded-lg border border-slate-600 bg-slate-900 px-3 py-1.5 text-sm text-slate-100 disabled:opacity-40";
const initialInput = ():PrototypeInput => ({moveX:0,moveY:0,aimX:0,aimY:0,firing:false,debug:false});
const relative = (path:string)=>path.slice(ASSET_ROOT.length+1);

function Stick({label,onVector,onRelease}:{label:string;onVector(x:number,y:number):void;onRelease():void}){
  const held=useRef<number|null>(null);
  const knob=useRef<HTMLSpanElement>(null);
  const handle=(e:ReactPointer<HTMLDivElement>)=>{
    const rect=e.currentTarget.getBoundingClientRect(),r=rect.width*0.34;
    const dx=e.clientX-(rect.left+rect.width/2),dy=e.clientY-(rect.top+rect.height/2);
    const scale=Math.max(r,Math.hypot(dx,dy),1),x=dx/scale,y=dy/scale;
    if(knob.current) knob.current.style.transform="translate("+x*r+"px,"+y*r+"px)";
    onVector(Math.hypot(x,y)<0.12?0:x,Math.hypot(x,y)<0.12?0:y);
  };
  const finish=(e:ReactPointer<HTMLDivElement>)=>{
    if(held.current!==e.pointerId) return;
    held.current=null;
    if(knob.current) knob.current.style.transform="";
    onRelease();
  };
  return <div aria-label={label} className="relative grid size-[112px] select-none place-items-center rounded-full border-2 border-white/30 bg-slate-800/60 sm:size-[132px]"
    style={{touchAction:"none"}} onPointerDown={e=>{
      if(held.current!==null)return;
      held.current=e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); handle(e);
    }} onPointerMove={e=>{if(held.current===e.pointerId)handle(e);}} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
    <span ref={knob} className="pointer-events-none grid size-12 place-items-center rounded-full border border-white/40 bg-slate-200/30 text-[10px] font-semibold text-white">{label}</span>
  </div>;
}

export function PrototypeRoom({accountId,exit}:{accountId:string;exit():void}){
  const host=useRef<HTMLDivElement>(null);
  const input=useRef<PrototypeInput>(initialInput());
  const [reset,setReset]=useState(0);
  const [characterId,setCharacterId]=useState(numbered[0]?.id ?? "");
  const [status,setStatus]=useState("Loading private artwork…");
  const [ready,setReady]=useState(false);
  const [debug,setDebug]=useState(false);
  const [broken,setBroken]=useState(0);
  useEffect(()=>{
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    return ()=>{document.body.style.overflow=previous;};
  },[]);
  useEffect(()=>{
    const release=()=>{Object.assign(input.current,{moveX:0,moveY:0,aimX:0,aimY:0,firing:false});};
    window.addEventListener("blur",release);
    document.addEventListener("visibilitychange",release);
    return ()=>{window.removeEventListener("blur",release);document.removeEventListener("visibilitychange",release);};
  },[]);
  useEffect(()=>{
    let cancelled=false,destroy:(()=>void)|undefined;
    setStatus("Loading private artwork…");setReady(false);setBroken(0);
    const controls=input.current;
    Object.assign(controls,{moveX:0,moveY:0,aimX:0,aimY:0,firing:false});
    const def=numbered.find(c=>c.id===characterId);
    if(!def){setStatus("Choose an available numbered character.");return;}
    const character=relative(def.sheet.url);
    const propsImage=relative(THEMES.city.image),propsJson=relative(THEMES.city.json);
    const animatedImage="tiles_v2_animated/tiles_v2_animated_atlas.png",animatedJson="tiles_v2_animated/tiles_v2_animated_atlas.json";
    Promise.all([import("@/games/project-unscheduled/createGame"),loadTilesetPack(accountId),
      loadPrivateGameFiles("project-unscheduled/",[character,propsImage,propsJson,animatedImage,animatedJson])])
      .then(([{createPrototypeGame},pack,urls])=>{
        if(cancelled||!host.current)return;
        if(!pack)throw new Error("Import the Industrial tileset in Map Studio first.");
        const c=urls.get(character),p=urls.get(propsImage),j=urls.get(propsJson);
        if(!c||!p||!j)throw new Error("The character or required prop atlas is unavailable to this session.");
        const ai=urls.get(animatedImage),aj=urls.get(animatedJson);
        const assets:PrototypeAssets={character:c,propsImage:p,propsJson:j,...(ai&&aj?{animated:{image:ai,json:aj}}:{})};
        const game=createPrototypeGame(host.current,{pack,assets,input:controls,character:def,ready:()=>{
          if(!cancelled){setReady(true);setStatus(ai&&aj?"":"Animated debris atlas unavailable; using fallback.");}
        },failed:(message)=>{if(!cancelled){setReady(false);setStatus(message);}},broken:(count)=>{if(!cancelled)setBroken(count);}});
        destroy=()=>game.destroy(true);
      }).catch(e=>{if(!cancelled)setStatus(e instanceof Error?e.message:"Unable to open prototype.");});
    return ()=>{cancelled=true;destroy?.();};
  },[accountId,reset,characterId]);
  return <main className="fixed inset-0 z-50 flex flex-col bg-black text-slate-100" style={{height:"100dvh",paddingTop:"env(safe-area-inset-top)",paddingBottom:"env(safe-area-inset-bottom)",overscrollBehavior:"none"}}>
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-slate-800 bg-slate-950 p-2">
      <button className={btn} onClick={exit}>← Map Studio</button>
      <h1 className="mr-auto text-sm font-bold">2.5D Interaction Lab</h1>
      <select aria-label="Playable character" className={btn} value={characterId} onChange={e=>setCharacterId(e.target.value)}>{numbered.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
      <span className="text-xs text-slate-300">Breakables {broken}/4</span>
      <button className={btn} aria-pressed={debug} disabled={!ready} onClick={()=>{input.current.debug=!debug;setDebug(!debug);}}>Footprints</button>
      <button className={btn} onClick={()=>setReset(n=>n+1)}>Reset</button>
    </header>
    <section className="relative min-h-0 flex-1 overflow-hidden" style={{touchAction:"none"}}>
      <div ref={host} className="absolute inset-0" aria-label="Playable prototype room"/>
      {!ready&&<div role="status" className="pointer-events-none absolute inset-0 grid place-items-center p-8 text-center text-sm text-slate-200">{status}</div>}
      {ready&&<div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-3">
        <div className="pointer-events-auto"><Stick label="Move" onVector={(x,y)=>{input.current.moveX=x;input.current.moveY=y;}} onRelease={()=>{input.current.moveX=0;input.current.moveY=0;}}/></div>
        <div className="pointer-events-auto"><Stick label="Fire" onVector={(x,y)=>{input.current.aimX=x||(!y?1:0);input.current.aimY=y;input.current.firing=true;}} onRelease={()=>{input.current.aimX=0;input.current.aimY=0;input.current.firing=false;}}/></div>
      </div>}
    </section>
    <footer className="shrink-0 border-t border-slate-800 bg-slate-950 px-3 py-2 text-xs text-slate-400">
      Landscape recommended. Touch sticks, or WASD and arrow keys. Temporary props · no run or rewards saved. {ready&&status}
    </footer>
  </main>;
}
