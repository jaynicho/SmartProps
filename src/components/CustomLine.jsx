import React,{useState} from "react";

export default function CustomLine({line,market,games,simulate,odds}){
 const [custom,setCustom]=useState(null);
 const value=custom===null?String(line):custom;
 const n=value.trim()===""?NaN:Number(value);
 const valid=Number.isFinite(n)&&n>=0;
 const changed=custom!==null&&valid&&n!==Number(line);
 const sim=changed?simulate(games,market,n,odds):null;
 const step=d=>setCustom(String(Math.max(0,(valid?n:Number(line))+d)));
 const pct=x=>(100*x).toFixed(1)+"%";
 const logs=(games||[]).filter(g=>g[market]!==null&&g[market]!==undefined&&g[market]!==""&&Number.isFinite(Number(g[market]))).slice().sort((a,b)=>(Date.parse(b.gameDate||b.date)||0)-(Date.parse(a.gameDate||a.date)||0));
 const rate=count=>{const v=logs.slice(0,count).map(g=>Number(g[market]));const h=v.filter(x=>x>n).length,m=v.filter(x=>x<n).length;return h+m?Math.round(100*h/(h+m))+"% ("+h+"/"+(h+m)+")":"—";};
 return <div style={{marginTop:12,borderTop:"1px solid var(--border,#94a3b8)",paddingTop:10}}>
  <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
   <strong>Custom line</strong>
   <button type="button" className="btn ghost" aria-label="Decrease custom line" onClick={()=>step(-.5)}>−</button>
   <input aria-label="Custom line" type="number" min="0" step=".5" value={value} onChange={e=>setCustom(e.target.value)} style={{width:76,padding:6,border:"1px solid #94a3b8",borderRadius:8,background:"transparent",color:"inherit"}}/>
   <button type="button" className="btn ghost" aria-label="Increase custom line" onClick={()=>step(.5)}>+</button>
   <button type="button" className="btn ghost" onClick={()=>setCustom(null)}>Reset to FD</button>
  </div>
  {custom!==null&&!valid&&<p className="subtle">Enter a valid non-negative line.</p>}
  {changed&&<div style={{marginTop:10}}>
   <b>Custom OVER {n} {market}</b>
   {sim?<><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(105px,1fr))",gap:8,marginTop:8}}>
    {[["SIM OVER",pct(sim.p)],["SIM UNDER",pct(1-sim.p)],["FAIR OVER ODDS",sim.fair],["PUSHES",String(sim.pushes)]].map(([k,v])=><div key={k}><small className="subtle">{k}</small><div><b>{v}</b></div></div>)}
    {[5,10,20,9999].map((k,i)=><div key={k}><small className="subtle">{i===3?"SEASON":"L"+k} HIT</small><div><b>{rate(k)}</b></div></div>)}
   </div><p className="subtle">Conditional on no push. No sportsbook price or edge for custom line.</p></>:<p className="subtle">Not enough usable outcomes to calculate this line.</p>}
  </div>}
 </div>;
}
