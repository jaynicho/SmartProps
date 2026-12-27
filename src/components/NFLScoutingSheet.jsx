import React,{useEffect,useState} from "react";

const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const lanes=["left","middle","right"];
const bands=["deep","intermediate","short","behind"];
const labels={deep:"20+ yd",intermediate:"10–19 yd",short:"0–9 yd",behind:"Behind LOS"};
const pct=n=>Math.round(n*100);
const fmt=n=>Number.isFinite(n)?n.toFixed(1):"—";
let pending;
function load(){
  if(!pending) pending=fetch(import.meta.env.BASE_URL+"data/nfl-field-zones.json").then(r=>{if(!r.ok)throw Error("zones unavailable");return r.json()}).catch(e=>{pending=null;throw e});
  return pending;
}
function matchPlayer(data,name,team){
  const entries=Object.values(data?.players||{}), full=norm(name);
  const exact=entries.filter(p=>norm(p.name)===full);
  if(exact.length===1)return exact[0];
  const parts=String(name||"").trim().split(/\s+/), short=norm(parts[0]).slice(0,1)+norm(parts.slice(1).join(" "));
  const candidates=entries.filter(p=>norm(p.name)===short&&Object.values(p.games||{}).some(g=>g.team===team));
  return candidates.length===1?candidates[0]:null;
}
export default function NFLScoutingSheet({name,team,opponent,position,compact=false}){
  const [data,setData]=useState(null),[failed,setFailed]=useState(false),[window,setWindow]=useState("Season");
  useEffect(()=>{let live=true;load().then(d=>{if(live)setData(d)}).catch(()=>{if(live)setFailed(true)});return()=>{live=false}},[]);
  const [kind,setKind]=useState(position==="RB"||position==="FB"?"rushing":"receiving");
  const rushing=kind==="rushing";
  const player=matchPlayer(data,name,team);
  const games=Object.values(player?.games||{}).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const selected=window==="L20"?games.slice(0,20):games;
  const counts={};
  for(const g of selected)for(const [z,n] of Object.entries(g[kind]||{}))counts[z]=(counts[z]||0)+n;
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  const defenseData=rushing?data?.rushDefense:data?.defense;
  const defense=defenseData?.teams?.[opponent], league=defenseData?.league;
  const rows=(rushing?["end","tackle","guard"]:bands).flatMap(b=>lanes.map(l=>{
    const key=rushing?l+"_"+b:b+"_"+l,n=counts[key]||0,d=defense?.[key],lg=league?.[key];
    const qualified=d?.targets>=30&&lg?.targets>=100&&lg.yards>0;
    const rate=qualified?d.yards/d.targets:null,base=qualified?lg.yards/lg.targets:null;
    return {key,b,l,n,share:total?n/total:0,rate,base,relative:qualified?rate/base-1:null};
  }));
  const weighted=rows.filter(r=>r.n>0&&r.relative!==null);
  const covered=weighted.reduce((s,r)=>s+r.n,0);
  const actual=weighted.reduce((s,r)=>s+r.n*r.rate,0), expected=weighted.reduce((s,r)=>s+r.n*r.base,0);
  const edge=expected>0&&total>0&&covered/total>=0.8?actual/expected-1:null;
  const top=[...rows].sort((a,b)=>b.n-a.n).filter(r=>r.n>0).slice(0,2);
  const color=r=>r.relative===null?"#e2e8f0":r.relative>=0.15?"#86efac":r.relative>=0.05?"#bbf7d0":r.relative<=-0.15?"#fca5a5":r.relative<=-0.05?"#fecaca":"#fef3c7";
  const label=r=>(rushing?r.b:labels[r.b])+" "+r.l;
  return <section style={{background:"#f1f5f9",color:"#0f172a",border:"1px solid #cbd5e1",borderRadius:12,padding:12,margin:"10px 0",minWidth:0}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap"}}>
      <strong style={{color:"#075985",fontSize:17}}>{rushing?"Rushing scouting sheet":"Receiving scouting sheet"}</strong>
      <div style={{display:"flex",gap:4}}>{["RB","FB"].includes(position)&&<button type="button" onClick={()=>setKind(rushing?"receiving":"rushing")}>{rushing?"Receiving":"Rushing"}</button>}{["Season","L20"].map(w=><button type="button" key={w} onClick={()=>setWindow(w)} aria-pressed={window===w} style={{border:0,borderRadius:6,padding:"5px 9px",background:window===w?"#0369a1":"#e2e8f0",color:window===w?"white":"#334155",fontWeight:700}}>{w}</button>)}</div>
    </div>
    <div style={{fontSize:12,color:"#475569",margin:"4px 0 8px"}}>{name} · {team} vs {opponent}</div>
    {!data?<small>{failed?"Zone data unavailable.":"Loading scouting data…"}</small>:!total?<small>No recorded locations available.</small>:<>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:4}}>
        {lanes.map(l=><div key={l} style={{textAlign:"center",fontSize:10,fontWeight:800}}>{l.toUpperCase()}</div>)}
        {rows.map(r=><div key={r.key} title={label(r)+" · "+r.n+" targets · "+(r.rate===null?"defense sample unavailable":fmt(r.rate)+" yards per target allowed")} style={{background:color(r),border:top.includes(r)?"2px solid #334155":"2px solid transparent",borderRadius:5,textAlign:"center",padding:"5px 1px",color:"#0f172a"}}>
          <div style={{fontSize:10}}>{rushing?r.b:labels[r.b]}</div><strong>{pct(r.share)}%</strong>
        </div>)}
      </div>
      <div style={{fontSize:11,color:"#475569",marginTop:6}}>{total} located {rushing?"carries":"targets"} · {selected.length} games · outlined = favorite zones</div>
      <div style={{marginTop:8,fontWeight:800,color:edge===null?"#475569":edge>=0?"#166534":"#991b1b"}}>
        {edge===null?"Insufficient defensive zone sample":Math.round(Math.abs(edge)*100)+"% "+(edge>=0?"softer":"tougher")+" in target zones"}
      </div>
      <div style={{fontSize:12,color:"#334155",marginTop:4}}>{top.map(r=><div key={r.key}>• {pct(r.share)}% of {rushing?"carries":"targets"} {label(r)}{r.rate!==null?" · "+opponent+" allows "+fmt(r.rate)+" yards/"+(rushing?"carry":"target"):""}</div>)}</div>
      {!compact&&<div style={{fontSize:11,color:"#64748b",marginTop:6}}>Color: defense yards per target vs league average. Edge weights zones by player target share; minimum 30 defensive targets per zone and 80% player-zone coverage. All positions combined.</div>}
    </>}
  </section>;
}
