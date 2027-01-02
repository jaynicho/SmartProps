import {useEffect,useMemo,useState} from "react";

const normalize = s => String(s||"").toLowerCase().replace(/\b(iii|ii|iv|jr|sr)\b/g,"").replace(/[^a-z0-9]/g,"");
// nflverse uses WAS; the matchup feed/UI may use WSH.
const normalizeNflTeamCode = value => { const code=String(value||"").trim().toUpperCase(); return code==="WSH"?"WAS":code; };
const bands=[["deep","DEEP","20+ YD"],["intermediate","INTERMEDIATE","10-19 YD"],["short","SHORT","0-9 YD"],["behind","BEHIND LOS","BEHIND LOS"]];
const lanes=["left","middle","right"];
const laneLabel={left:"LEFT SIDELINE",middle:"HASH MARKS",right:"RIGHT SIDELINE"};
const fmtPct=(n,total)=>total?Math.round(n/total*100):0;
const panel={background:"linear-gradient(145deg,#182431 0%,#111923 100%)",border:"1px solid rgba(148,163,184,.2)",borderRadius:16,boxShadow:"0 14px 34px rgba(0,0,0,.24)"};
const muted="#FFFFFF",white="#FFFFFF",orange="#F97316";
export default function NFLFieldZones({player,teamAbbreviation,opponentTeam}) {
  const [data,setData]=useState(null),[failed,setFailed]=useState(false);
  const [windowName,setWindowName]=useState("Season");
  const [tab,setTab]=useState(["RB","FB"].includes(player?.position)?"field":"defense");
  const [kind,setKind]=useState(player?.position==="QB"?"passing":(["RB","FB"].includes(player?.position)?"rushing":"receiving"));
  useEffect(()=>{let live=true;fetch(import.meta.env.BASE_URL+"data/nfl-field-zones.json").then(r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(live)setData(d)}).catch(()=>{if(live)setFailed(true)});return()=>{live=false}},[]);
  const match=useMemo(()=>{
    const entries=Object.entries(data?.players||{});
    const full=normalize(player?.player);
    const team=String(teamAbbreviation||player?.teamAbbreviation||"").toUpperCase();
    const belongsToTeam = p => Object.values(p.games||{}).some(g=>String(g.team||"").toUpperCase()===team);
    const espnId=String(player?.playerId||"").trim();
    if(espnId){
      const byId=entries.filter(([,p])=>String(p.espnId||"").trim()===espnId&&belongsToTeam(p));
      if(byId.length===1)return byId[0][1];
      if(byId.length>1)return null;
    }
    const exact=entries.filter(([,p])=>normalize(p.name)===full&&belongsToTeam(p));
    if(exact.length===1)return exact[0][1];
    const parts=String(player?.player||"").trim().split(/\s+/);
    const surname=normalize(parts.slice(1).join(" "));
    const initial=normalize(parts[0]).slice(0,1);
    const candidates=entries.filter(([,p])=>normalize(p.name)===initial+surname&&belongsToTeam(p));
    return candidates.length===1?candidates[0][1]:null;
  },[data,player,teamAbbreviation]);
  const games=Object.values(match?.games||{}).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const selected=windowName==="L20"?games.slice(0,20):games;
  const kinds=player?.position==="QB"?["passing","rushing"]:["RB","FB"].includes(player?.position)?["rushing","receiving"]:["receiving"];
  const active=kinds.includes(kind)?kind:kinds[0];
  const counts={};for(const game of selected)for(const [key,n] of Object.entries(game[active]||{}))counts[key]=(counts[key]||0)+Number(n||0);
  const total=Object.values(counts).reduce((a,b)=>a+b,0);
  const isRushing=active==="rushing";
  const rushingCarryRows=isRushing?Object.entries(counts)
    .filter(([key,n])=>key!=="unlocated"&&Number(n)>0)
    .map(([key,carries])=>{
      const [lane,gap]=key.split("_");
      const title=value=>value==="unknown"?"UNKNOWN GAP":value.toUpperCase();
      return {key,label:(lane==="middle"?"MIDDLE":lane.toUpperCase())+" · "+title(gap),carries:Number(carries)};
    }).sort((a,b)=>b.carries-a.carries||a.label.localeCompare(b.label)):[];

  const unlocatedCarries=isRushing?Number(counts.unlocated||0):0;
  const max=Math.max(0,...Object.values(counts));
  const zoneRows=isRushing?[["end","END"],["tackle","TACKLE"],["guard","GUARD"],["unknown","UNKNOWN GAP"]]:bands.map(([band,label,depth])=>[band,label,depth]);
  const zoneKey=(band,lane)=>isRushing?lane+"_"+band:band+"_"+lane;
  const laneTotals=lanes.map(l=>({lane:l,total:zoneRows.reduce((sum,[band])=>sum+Number(counts[zoneKey(band,l)]||0),0)}));
  const laneCarriesTotal=laneTotals.reduce((sum,item)=>sum+item.total,0);
  const strongestLane=[...laneTotals].sort((a,b)=>b.total-a.total)[0];
  const directionArrow={left:"↖",middle:"↑",right:"↗"};
  const directionName={left:"LEFT SIDE",middle:"MIDDLE",right:"RIGHT SIDE"};
  const team=String(teamAbbreviation||player?.teamAbbreviation||"").toUpperCase();
  const isReceiver=active==="receiving";
  const perGame=games.length?total/games.length:0;
  const playerName=player?.player||match?.name||"Player";
  const statName=active==="receiving"?"TARGETS":active==="passing"?"PASS ATTEMPTS":"CARRIES";
  const opponent=opponentTeam?.name||opponentTeam?.displayName||opponentTeam?.abbreviation||"UPCOMING OPPONENT";
  const opponentAbbr=String(opponentTeam?.abbreviation||"").toUpperCase();
  const opponentFeedKey=normalizeNflTeamCode(opponentAbbr);
  const opponentWrZoneRanks=data?.defense?.wrTeams?.[opponentFeedKey]||null;
  const opponentRushZoneRanks=data?.rushDefense?.teams?.[opponentFeedKey]||null;
  const zoneKeys=isRushing?["end","tackle","guard"].flatMap(gap=>lanes.map(l=>l+"_"+gap)):bands.flatMap(([band])=>lanes.map(l=>band+"_"+l));
  const activeDefenseZones=isRushing?opponentRushZoneRanks:opponentWrZoneRanks;
  const hasCompleteRanks=!!activeDefenseZones&&zoneKeys.every(key=>{
    const zone=activeDefenseZones[key];
    if(!zone||Number(zone.games)<8)return false;
    // A zone with zero qualifying attempts has no rank to display, but must not
    // hold every other adequately sampled rushing zone in PENDING.
    if(Number(zone.targets)===0)return true;
    return Number.isInteger(zone.rank)&&zone.rank>=1&&zone.rank<=32;
  });
  const zoneDvpPending=!hasCompleteRanks;
  const dvpFor=(band,lane)=>{
    const zone=activeDefenseZones?.[zoneKey(band,lane)];
    const rank=!zoneDvpPending&&Number.isInteger(zone?.rank)&&zone.rank>=1&&zone.rank<=32&&Number(zone.games)>=8?zone.rank:null;
    const base={rank,attempts:Number(zone?.targets||0),yardsPerCarry:zone?.yardsPerCarry==null?null:Number(zone.yardsPerCarry),games:Number(zone?.games||0)};
    if(!rank)return {...base,label:"UNRANKED",background:"linear-gradient(145deg,#263443,#202B38)",border:"1px solid rgba(203,213,225,.22)"};
    if(rank<=10)return {...base,label:"TOUGH",background:"linear-gradient(145deg,#7F3038,#54232D)",border:"1px solid rgba(248,113,113,.55)"};
    if(rank<=21)return {...base,label:"MEDIUM",background:"linear-gradient(145deg,#806020,#574117)",border:"1px solid rgba(251,191,36,.55)"};
    return {...base,label:"SOFT",background:"linear-gradient(145deg,#176342,#10452F)",border:"1px solid rgba(74,222,128,.5)"};
  };
  const gapStripRows=isRushing?[
    {key:"left_end",label:"LE",name:"Left End",count:Number(counts.left_end||0)},
    {key:"left_tackle",label:"LT",name:"Left Tackle",count:Number(counts.left_tackle||0)},
    {key:"left_guard",label:"LG",name:"Left Guard",count:Number(counts.left_guard||0)},
    {key:"middle_unknown",label:"MID*",name:"Middle · unknown gap",count:Number(counts.middle_unknown||0),middle:true},
    {key:"right_guard",label:"RG",name:"Right Guard",count:Number(counts.right_guard||0)},
    {key:"right_tackle",label:"RT",name:"Right Tackle",count:Number(counts.right_tackle||0)},
    {key:"right_end",label:"RE",name:"Right End",count:Number(counts.right_end||0)}
  ].map(row=>{
    const zone=row.middle?null:activeDefenseZones?.[row.key];
    const rank=zone&&Number(zone.games)>=8&&Number.isInteger(zone.rank)&&zone.rank>=1&&zone.rank<=32?zone.rank:null;
    const grade=rank?(rank<=10?"TOUGH":rank<=21?"MED":"SOFT"):"UNRANKED";
    return {...row,rank,grade,ypc:zone?.yardsPerCarry==null?null:Number(zone.yardsPerCarry),games:Number(zone?.games||0)};
  }):[];
  const bestGap=gapStripRows.filter(row=>!row.middle&&row.rank&&row.grade!=="TOUGH"&&row.count>0).sort((a,b)=>b.count-a.count)[0]||null;
  const locatedCarries=total-unlocatedCarries;
  const middleUnknownCarries=Number(counts.middle_unknown||0);
  const colorFor=n=>!n||!max?"#273342":n/max>=.67?"#245B48":n/max>=.34?"#6A5B25":"#633B3B";
  const kindsLabel={passing:"PASSING",rushing:"RUSHING",receiving:"RECEIVING"};
  const btn=(v,label,current,set)=> <button key={v} type="button" onClick={()=>set(v)} aria-pressed={current===v} style={{border:"1px solid "+(current===v?"#F97316":"#354253"),borderRadius:8,padding:"7px 10px",fontSize:11,fontWeight:850,background:current===v?"rgba(249,115,22,.18)":"#1D2734",color:"#FFFFFF"}}>{label}</button>;
  return <section className="ti-field-zones" style={{...panel,marginTop:14,padding:14,width:"100%",minWidth:0,boxSizing:"border-box",color:white,fontFamily:"Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",fontVariantNumeric:"tabular-nums"}}>
    <style>{`.ti-field-zones { color-scheme: dark; color: #FFFFFF !important; } .ti-field-zones, .ti-field-zones * { color: #FFFFFF !important; -webkit-text-fill-color: #FFFFFF !important; } .ti-field-zones svg text { fill: #FFFFFF !important; color: #FFFFFF !important; -webkit-text-fill-color: #FFFFFF !important; } .ti-field-zones .rushing-field-svg text { fill: #FFFFFF !important; color: #FFFFFF !important; -webkit-text-fill-color: #FFFFFF !important; stroke: #07111C; stroke-width: .55px; paint-order: stroke fill; }`}</style>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10}}>
      <div style={{minWidth:0}}>
        <div style={{fontSize:10,fontWeight:900,letterSpacing:".14em",color:"#FFFFFF"}}>PLAYER TENDENCY / MATCHUP</div>
        <div style={{fontSize:17,lineHeight:1.2,fontWeight:950,letterSpacing:".015em",marginTop:4,color:white}}>{playerName.toUpperCase()} · {isRushing?"RUSHING HOT SPOTS":isReceiver?"TARGET HOT SPOTS":"PASSING HOT SPOTS"}</div>
        <div style={{fontSize:11,color:muted,marginTop:4}}>{isRushing?"Where the offense runs":isReceiver?"Where the offense throws":"Where the offense passes"} · {data?.meta?.season||"2026"} season</div>
      </div>
      <div style={{flexShrink:0,textAlign:"right"}}>
        <div style={{fontSize:10,color:muted,fontWeight:800}}>TEAM</div>
        <div style={{fontSize:13,fontWeight:950,color:"#FFFFFF"}}>{team||"—"}</div>
        <div style={{fontSize:10,color:muted}}>{player?.position||"—"}</div>
      </div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:7,marginTop:13}}>
      {[["TOTAL "+(isReceiver?"TARGETS":active==="passing"?"ATTEMPTS":"CARRIES"),total],["GAMES",games.length],["PER GAME",perGame.toFixed(1)]].map(([label,value])=><div key={label} style={{background:"linear-gradient(145deg,#202D3A,#17222E)",border:"1px solid rgba(148,163,184,.18)",borderRadius:10,padding:"11px 9px",minWidth:0}}>
        <div style={{fontSize:9,fontWeight:850,letterSpacing:".08em",color:muted}}>{label}</div>
        <div style={{fontSize:21,fontWeight:950,color:white,marginTop:3}}>{value}</div>
      </div>)}
    </div>
    <div style={{marginTop:9,padding:"9px 10px",borderRadius:8,background:"#1B2633",borderLeft:"3px solid "+orange,fontSize:11,lineHeight:1.45,color:"#FFFFFF"}}>
      {isReceiver?"Counts are TARGETS (throws toward this player), not catches. Every pass thrown toward the player is counted, whether caught or incomplete.":"Recorded "+active+" locations from the offense's perspective."}
    </div>
    <div role="tablist" aria-label="Field zone analysis" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:4,background:"#0F1721",borderRadius:10,padding:4,marginTop:13}}>
      <button type="button" role="tab" aria-selected={tab==="field"} onClick={()=>setTab("field")} style={{border:0,borderRadius:7,padding:"10px 6px",background:tab==="field"?"#F97316":"transparent",color:"#FFFFFF",fontSize:11,fontWeight:950}}>FIELD ZONES</button>
      <button type="button" role="tab" aria-selected={tab==="defense"} onClick={()=>setTab("defense")} style={{border:0,borderRadius:7,padding:"10px 6px",background:tab==="defense"?"#F97316":"transparent",color:"#FFFFFF",fontSize:11,fontWeight:950}}>OPPONENT DEFENSE</button>
    </div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",marginTop:11}}>
      <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>{kinds.map(k=>btn(k,kindsLabel[k],active,setKind))}</div>
      <div style={{display:"flex",gap:5}}>{["Season","L20"].map(w=>btn(w,w,windowName,setWindowName))}</div>
    </div>
    {tab==="defense"&&<div style={{...panel,background:"#1B2633",padding:11,marginTop:11}}>
      <div style={{fontSize:10,fontWeight:900,letterSpacing:".12em",color:"#FFFFFF"}}>UPCOMING MATCHUP</div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,marginTop:5}}>
        <div style={{fontSize:15,fontWeight:950,color:white}}> {team||"—"} <span style={{color:muted,fontWeight:600}}>vs</span> {opponentAbbr||"—"}</div>
        {zoneDvpPending?<div style={{fontSize:9,fontWeight:850,letterSpacing:".04em",color:"#FCD9A8",background:"rgba(180,120,48,.13)",border:"1px solid rgba(220,165,100,.28)",padding:"4px 8px",borderRadius:999,whiteSpace:"nowrap"}}>ZONE DvP PENDING</div>:<div style={{fontSize:9,fontWeight:850,color:"#D1FAE5",background:"rgba(16,185,129,.1)",border:"1px solid rgba(16,185,129,.25)",padding:"4px 8px",borderRadius:999,whiteSpace:"nowrap"}}>{isRushing?"RUSH ZONE DvP VERIFIED":"WR ZONE DvP VERIFIED"}</div>}
      </div>
      {zoneDvpPending&&<div style={{fontSize:11,color:muted,lineHeight:1.4,marginTop:6}}>Verified {opponentAbbr||"opponent"} {isRushing?"rushing":"WR"} zone ranks aren’t in yet — grades will update once confirmed.</div>}
    </div>}
    {!data?<div style={{padding:18,textAlign:"center",fontSize:12,color:muted}}>{failed?"Verified field-zone feed unavailable.":"Loading verified field zones…"}</div>:!match?<div style={{padding:18,textAlign:"center",fontSize:12,color:muted}}>No matching player field-zone record found for {team||"this team"}.</div>:!total?<div style={{padding:18,textAlign:"center",fontSize:12,color:muted}}>No verified {active} locations are available for this selection.</div>:<>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,margin:"12px 1px 7px"}}>
        <div style={{fontSize:10,fontWeight:900,letterSpacing:".1em",color:white}}>{tab==="field"?(isRushing?"RUSH FREQUENCY MAP":"TARGET FREQUENCY MAP"):(isRushing?"RUSH DEFENSE · YARDS PER CARRY DvP":"TARGET FREQUENCY · USAGE ONLY")}</div>
        <div style={{fontSize:10,color:muted}}>{total} {statName.toLowerCase()} · {selected.length} GP</div>
      </div>
      {isRushing?<div style={{marginBottom:10,borderRadius:14,overflow:"hidden",background:"#0b131e",border:"1px solid #263447",color:"#FFFFFF"}}>
        <div style={{padding:"13px 14px 4px",display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
          <div><div style={{fontSize:10,fontWeight:900,letterSpacing:".13em",color:"#FFFFFF"}}>{tab==="defense"?"OPPONENT RUN DEFENSE · FIELD PERSPECTIVE":"RUSHING HOT SPOTS · FIELD PERSPECTIVE"}</div><div style={{fontSize:15,fontWeight:900,color:"#FFFFFF",marginTop:4}}>Run lanes &amp; opponent DvP</div></div>
          <div style={{fontSize:10,fontWeight:850,color:"#FFFFFF",border:"1px solid #526273",borderRadius:20,padding:"5px 9px",whiteSpace:"nowrap"}}>{total} carries</div>
        </div>
        <svg className="rushing-field-svg" viewBox="0 0 800 560" role="img" aria-label="Perspective football field showing recorded rushing carries through seven offensive gaps, with opponent defensive ranks and yards per carry." style={{display:"block",width:"100%",height:"auto",fontFamily:"Arial,sans-serif"}}>
          <defs>
            <linearGradient id="smartRushTurf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0f2523"/><stop offset="20%" stopColor="#142d2d"/><stop offset="100%" stopColor="#0d1822"/></linearGradient>
            <linearGradient id="smartRushEndzone" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0b1819"/><stop offset="100%" stopColor="#112b28"/></linearGradient>
            <pattern id="smartRushHatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="12" stroke="#94a3b8" strokeWidth="2" strokeOpacity=".35"/></pattern>
            <clipPath id="smartRushClip"><polygon points="180,38 620,38 776,408 24,408"/></clipPath>
            {gapStripRows.map((row,i)=><marker key={row.key} id={"smartRushArrow"+i} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1.5 L9 5 L0 8.5Z" fill={row.grade==="SOFT"?"#4ade80":row.grade==="MED"?"#facc15":row.grade==="TOUGH"?"#f87171":"#cbd5e1"}/></marker>)}
          </defs>
          <rect width="800" height="560" rx="12" fill="#0b131e"/>
          <polygon points="180,38 620,38 776,408 24,408" fill="url(#smartRushTurf)" stroke="#334155" strokeWidth="1.5"/>
          <g clipPath="url(#smartRushClip)">
            <polygon points="180,38 620,38 637,78 163,78" fill="url(#smartRushEndzone)"/>
            {[ [163,78,637,78],[144,124,656,124],[122,176,678,176],[98,234,702,234],[71,298,729,298],[40,372,760,372] ].map((v,i)=><g key={i}><line x1={v[0]} y1={v[1]} x2={v[2]} y2={v[3]} stroke="#94a3b8" strokeOpacity=".48" strokeWidth="1.4"/></g>)}
            {[["<10",275,122,-76],["10>",525,122,76],["<20",258,174,-75],["20>",542,174,75],["<30",236,232,-73],["30>",564,232,73],["40",208,296,-71],["40",592,296,71],["50",174,370,-69],["50",626,370,69]].map((v,i)=><text key={i} x={v[1]} y={v[2]} transform={"rotate("+v[3]+" "+v[1]+" "+v[2]+")"} textAnchor="middle" fill="#FFFFFF" fontSize={i>5?28:20} fontWeight="800">{v[0]}</text>)}
            <line x1="78" y1="286" x2="722" y2="286" stroke="#e2e8f0" strokeOpacity=".8" strokeWidth="1.8" strokeDasharray="6 5"/>
          </g>
          <text x="728" y="290" fill="#FFFFFF" fontSize="11" fontWeight="800">LOS</text>
          <text x="400" y="31" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="900" letterSpacing="1.3">OPPONENT END ZONE ↑</text>
          {gapStripRows.map((row,i)=>{
            const shapes=[
              {poly:"154,195 224,195 150,408 58,408",line:[112,392,177,225],badge:[115,302]},
              {poly:"234,195 292,195 246,408 164,408",line:[210,392,255,225],badge:[196,330]},
              {poly:"304,195 358,195 344,408 260,408",line:[305,392,328,225],badge:[285,316]},
              {poly:"368,216 432,216 444,408 356,408",line:null,badge:[378,232]},
              {poly:"442,195 496,195 540,408 456,408",line:[495,392,472,225],badge:[470,304]},
              {poly:"508,195 566,195 636,408 554,408",line:[590,392,545,225],badge:[558,330]},
              {poly:"576,195 646,195 742,408 650,408",line:[688,392,623,225],badge:[641,324]}
            ][i];
            const c=row.middle?"#94a3b8":row.grade==="SOFT"?"#4ade80":row.grade==="MED"?"#facc15":row.grade==="TOUGH"?"#f87171":"#94a3b8";
            const bg=row.middle?"#1e293b":row.grade==="SOFT"?"#0d1f18":row.grade==="MED"?"#1f1b0d":row.grade==="TOUGH"?"#210e10":"#1e293b";
            return <g key={row.key}>
              <polygon points={shapes.poly} fill={row.middle?"#475569":row.grade==="SOFT"?"#16a34a":row.grade==="MED"?"#ca8a04":row.grade==="TOUGH"?"#dc2626":"#475569"} fillOpacity={row.count?Math.min(.48,.12+row.count/200):.08} stroke={c} strokeWidth="2"/>
              {row.middle&&<polygon points={shapes.poly} fill="url(#smartRushHatch)"/>}
              {shapes.line&&row.count>0&&<line x1={shapes.line[0]} y1={shapes.line[1]} x2={shapes.line[2]} y2={shapes.line[3]} stroke={c} strokeWidth={2.5+Math.min(4,row.count/20)} strokeLinecap="round" markerEnd={"url(#smartRushArrow"+i+")"}/>}
              <rect x={shapes.badge[0]} y={shapes.badge[1]} width="44" height="24" rx="12" fill={bg} stroke={c} strokeWidth="1.5"/>
              <text x={shapes.badge[0]+22} y={shapes.badge[1]+17} textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="900">{row.count}</text>
            </g>;
          })}
          <line x1="30" y1="408" x2="770" y2="408" stroke="#334155" strokeWidth="1.5"/>
          {gapStripRows.map((row,i)=>{
            const x=104+i*98;
            const c=row.grade==="SOFT"?"#4ade80":row.grade==="MED"?"#facc15":row.grade==="TOUGH"?"#f87171":"#cbd5e1";
            const bg=row.grade==="SOFT"?"#113322":row.grade==="MED"?"#33280c":row.grade==="TOUGH"?"#331517":"#1e293b";
            return <g key={row.key} textAnchor="middle">
              <text x={x} y="434" fill="#FFFFFF" fontSize="14" fontWeight="900">{row.label}</text>
              <rect x={x-41} y="446" width="82" height="44" rx="7" fill={bg} stroke={c} strokeWidth="1.2"/>
              <text x={x} y="465" fill="#FFFFFF" fontSize="14" fontWeight="900">{row.rank?"#"+row.rank:"—"}</text>
              <text x={x} y="482" fill="#FFFFFF" fontSize="11" fontWeight="700">{row.middle?"Unranked":row.grade==="MED"?"Medium":row.grade==="SOFT"?"Soft":row.grade==="TOUGH"?"Tough":"Unranked"}</text>
              <text x={x} y="512" fill="#FFFFFF" fontSize="12" fontWeight="800">{row.ypc===null?"—":row.ypc.toFixed(2)+" YPC"}</text>
              <text x={x} y="532" fill="#FFFFFF" fontSize="10" fontWeight="700">{row.count} carries</text>
            </g>;
          })}
          <text x="400" y="551" fill="#FFFFFF" fontSize="10" fontWeight="800" textAnchor="middle">{locatedCarries} located · {unlocatedCarries} untracked · {total} total carries</text>
        </svg>
        <div style={{padding:"2px 12px 11px",fontSize:10,lineHeight:1.45,color:"#FFFFFF"}}>Arrows show the direction of the recorded gap, not an individual runner’s GPS path. Lane shading reflects verified opponent DvP; MID* is an unranked middle gap.</div>
        <div style={{margin:"0 10px 10px",padding:10,borderRadius:9,background:"#1D2B38",border:"1px solid #405164",fontSize:11,lineHeight:1.5,color:"#FFFFFF"}}>
          <strong>BEST EDGE</strong><div/>{bestGap?bestGap.name+" · "+bestGap.count+" carries · "+opponentAbbr+" #"+bestGap.rank+" "+bestGap.grade:"No verified Soft / Medium gap with recorded carries."}
        </div>
      </div>:null}
      {!isRushing&&<div style={{border:"2px solid rgba(226,255,239,.72)",borderRadius:13,padding:7,background:"#102D25",overflow:"hidden",position:"relative",boxShadow:"0 12px 28px rgba(0,0,0,.32),inset 0 0 0 2px rgba(0,0,0,.18)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"5px 5px 9px",color:"#FFFFFF"}}>
          <div style={{fontSize:10,fontWeight:1000,letterSpacing:".14em"}}>{isRushing?"OPPONENT RUN DEFENSE · CARRIES ALLOWED BY GAP":"OPPONENT DEFENSE · TARGET ZONES"}</div>
          <div style={{fontSize:9,fontWeight:900,color:"#FFFFFF"}}>{isRushing?"RUN DIRECTION / GAP":"RECEIVING DEPTH"}</div>
        </div>
        <div style={{borderRadius:8,overflow:"hidden",border:"1px solid rgba(255,255,255,.55)",background:"#17613F",boxShadow:"inset 0 0 26px rgba(0,0,0,.28)"}}>
          <div style={{height:34,display:"flex",alignItems:"center",justifyContent:"center",background:"linear-gradient(90deg,#303030,#454545,#303030)",borderBottom:"2px solid rgba(255,255,255,.85)",color:"#FFFFFF",fontSize:10,fontWeight:1000,letterSpacing:".2em",textShadow:"0 1px 4px #000"}}>{opponentAbbr||"OPPONENT"} END ZONE</div>
          <div style={{position:"relative",padding:"7px 5px",backgroundImage:"repeating-linear-gradient(90deg,rgba(255,255,255,.045) 0px,rgba(255,255,255,.045) 24px,rgba(0,0,0,.055) 24px,rgba(0,0,0,.055) 48px),repeating-linear-gradient(180deg,rgba(255,255,255,.11) 0px,rgba(255,255,255,.11) 1px,transparent 1px,transparent 25%),linear-gradient(90deg,#17613F,#1C7048 50%,#17613F)"}}>
            <div style={{display:"flex",justifyContent:"space-between",padding:"0 3px 7px 27px",fontSize:8,fontWeight:1000,letterSpacing:".12em",color:"#FFFFFF",textShadow:"0 1px 3px #052014"}}>
              <span>LEFT SIDELINE</span><span>HASH MARKS</span><span>RIGHT SIDELINE</span>
            </div>
            {zoneRows.map(([band,label,depth],i)=><div key={band} style={{position:"relative",display:"grid",gridTemplateColumns:"22px minmax(0,1fr)",gap:4,minHeight:91,borderTop:"1px solid rgba(255,255,255,.72)",borderBottom:i===3?"1px solid rgba(255,255,255,.72)":0,alignItems:"stretch"}}>
              <div style={{display:"flex",flexDirection:"column",justifyContent:"space-between",alignItems:"center",padding:"5px 0",color:"#FFFFFF",fontSize:9,fontWeight:1000,textShadow:"0 1px 3px #052014"}}>
                <span style={{writingMode:"vertical-rl",transform:"rotate(180deg)",fontSize:8,letterSpacing:".04em",whiteSpace:"nowrap"}}>{depth}</span>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:5,padding:"5px 2px"}}>
                {lanes.map(l=>{
                  const n=Number(counts[zoneKey(band,l)]||0),share=fmtPct(n,total),intensity=max?n/max:0,isTop=n>0&&n===max;
                  const dvp=tab==="defense"?dvpFor(band,l):null;
                  const tileBg=tab==="defense"?dvp.background:intensity>=.67?"linear-gradient(145deg,rgba(20,111,72,.98),rgba(8,69,49,.97))":intensity>=.34?"linear-gradient(145deg,rgba(135,104,30,.98),rgba(93,69,24,.97))":n?"linear-gradient(145deg,rgba(104,56,58,.98),rgba(68,39,49,.97))":"linear-gradient(145deg,rgba(18,38,38,.95),rgba(12,28,31,.95))";
                  return <div key={band+"-"+l} style={{position:"relative",boxSizing:"border-box",minWidth:0,minHeight:79,borderRadius:8,padding:"7px 3px 9px",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",background:tileBg,border:tab==="defense"?dvp.border:isTop?"2px solid #FDE68A":"1px solid rgba(236,253,245,.48)",boxShadow:tab==="defense"?"inset 0 1px 0 rgba(255,255,255,.08)":"inset 0 1px 0 rgba(255,255,255,.13),0 3px 8px rgba(0,0,0,.24)",color:white,textAlign:"center"}}>
                    {tab==="defense"?<>
                      <div style={{fontSize:17,lineHeight:1,fontWeight:1000,marginTop:5,color:"#FFFFFF",textShadow:"0 2px 5px rgba(0,0,0,.5)"}}>{dvp.rank?"DvP #"+dvp.rank:"DvP —"}</div>
                      <div style={{fontSize:9,fontWeight:1000,color:"#FFFFFF",marginTop:5,letterSpacing:".04em"}}>{dvp.label}</div>
                      <div style={{fontSize:8,fontWeight:800,color:"#FFFFFF",marginTop:2}}>{isRushing?(dvp.attempts+" carries · "+(dvp.yardsPerCarry===null?"YPC —":dvp.yardsPerCarry.toFixed(2)+" YPC")):(n+" targets · "+share+"% player usage")}</div>
                      {isRushing&&<div style={{fontSize:8,fontWeight:800,color:"#FFFFFF",marginTop:2}}>{dvp.games} GP sample</div>}
                    </>:<>
                      <div style={{fontSize:24,lineHeight:1,fontWeight:1000,marginTop:5,color:"#FFFFFF",textShadow:"0 2px 5px rgba(0,0,0,.5)"}}>{n}</div>
                      <div style={{fontSize:9,fontWeight:950,color:"#FFFFFF",marginTop:4}}>{share}%</div>
                      {isTop&&<div style={{fontSize:7,fontWeight:1000,color:"#FFFFFF",marginTop:3,letterSpacing:".03em"}}>★ TOP ZONE</div>}
                      <div style={{position:"absolute",left:6,right:6,bottom:3,height:3,borderRadius:4,background:"rgba(255,255,255,.2)",overflow:"hidden"}}><div style={{height:"100%",width:share+"%",background:isTop?"#FFFFFF":intensity>=.34?"#86EFAC":"#9AACC2",borderRadius:4}}/></div>
                    </>}
                  </div>;
                })}
              </div>
              <div style={{position:"absolute",left:25,right:4,top:"50%",borderTop:"1px dashed rgba(255,255,255,.23)",pointerEvents:"none"}}/>
            </div>)}
          </div>
          <div style={{height:34,display:"flex",alignItems:"center",justifyContent:"center",background:"linear-gradient(90deg,#8B3C12,#B45309,#8B3C12)",borderTop:"2px solid rgba(255,255,255,.85)",color:"#FFFFFF",fontSize:10,fontWeight:1000,letterSpacing:".2em",textShadow:"0 1px 4px #000"}}>{team||"OFFENSE"} END ZONE</div>
          {isRushing&&unlocatedCarries>0&&<div style={{marginTop:7,padding:"7px 10px",borderRadius:7,background:"rgba(148,163,184,.12)",border:"1px dashed rgba(203,213,225,.35)",fontSize:9,fontWeight:900,letterSpacing:".06em",color:"#FFFFFF",textAlign:"center"}}>UNTRACKED LOCATION · {unlocatedCarries} {unlocatedCarries===1?"CARRY":"CARRIES"} · INCLUDED IN TOTAL</div>}
        </div>
        <div style={{display:"flex",justifyContent:"space-between",gap:8,marginTop:8,padding:"0 3px",color:"#FFFFFF",fontSize:9,fontWeight:900}}>
          <span>← LEFT</span><span>RIGHT →</span>
        </div>
      </div>
      }\n      {tab==="defense"?<div style={{marginTop:10,padding:11,borderRadius:9,background:"#1B2633",border:"1px solid #354253"}}>
        <div style={{fontSize:10,fontWeight:950,letterSpacing:".1em",color:"#FFFFFF"}}>MATCHUP TAKEAWAY</div>
        <div style={{fontSize:12,lineHeight:1.5,color:"#FFFFFF",marginTop:5}}>{zoneDvpPending?`Opponent ${isRushing?"rushing":"WR"} zone grades remain pending until all displayed zones have verified ranks and at least eight games of sample.`:`Tiles show verified opponent ${isRushing?"rushing yards per carry":"WR target-volume"} ranks: #1–10 Tough, #11–21 Medium, #22–32 Soft. Player ${isRushing?"carry":"target"} counts remain usage context only.`}</div>
      </div>:<div style={{display:"flex",gap:12,flexWrap:"wrap",fontSize:10,marginTop:9,color:muted}}>
        {[["#245B48","HEAVY"],["#6A5B25","MODERATE"],["#633B3B","LOW"]].map(([c,label])=><span key={label} style={{display:"inline-flex",alignItems:"center",gap:5}}><i style={{width:9,height:9,borderRadius:2,background:c,display:"inline-block"}}/>{label}</span>)}
        <span>Relative frequency · not field coordinates</span>
      </div>}
      <div style={{fontSize:10,color:"#FFFFFF",lineHeight:1.45,marginTop:9,padding:"8px 10px",borderRadius:8,background:"rgba(255,255,255,.07)",border:"1px solid rgba(255,255,255,.14)"}}><b>LOS = Line of Scrimmage.</b> The imaginary line where the ball is placed before the play starts. “BEHIND LOS” means the play happened behind that line.</div>
      <div style={{fontSize:9,color:"#FFFFFF",lineHeight:1.45,marginTop:8}}>Source: nflverse player play-location feed · Updated {data?.meta?.updatedAt?new Date(data.meta.updatedAt).toLocaleDateString("en-CA"):"—"}. Zone counts are grouped by recorded field depth and horizontal lane.</div>
    </>}
  </section>;
}
