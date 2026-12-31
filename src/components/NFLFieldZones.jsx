import {useEffect,useMemo,useState} from "react";

const normalize = s => String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const bands=[["deep","Deep · 20+ yd"],["intermediate","Intermediate · 10–19 yd"],["short","Short · 0–9 yd"],["behind","Behind LOS"]];
const lanes=["left","middle","right"];
export default function NFLFieldZones({player,teamAbbreviation}) {
  const [data,setData]=useState(null),[failed,setFailed]=useState(false);
  const [window,setWindow]=useState("Season");
  const [kind,setKind]=useState(player?.position==="QB"?"passing":(["RB","FB"].includes(player?.position)?"rushing":"receiving"));
  useEffect(()=>{let live=true;fetch(import.meta.env.BASE_URL+"data/nfl-field-zones.json").then(r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(live)setData(d)}).catch(()=>{if(live)setFailed(true)});return()=>{live=false}},[]);
  const match=useMemo(()=>{
    const entries=Object.entries(data?.players||{});
    const full=normalize(player?.player);
    const team=String(teamAbbreviation||player?.teamAbbreviation||"").toUpperCase();
    const teamMatches=entries.filter(([,p])=>team && Object.values(p.games||{}).some(g=>g.team===team));
    const exact=entries.filter(([,p])=>normalize(p.name)===full);
    if(exact.length===1)return exact[0][1];
    const parts=String(player?.player||"").trim().split(/\s+/);
    const surname=normalize(parts.slice(1).join(" "));
    const initial=normalize(parts[0]).slice(0,1);
    const abbreviated=initial+surname;
    const candidates=teamMatches.filter(([,p])=>normalize(p.name)===abbreviated);
    if(candidates.length===1)return candidates[0][1];
    return null;
  },[data,player,teamAbbreviation]);
  const games=Object.values(match?.games||{}).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const selected=window==="L20"?games.slice(0,20):games;
  const counts={}; for(const game of selected)for(const [key,n] of Object.entries(game[kind]||{}))counts[key]=(counts[key]||0)+n;
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  const max=Math.max(0,...Object.values(counts));
  const color=n=>!n||!max?"#e2e8f0":n/max>=0.67?"#16a34a":n/max>=0.34?"#eab308":"#dc2626";
  const kinds=player?.position==="QB"?["passing","rushing"]:["RB","FB"].includes(player?.position)?["rushing","receiving"]:["receiving"];
  const active=kinds.includes(kind)?kind:kinds[0];
  const actualCounts={};for(const game of selected)for(const [key,n] of Object.entries(game[active]||{}))actualCounts[key]=(actualCounts[key]||0)+n;
  const sum=Object.values(actualCounts).reduce((a,b)=>a+b,0), peak=Math.max(0,...Object.values(actualCounts));
  const shade=n=>!n||!peak?"#e2e8f0":n/peak>=0.67?"#86efac":n/peak>=0.34?"#fde047":"#fca5a5";
  const rows=active==="rushing"?[["end","End"],["tackle","Tackle"],["guard","Guard"],["unknown","Other"]]:bands;
  const btn=(v,label,current,set)=><button key={v} type="button" onClick={()=>set(v)} aria-pressed={current===v} style={{border:0,borderRadius:7,padding:"7px 10px",fontSize:12,fontWeight:800,background:current===v?"#0369a1":"#e2e8f0",color:current===v?"white":"#334155"}}>{label}</button>;
  return <section className="ti-field-zones" style={{marginTop:14,padding:14,border:"1px solid #cbd5e1",borderRadius:12,background:"#f8fafc",color:"#0f172a"}}>
    <div style={{fontWeight:900,fontSize:18,color:"#075985"}}>{["RB","FB"].includes(player?.position)?"RUSHING SCOUTING & FIELD ZONES":"RECEIVING SCOUTING & FIELD ZONES"}</div>
    <div style={{fontSize:12,color:"#475569",margin:"3px 0 9px"}}>{player?.player} · {data?.meta?.season||""}</div>
    <div style={{display:"flex",gap:5,flexWrap:"wrap",marginBottom:8}}>{kinds.map(k=>btn(k,k[0].toUpperCase()+k.slice(1),active,setKind))}{["Season","L20"].map(w=>btn(w,w,window,setWindow))}</div>
    {!data?<div style={{fontSize:13}}>{failed?"Field-zone data is not available yet.":"Loading field zones…"}</div>:!sum?<div style={{fontSize:13}}>No verified {active} locations available for this player.</div>:<>
      <div style={{fontSize:12,marginBottom:8}}>{sum} recorded {active==="rushing"?"carries":"attempts"} · {selected.length} games</div>
      <div style={{background:"#e5e7eb",padding:8,borderRadius:10,border:"2px solid #cbd5e1"}}>
        <div style={{textAlign:"center",color:"#334155",fontSize:10,fontWeight:800,marginBottom:5}}>↑ OFFENSE DIRECTION</div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:4}}>
          {lanes.map(l=><div key={l} style={{textAlign:"center",color:"#334155",fontSize:11,fontWeight:800}}>{l.toUpperCase()}</div>)}
          {rows.map(([band,label])=>lanes.map(l=>{const n=(active==="rushing"?actualCounts[l+"_"+band]:actualCounts[band+"_"+l])||0;return <div key={band+l} style={{background:shade(n),borderRadius:5,minHeight:54,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",color:"#111827",textShadow:"none",fontWeight:800}}><span style={{fontSize:10}}>{label}</span><span style={{fontSize:16}}>{n}</span><span style={{fontSize:10}}>{Math.round(n/sum*100)}%</span></div>;}))}
        </div>
      </div>
      <div style={{display:"flex",gap:12,flexWrap:"wrap",fontSize:11,marginTop:8}}>{[["#dc2626","Low"],["#eab308","Medium"],["#16a34a","High"]].map(([c,t])=><span key={t}><span style={{display:"inline-block",width:10,height:10,borderRadius:2,background:c,marginRight:4}}/>{t} frequency</span>)}</div>
      <div style={{fontSize:11,color:"#64748b",marginTop:6}}>Relative to the busiest zone. Direction is from the offense's perspective; not exact field coordinates.</div>
    </>}
  </section>;
}
