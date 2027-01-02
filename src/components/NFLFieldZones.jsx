import {useEffect,useMemo,useState} from "react";

const normalize = s => String(s||"").toLowerCase().replace(/[^a-z0-9]/g,"");
const bands=[["deep","DEEP","20+ YD"],["intermediate","INTERMEDIATE","10–19 YD"],["short","SHORT","0–9 YD"],["behind","BEHIND LOS","BEHIND LINE"]];
const lanes=["left","middle","right"];
const laneLabel={left:"LEFT",middle:"MIDDLE",right:"RIGHT"};
const fmtPct=(n,total)=>total?Math.round(n/total*100):0;
const panel={background:"linear-gradient(145deg,#182431 0%,#111923 100%)",border:"1px solid rgba(148,163,184,.2)",borderRadius:16,boxShadow:"0 14px 34px rgba(0,0,0,.24)"};
const muted="#A8B6C9",white="#F8FAFC",orange="#F97316";
export default function NFLFieldZones({player,teamAbbreviation,opponentTeam}) {
  const [data,setData]=useState(null),[failed,setFailed]=useState(false);
  const [windowName,setWindowName]=useState("Season");
  const [tab,setTab]=useState("field");
  const [kind,setKind]=useState(player?.position==="QB"?"passing":(["RB","FB"].includes(player?.position)?"rushing":"receiving"));
  useEffect(()=>{let live=true;fetch(import.meta.env.BASE_URL+"data/nfl-field-zones.json").then(r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(live)setData(d)}).catch(()=>{if(live)setFailed(true)});return()=>{live=false}},[]);
  const match=useMemo(()=>{
    const entries=Object.entries(data?.players||{});
    const full=normalize(player?.player);
    const team=String(teamAbbreviation||player?.teamAbbreviation||"").toUpperCase();
    const exact=entries.filter(([,p])=>normalize(p.name)===full);
    if(exact.length===1)return exact[0][1];
    const parts=String(player?.player||"").trim().split(/\s+/);
    const surname=normalize(parts.slice(1).join(" "));
    const initial=normalize(parts[0]).slice(0,1);
    const candidates=entries.filter(([,p])=>normalize(p.name)===initial+surname&&Object.values(p.games||{}).some(g=>g.team===team));
    return candidates.length===1?candidates[0][1]:null;
  },[data,player,teamAbbreviation]);
  const games=Object.values(match?.games||{}).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const selected=windowName==="L20"?games.slice(0,20):games;
  const kinds=player?.position==="QB"?["passing","rushing"]:["RB","FB"].includes(player?.position)?["rushing","receiving"]:["receiving"];
  const active=kinds.includes(kind)?kind:kinds[0];
  const counts={};for(const game of selected)for(const [key,n] of Object.entries(game[active]||{}))counts[key]=(counts[key]||0)+Number(n||0);
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  const max=Math.max(0,...Object.values(counts));
  const laneTotals=lanes.map(l=>({lane:l,total:bands.reduce((sum,[band])=>sum+Number(counts[band+"_"+l]||0),0)}));
  const team=String(teamAbbreviation||player?.teamAbbreviation||"").toUpperCase();
  const isReceiver=active==="receiving";
  const perGame=games.length?total/games.length:0;
  const playerName=player?.player||match?.name||"Player";
  const statName=active==="receiving"?"TARGETS":active==="passing"?"PASS ATTEMPTS":"CARRIES";
  const opponent=opponentTeam?.name||opponentTeam?.displayName||opponentTeam?.abbreviation||"UPCOMING OPPONENT";
  const opponentAbbr=String(opponentTeam?.abbreviation||"").toUpperCase();
  const colorFor=n=>!n||!max?"#273342":n/max>=.67?"#245B48":n/max>=.34?"#6A5B25":"#633B3B";
  const kindsLabel={passing:"PASSING",rushing:"RUSHING",receiving:"RECEIVING"};
  const btn=(v,label,current,set)=> <button key={v} type="button" onClick={()=>set(v)} aria-pressed={current===v} style={{border:"1px solid "+(current===v?"#F97316":"#354253"),borderRadius:8,padding:"7px 10px",fontSize:11,fontWeight:850,background:current===v?"rgba(249,115,22,.18)":"#1D2734",color:current===v?"#FDBA74":"#CBD5E1"}}>{label}</button>;
  return <section className="ti-field-zones" style={{...panel,marginTop:14,padding:14,width:"100%",minWidth:0,boxSizing:"border-box",color:white,fontFamily:"Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",fontVariantNumeric:"tabular-nums"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10}}>
      <div style={{minWidth:0}}>
        <div style={{fontSize:10,fontWeight:900,letterSpacing:".14em",color:"#FDBA74"}}>PLAYER TENDENCY / MATCHUP</div>
        <div style={{fontSize:17,lineHeight:1.2,fontWeight:950,letterSpacing:".015em",marginTop:4,color:white}}>{playerName.toUpperCase()} · TARGET HOT SPOTS</div>
        <div style={{fontSize:11,color:muted,marginTop:4}}>Where the offense throws · {data?.meta?.season||"2026"} season</div>
      </div>
      <div style={{flexShrink:0,textAlign:"right"}}>
        <div style={{fontSize:10,color:muted,fontWeight:800}}>TEAM</div>
        <div style={{fontSize:13,fontWeight:950,color:"#FDBA74"}}>{team||"—"}</div>
        <div style={{fontSize:10,color:muted}}>{player?.position||"—"}</div>
      </div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:7,marginTop:13}}>
      {[["TOTAL "+(isReceiver?"TARGETS":active==="passing"?"ATTEMPTS":"CARRIES"),total],["GAMES",games.length],["PER GAME",perGame.toFixed(1)]].map(([label,value])=><div key={label} style={{background:"linear-gradient(145deg,#202D3A,#17222E)",border:"1px solid rgba(148,163,184,.18)",borderRadius:10,padding:"11px 9px",minWidth:0}}>
        <div style={{fontSize:9,fontWeight:850,letterSpacing:".08em",color:muted}}>{label}</div>
        <div style={{fontSize:21,fontWeight:950,color:white,marginTop:3}}>{value}</div>
      </div>)}
    </div>
    <div style={{marginTop:9,padding:"9px 10px",borderRadius:8,background:"#1B2633",borderLeft:"3px solid "+orange,fontSize:11,lineHeight:1.45,color:"#D7E0EA"}}>
      {isReceiver?"Every pass thrown toward this player, caught or incomplete. Counts are recorded targets, not receptions.":"Recorded "+active+" locations from the offense's perspective."}
    </div>
    <div role="tablist" aria-label="Field zone analysis" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:4,background:"#0F1721",borderRadius:10,padding:4,marginTop:13}}>
      <button type="button" role="tab" aria-selected={tab==="field"} onClick={()=>setTab("field")} style={{border:0,borderRadius:7,padding:"10px 6px",background:tab==="field"?"#F97316":"transparent",color:tab==="field"?"#111827":"#A8B6C9",fontSize:11,fontWeight:950}}>FIELD ZONES</button>
      <button type="button" role="tab" aria-selected={tab==="defense"} onClick={()=>setTab("defense")} style={{border:0,borderRadius:7,padding:"10px 6px",background:tab==="defense"?"#F97316":"transparent",color:tab==="defense"?"#111827":"#A8B6C9",fontSize:11,fontWeight:950}}>OPPONENT DEFENSE</button>
    </div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",marginTop:11}}>
      <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>{kinds.map(k=>btn(k,kindsLabel[k],active,setKind))}</div>
      <div style={{display:"flex",gap:5}}>{["Season","L20"].map(w=>btn(w,w,windowName,setWindowName))}</div>
    </div>
    {tab==="defense"&&<div style={{...panel,background:"#1B2633",padding:11,marginTop:11}}>
      <div style={{fontSize:10,fontWeight:900,letterSpacing:".12em",color:"#FDBA74"}}>UPCOMING MATCHUP</div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginTop:5}}>
        <div style={{fontSize:15,fontWeight:950,color:white}}> {team||"—"} <span style={{color:muted,fontWeight:600}}>vs</span> {opponentAbbr||"—"}</div>
        <div style={{fontSize:10,fontWeight:850,color:"#FCD34D",background:"rgba(234,179,8,.12)",padding:"5px 7px",borderRadius:6}}>ZONE DvP PENDING</div>
      </div>
      <div style={{fontSize:11,color:muted,lineHeight:1.45,marginTop:6}}>The player’s target map remains visible below. Verified opponent WR zone ranks are not present in the current feed, so no Soft / Medium / Tough grades or sample ranks are fabricated.</div>
    </div>}
    {!data?<div style={{padding:18,textAlign:"center",fontSize:12,color:muted}}>{failed?"Verified field-zone feed unavailable.":"Loading verified field zones…"}</div>:!match?<div style={{padding:18,textAlign:"center",fontSize:12,color:muted}}>No matching player field-zone record found for {team||"this team"}.</div>:!total?<div style={{padding:18,textAlign:"center",fontSize:12,color:muted}}>No verified {active} locations are available for this selection.</div>:<>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,margin:"12px 1px 7px"}}>
        <div style={{fontSize:10,fontWeight:900,letterSpacing:".1em",color:white}}>{tab==="field"?"TARGET FREQUENCY MAP":"TARGET VOLUME × DEFENSIVE LENS"}</div>
        <div style={{fontSize:10,color:muted}}>{total} {statName.toLowerCase()} · {selected.length} GP</div>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:5,marginBottom:5}}>
        {laneTotals.map(({lane,total:n})=><div key={lane} style={{textAlign:"center",padding:"7px 3px",background:"linear-gradient(145deg,rgba(30,49,62,.95),rgba(22,34,47,.95))",border:"1px solid rgba(148,163,184,.2)",borderRadius:9,minWidth:0}}>
          <div style={{fontSize:10,fontWeight:950,color:white}}>{laneLabel[lane]}</div>
          <div style={{fontSize:14,fontWeight:950,color:"#FDBA74",marginTop:2}}>{fmtPct(n,total)}%</div>
          <div style={{fontSize:9,color:muted}}>ZONE SHARE</div>
        </div>)}
      </div>
      <div style={{border:"1px solid #48634F",borderRadius:10,padding:7,backgroundColor:"#15543B",backgroundImage:"repeating-linear-gradient(90deg,rgba(255,255,255,.035) 0px,rgba(255,255,255,.035) 38px,rgba(0,0,0,.035) 38px,rgba(0,0,0,.035) 76px),repeating-linear-gradient(180deg,transparent 0px,transparent 83px,rgba(230,255,239,.27) 84px,transparent 86px),linear-gradient(180deg,#1D6848 0%,#15543B 52%,#103F31 100%)",overflow:"hidden",position:"relative",boxShadow:"inset 0 0 0 3px rgba(255,255,255,.07),inset 0 0 28px rgba(0,0,0,.24)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"5px 7px 9px",fontSize:9,fontWeight:950,letterSpacing:".12em",color:"#F0FDF4",textShadow:"0 1px 3px rgba(0,0,0,.5)"}}>
          <span>↑ OFFENSE DIRECTION</span><span>LIVE FIELD MAP · QB VIEW</span>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:5,position:"relative"}}>
          {lanes.map(l=><div key={l} style={{textAlign:"center",fontSize:9,fontWeight:950,color:"#ECFDF5",padding:"5px 2px 7px",textShadow:"0 1px 4px rgba(0,0,0,.7)"}}>{laneLabel[l]} {l==="left"?"←":l==="middle"?"↑":"→"}</div>)}
          {bands.map(([band,label,depth])=>lanes.map(l=>{
            const n=Number(counts[band+"_"+l]||0),share=fmtPct(n,total),intensity=max?n/max:0,isTop=n>0&&n===max;
            const rankUnavailable=tab==="defense";
            const tileBg=intensity>=.67?"linear-gradient(145deg,rgba(25,112,75,.97),rgba(12,74,54,.96))":intensity>=.34?"linear-gradient(145deg,rgba(135,104,30,.96),rgba(93,69,24,.96))":n?"linear-gradient(145deg,rgba(104,56,58,.96),rgba(68,39,49,.96))":"linear-gradient(145deg,rgba(24,42,48,.94),rgba(18,32,40,.94))";
            return <div key={band+"-"+l} style={{position:"relative",boxSizing:"border-box",minWidth:0,minHeight:82,borderRadius:9,padding:"9px 4px 8px",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",background:tileBg,border:isTop?"2px solid #FDE68A":rankUnavailable?"1px solid rgba(253,230,138,.55)":"1px solid rgba(226,255,239,.2)",boxShadow:isTop?"0 0 0 2px rgba(251,191,36,.16),0 5px 18px rgba(0,0,0,.25)":"inset 0 1px 0 rgba(255,255,255,.09),0 3px 10px rgba(0,0,0,.16)",color:white,textAlign:"center"}}>
              <div style={{fontSize:8,fontWeight:950,letterSpacing:".07em",color:"#E2F4E9"}}>{label}</div>
              <div style={{fontSize:25,lineHeight:1.05,fontWeight:1000,marginTop:5,color:isTop?"#FFF1A8":"#FFFFFF",textShadow:"0 2px 5px rgba(0,0,0,.35)"}}>{n}</div>
              <div style={{fontSize:9,fontWeight:900,color:"#F1F5F9",marginTop:4}}>{share}% SHARE</div>
              {isTop&&<div style={{fontSize:8,fontWeight:1000,color:"#FFF1A8",marginTop:4,letterSpacing:".04em"}}>★ TOP ZONE</div>}
              {rankUnavailable&&<div style={{fontSize:8,fontWeight:900,color:"#FDE68A",marginTop:4}}>DvP RANK —</div>}
              <div style={{position:"absolute",left:8,right:8,bottom:4,height:3,borderRadius:4,background:"rgba(255,255,255,.16)",overflow:"hidden"}}><div style={{height:"100%",width:share+"%",background:isTop?"#FDE68A":intensity>=.34?"#86EFAC":"#CBD5E1",borderRadius:4}}/></div>
            </div>;
          }))}
        </div>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:6,marginTop:9,padding:"9px 6px 3px",borderTop:"2px solid rgba(236,253,245,.58)",color:"#ECFDF5",textShadow:"0 1px 3px rgba(0,0,0,.7)"}}>
          <span style={{fontSize:9,fontWeight:950,letterSpacing:".08em"}}>LINE OF SCRIMMAGE · 0 YDS</span><span style={{fontSize:9,fontWeight:950}}>QB / PASS ORIGIN ↓</span>
        </div>
      </div>
      {tab==="defense"?<div style={{marginTop:10,padding:11,borderRadius:9,background:"#1B2633",border:"1px solid #354253"}}>
        <div style={{fontSize:10,fontWeight:950,letterSpacing:".1em",color:"#FCD34D"}}>MATCHUP TAKEAWAY</div>
        <div style={{fontSize:12,lineHeight:1.5,color:"#D7E0EA",marginTop:5}}>The highest-volume area is <b style={{color:white}}>{bands.find(([b])=>lanes.some(l=>Number(counts[b+"_"+l]||0)===max))?.[1]||"—"}</b>. Opponent zone vulnerability cannot yet be graded because the current feed does not publish position-specific defensive zone ranks.</div>
      </div>:<div style={{display:"flex",gap:12,flexWrap:"wrap",fontSize:10,marginTop:9,color:muted}}>
        {[["#245B48","HEAVY"],["#6A5B25","MODERATE"],["#633B3B","LOW"]].map(([c,label])=><span key={label} style={{display:"inline-flex",alignItems:"center",gap:5}}><i style={{width:9,height:9,borderRadius:2,background:c,display:"inline-block"}}/>{label}</span>)}
        <span>Relative frequency · not field coordinates</span>
      </div>}
      <div style={{fontSize:9,color:"#8292A5",lineHeight:1.45,marginTop:8}}>Source: nflverse player target-location feed · Updated {data?.meta?.updatedAt?new Date(data.meta.updatedAt).toLocaleDateString("en-CA"):"—"}. Zone counts are grouped by recorded field depth and horizontal lane.</div>
    </>}
  </section>;
}
