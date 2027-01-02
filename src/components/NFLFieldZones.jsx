import {useEffect,useMemo,useState} from "react";

const normalize = s => String(s||"").toLowerCase().replace(/\b(iii|ii|iv|jr|sr)\b/g,"").replace(/[^a-z0-9]/g,"");
// nflverse uses WAS; the matchup feed/UI may use WSH.
const normalizeNflTeamCode = value => { const code=String(value||"").trim().toUpperCase(); return code==="WSH"?"WAS":code; };
const bands=[["deep","DEEP","20+ YD"],["intermediate","INTERMEDIATE","10-19 YD"],["short","SHORT","0-9 YD"],["behind","BEHIND LOS","BEHIND LOS"]];
const lanes=["left","middle","right"];
const laneLabel={left:"LEFT SIDELINE",middle:"HASH MARKS",right:"RIGHT SIDELINE"};
const fmtPct=(n,total)=>total?Math.round(n/total*100):0;
const panel={background:"linear-gradient(145deg,#182431 0%,#111923 100%)",border:"1px solid rgba(148,163,184,.2)",borderRadius:16,boxShadow:"0 14px 34px rgba(0,0,0,.24)"};
const muted="#EDF4FF",white="#EDF4FF",orange="#EDF4FF";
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
  const btn=(v,label,current,set)=> <button key={v} type="button" onClick={()=>set(v)} aria-pressed={current===v} style={{border:"1px solid "+(current===v?"#F97316":"#354253"),borderRadius:8,padding:"7px 10px",fontSize:11,fontWeight:850,background:current===v?"rgba(249,115,22,.18)":"#1D2734",color:"#EDF4FF"}}>{label}</button>;
  return <section className="ti-field-zones" style={{...panel,marginTop:14,padding:14,width:"100%",minWidth:0,boxSizing:"border-box",color:white,fontFamily:"Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif",fontVariantNumeric:"tabular-nums"}}>
    <style>{`.ti-field-zones { color-scheme: dark; color: #FFFFFF; }`}</style>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10}}>
      <div style={{minWidth:0}}>
        <div style={{fontSize:10,fontWeight:900,letterSpacing:".14em",color:"#EDF4FF"}}>PLAYER TENDENCY / MATCHUP</div>
        <div style={{fontSize:17,lineHeight:1.2,fontWeight:950,letterSpacing:".015em",marginTop:4,color:white}}>{playerName.toUpperCase()} · {isRushing?"RUSHING HOT SPOTS":isReceiver?"TARGET HOT SPOTS":"PASSING HOT SPOTS"}</div>
        <div style={{fontSize:11,color:muted,marginTop:4}}>{isRushing?"Where the offense runs":isReceiver?"Where the offense throws":"Where the offense passes"} · {data?.meta?.season||"2026"} season</div>
      </div>
      <div style={{flexShrink:0,textAlign:"right"}}>
        <div style={{fontSize:10,color:muted,fontWeight:800}}>TEAM</div>
        <div style={{fontSize:13,fontWeight:950,color:"#EDF4FF"}}>{team||"—"}</div>
        <div style={{fontSize:10,color:muted}}>{player?.position||"—"}</div>
      </div>
    </div>
    <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:7,marginTop:13}}>
      {[["TOTAL "+(isReceiver?"TARGETS":active==="passing"?"ATTEMPTS":"CARRIES"),total],["GAMES",games.length],["PER GAME",perGame.toFixed(1)]].map(([label,value])=><div key={label} style={{background:"linear-gradient(145deg,#202D3A,#17222E)",border:"1px solid rgba(148,163,184,.18)",borderRadius:10,padding:"11px 9px",minWidth:0}}>
        <div style={{fontSize:9,fontWeight:850,letterSpacing:".08em",color:muted}}>{label}</div>
        <div style={{fontSize:21,fontWeight:950,color:white,marginTop:3}}>{value}</div>
      </div>)}
    </div>
    <div style={{marginTop:9,padding:"9px 10px",borderRadius:8,background:"#1B2633",borderLeft:"3px solid "+orange,fontSize:11,lineHeight:1.45,color:"#EDF4FF"}}>
      {isReceiver?"Counts are TARGETS (throws toward this player), not catches. Every pass thrown toward the player is counted, whether caught or incomplete.":"Recorded "+active+" locations from the offense's perspective."}
    </div>
    <div role="tablist" aria-label="Field zone analysis" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:4,background:"#0F1721",borderRadius:10,padding:4,marginTop:13}}>
      <button type="button" role="tab" aria-selected={tab==="field"} onClick={()=>setTab("field")} style={{border:0,borderRadius:7,padding:"10px 6px",background:tab==="field"?"#F97316":"transparent",color:"#EDF4FF",fontSize:11,fontWeight:950}}>FIELD ZONES</button>
      <button type="button" role="tab" aria-selected={tab==="defense"} onClick={()=>setTab("defense")} style={{border:0,borderRadius:7,padding:"10px 6px",background:tab==="defense"?"#F97316":"transparent",color:"#EDF4FF",fontSize:11,fontWeight:950}}>OPPONENT DEFENSE</button>
    </div>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,flexWrap:"wrap",marginTop:11}}>
      <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>{kinds.map(k=>btn(k,kindsLabel[k],active,setKind))}</div>
      <div style={{display:"flex",gap:5}}>{["Season","L20"].map(w=>btn(w,w,windowName,setWindowName))}</div>
    </div>
    {tab==="defense"&&<div style={{...panel,background:"#1B2633",padding:11,marginTop:11}}>
      <div style={{fontSize:10,fontWeight:900,letterSpacing:".12em",color:"#EDF4FF"}}>UPCOMING MATCHUP</div>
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
      {tab==="field"&&isRushing?<div style={{marginBottom:10,borderRadius:14,overflow:"hidden",background:"#111D28",border:"1px solid #344454",color:"#FFFFFF"}}>
        <div style={{padding:"14px 12px 10px",display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
          <div><div style={{fontSize:10,fontWeight:850,letterSpacing:".12em",color:"#FFFFFF"}}>RUSHING · FIELD MAP</div><div style={{fontSize:15,fontWeight:850,color:"#FFFFFF",marginTop:3}}>Run direction</div></div>
          <div style={{fontSize:10,fontWeight:800,color:"#FFFFFF",border:"1px solid #526273",borderRadius:20,padding:"5px 9px"}}>{total} carries</div>
        </div>
        <div style={{margin:"0 8px",borderRadius:10,overflow:"hidden",border:"1px solid #537467",background:"#123D30"}}>
          <svg viewBox="0 0 360 282" role="img" aria-label="Illustrative offensive formation and run directions. Arrow width represents recorded carries by gap, not actual player tracking." style={{display:"block",width:"100%",height:"auto"}}>
            <defs>
              <linearGradient id="rush-turf" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#194F3C"/><stop offset="100%" stopColor="#103528"/></linearGradient>
              <linearGradient id="rush-route" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stopColor="#F97316"/><stop offset="100%" stopColor="#FFDC91"/></linearGradient>
            </defs>
            <rect width="360" height="282" fill="url(#rush-turf)"/>
            {[0,1,2,3,4,5].map(i=><rect key={i} x="0" y={i*42} width="360" height="21" fill="rgba(255,255,255,.035)"/>)}
            {[38,80,122,164,206,248].map(y=><g key={y}><line x1="0" x2="360" y1={y} y2={y} stroke="#D5E9DE" strokeOpacity=".38" strokeWidth="1"/>{[65,295].map(x=><line key={x} x1={x-5} x2={x+5} y1={y+5} y2={y+5} stroke="#E3F3E8" strokeOpacity=".65" strokeWidth="1.5"/>)}</g>)}
            <rect x="0" y="0" width="360" height="23" fill="#10291F" fillOpacity=".8"/>
            <text x="180" y="15" fill="#FFFFFF" fontSize="9" fontWeight="800" textAnchor="middle" letterSpacing="1.4">ATTACKING END ZONE ↑</text>
            <line x1="0" x2="360" y1="206" y2="206" stroke="#E9F8F0" strokeWidth="2" strokeDasharray="5 3"/>
            <text x="8" y="199" fill="#FFFFFF" fontSize="8" fontWeight="800">LOS</text>
            {gapStripRows.map((row,i)=>{
              if(!row.count)return null;
              const maxCount=Math.max(1,...gapStripRows.map(r=>r.count));
              const v=row.count/maxCount, x=42+i*46, base=205;
              const tip= x+(i<2?-12:i>4?12:0), top=151-v*94;
              const width=2.5+v*5.5, head=5+v*3;
              const stroke=row.middle?"#B8C8D1":"#FFB85D";
              return <g key={row.key}>
                <path d={`M ${x} ${base} C ${x} ${base-24}, ${tip} ${top+25}, ${tip} ${top+head}`} fill="none" stroke="#071D16" strokeOpacity=".55" strokeWidth={width+3} strokeLinecap="round"/>
                <path d={`M ${x} ${base} C ${x} ${base-24}, ${tip} ${top+25}, ${tip} ${top+head}`} fill="none" stroke={stroke} strokeWidth={width} strokeLinecap="round" strokeDasharray={row.middle?"5 5":undefined}/>
                <path d={`M ${tip} ${top} L ${tip-head} ${top+head*1.7} L ${tip+head} ${top+head*1.7} Z`} fill={stroke} stroke="#10291F" strokeWidth=".8"/>
                <rect x={tip-13} y={top-19} width="26" height="15" rx="7" fill="#10291F" stroke={stroke} strokeWidth=".8"/>
                <text x={tip} y={top-8} textAnchor="middle" fill="#FFFFFF" fontSize="10" fontWeight="900">{row.count}</text>
              </g>;
            })}
            {[88,134,180,226,272].map((x,i)=><g key={x}><circle cx={x} cy="219" r="10" fill="#1B2835" stroke="#D8E6ED" strokeWidth="1.4"/><text x={x} y="222" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="800">{["LT","LG","C","RG","RT"][i]}</text></g>)}
            <circle cx="180" cy="244" r="9" fill="#1B2835" stroke="#D8E6ED" strokeWidth="1.3"/><text x="180" y="247" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="800">QB</text>
            <circle cx="180" cy="266" r="9" fill="#F97316" stroke="#FFE0AF" strokeWidth="1.3"/><text x="180" y="269" textAnchor="middle" fill="#FFFFFF" fontSize="8" fontWeight="900">RB</text>
          </svg>
        </div>
        <div style={{padding:"10px 12px 4px",display:"flex",gap:12,flexWrap:"wrap",fontSize:10,color:"#FFFFFF"}}>
          <span><span style={{color:"#FFB85D"}}>━➤</span> Recorded gap</span><span><span style={{color:"#B8C8D1"}}>┄➤</span> Unknown middle gap</span>
        </div>
        <div style={{padding:"4px 12px 10px",fontSize:11,lineHeight:1.45,color:"#FFFFFF"}}>Arrow width and length show carry volume, not yards gained or actual tracking. Formation is illustrative. MID* means middle, exact gap unknown.</div>
        <div style={{margin:"0 10px",borderTop:"1px solid #344454",paddingTop:9}}>
          <div style={{fontSize:10,fontWeight:850,letterSpacing:".1em",color:"#FFFFFF",marginBottom:5}}>GAP BREAKDOWN</div>
          {[...gapStripRows].sort((a,b)=>b.count-a.count).map(row=>{
            const share=fmtPct(row.count,total);
            const gradeColor=row.grade==="SOFT"?"#4ADE80":row.grade==="MED"?"#FBBF24":row.grade==="TOUGH"?"#F87171":"#B8C8D1";
            return <div key={row.key} style={{padding:"7px 2px",borderBottom:"1px solid #293745"}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:6,fontSize:12,color:"#FFFFFF"}}>
                <strong>{row.name}</strong><span style={{fontWeight:800,whiteSpace:"nowrap"}}>{row.count} <span style={{fontSize:10,fontWeight:600}}>({share}%)</span></span>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:8,marginTop:4}}>
                <div style={{height:4,background:"#293745",borderRadius:4,flex:1,overflow:"hidden"}}><div style={{height:"100%",width:share+"%",background:row.middle?"#B8C8D1":"#F97316",borderRadius:4}}/></div>
                <span style={{fontSize:10,fontWeight:800,color:gradeColor}}>{row.rank?"#"+row.rank+" "+row.grade:row.middle?"UNKNOWN GAP":"UNRANKED"}</span>
              </div>
            </div>;
          })}
        </div>
        <div style={{margin:10,padding:10,borderRadius:9,background:"#1D2B38",border:"1px solid #405164",fontSize:11,lineHeight:1.5,color:"#FFFFFF"}}>
          <strong>BEST EDGE</strong><div/>{bestGap?`${bestGap.name} · ${bestGap.count} carries · ${opponentAbbr||"Opponent"} #${bestGap.rank} ${bestGap.grade}`:"No verified Soft / Medium gap with recorded carries."}
        </div>
        <div style={{padding:"0 12px 10px",fontSize:10,color:"#FFFFFF"}}>{locatedCarries} located · {unlocatedCarries} untracked · {total} total</div>
      </div>:null}
      {!(tab==="field"&&isRushing)&&<div style={{border:"2px solid rgba(226,255,239,.72)",borderRadius:13,padding:7,background:"#102D25",overflow:"hidden",position:"relative",boxShadow:"0 12px 28px rgba(0,0,0,.32),inset 0 0 0 2px rgba(0,0,0,.18)"}}>
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,padding:"5px 5px 9px",color:"#EDF4FF"}}>
          <div style={{fontSize:10,fontWeight:1000,letterSpacing:".14em"}}>{isRushing?"OPPONENT RUN DEFENSE · CARRIES ALLOWED BY GAP":"OPPONENT DEFENSE · TARGET ZONES"}</div>
          <div style={{fontSize:9,fontWeight:900,color:"#EDF4FF"}}>{isRushing?"RUN DIRECTION / GAP":"RECEIVING DEPTH"}</div>
        </div>
        <div style={{borderRadius:8,overflow:"hidden",border:"1px solid rgba(255,255,255,.55)",background:"#17613F",boxShadow:"inset 0 0 26px rgba(0,0,0,.28)"}}>
          <div style={{height:34,display:"flex",alignItems:"center",justifyContent:"center",background:"linear-gradient(90deg,#303030,#454545,#303030)",borderBottom:"2px solid rgba(255,255,255,.85)",color:"#EDF4FF",fontSize:10,fontWeight:1000,letterSpacing:".2em",textShadow:"0 1px 4px #000"}}>{opponentAbbr||"OPPONENT"} END ZONE</div>
          <div style={{position:"relative",padding:"7px 5px",backgroundImage:"repeating-linear-gradient(90deg,rgba(255,255,255,.045) 0px,rgba(255,255,255,.045) 24px,rgba(0,0,0,.055) 24px,rgba(0,0,0,.055) 48px),repeating-linear-gradient(180deg,rgba(255,255,255,.11) 0px,rgba(255,255,255,.11) 1px,transparent 1px,transparent 25%),linear-gradient(90deg,#17613F,#1C7048 50%,#17613F)"}}>
            <div style={{display:"flex",justifyContent:"space-between",padding:"0 3px 7px 27px",fontSize:8,fontWeight:1000,letterSpacing:".12em",color:"#EDF4FF",textShadow:"0 1px 3px #052014"}}>
              <span>LEFT SIDELINE</span><span>HASH MARKS</span><span>RIGHT SIDELINE</span>
            </div>
            {zoneRows.map(([band,label,depth],i)=><div key={band} style={{position:"relative",display:"grid",gridTemplateColumns:"22px minmax(0,1fr)",gap:4,minHeight:91,borderTop:"1px solid rgba(255,255,255,.72)",borderBottom:i===3?"1px solid rgba(255,255,255,.72)":0,alignItems:"stretch"}}>
              <div style={{display:"flex",flexDirection:"column",justifyContent:"space-between",alignItems:"center",padding:"5px 0",color:"#EDF4FF",fontSize:9,fontWeight:1000,textShadow:"0 1px 3px #052014"}}>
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
                      <div style={{fontSize:24,lineHeight:1,fontWeight:1000,marginTop:5,color:"#EDF4FF",textShadow:"0 2px 5px rgba(0,0,0,.5)"}}>{n}</div>
                      <div style={{fontSize:9,fontWeight:950,color:"#EDF4FF",marginTop:4}}>{share}%</div>
                      {isTop&&<div style={{fontSize:7,fontWeight:1000,color:"#EDF4FF",marginTop:3,letterSpacing:".03em"}}>★ TOP ZONE</div>}
                      <div style={{position:"absolute",left:6,right:6,bottom:3,height:3,borderRadius:4,background:"rgba(255,255,255,.2)",overflow:"hidden"}}><div style={{height:"100%",width:share+"%",background:isTop?"#EDF4FF":intensity>=.34?"#86EFAC":"#9AACC2",borderRadius:4}}/></div>
                    </>}
                  </div>;
                })}
              </div>
              <div style={{position:"absolute",left:25,right:4,top:"50%",borderTop:"1px dashed rgba(255,255,255,.23)",pointerEvents:"none"}}/>
            </div>)}
          </div>
          <div style={{height:34,display:"flex",alignItems:"center",justifyContent:"center",background:"linear-gradient(90deg,#8B3C12,#B45309,#8B3C12)",borderTop:"2px solid rgba(255,255,255,.85)",color:"#EDF4FF",fontSize:10,fontWeight:1000,letterSpacing:".2em",textShadow:"0 1px 4px #000"}}>{team||"OFFENSE"} END ZONE</div>
          {isRushing&&unlocatedCarries>0&&<div style={{marginTop:7,padding:"7px 10px",borderRadius:7,background:"rgba(148,163,184,.12)",border:"1px dashed rgba(203,213,225,.35)",fontSize:9,fontWeight:900,letterSpacing:".06em",color:"#EDF4FF",textAlign:"center"}}>UNTRACKED LOCATION · {unlocatedCarries} {unlocatedCarries===1?"CARRY":"CARRIES"} · INCLUDED IN TOTAL</div>}
        </div>
        <div style={{display:"flex",justifyContent:"space-between",gap:8,marginTop:8,padding:"0 3px",color:"#EDF4FF",fontSize:9,fontWeight:900}}>
          <span>← LEFT</span><span>RIGHT →</span>
        </div>
      </div>
      }\n      {tab==="defense"?<div style={{marginTop:10,padding:11,borderRadius:9,background:"#1B2633",border:"1px solid #354253"}}>
        <div style={{fontSize:10,fontWeight:950,letterSpacing:".1em",color:"#EDF4FF"}}>MATCHUP TAKEAWAY</div>
        <div style={{fontSize:12,lineHeight:1.5,color:"#EDF4FF",marginTop:5}}>{zoneDvpPending?`Opponent ${isRushing?"rushing":"WR"} zone grades remain pending until all displayed zones have verified ranks and at least eight games of sample.`:`Tiles show verified opponent ${isRushing?"rushing yards per carry":"WR target-volume"} ranks: #1–10 Tough, #11–21 Medium, #22–32 Soft. Player ${isRushing?"carry":"target"} counts remain usage context only.`}</div>
      </div>:<div style={{display:"flex",gap:12,flexWrap:"wrap",fontSize:10,marginTop:9,color:muted}}>
        {[["#245B48","HEAVY"],["#6A5B25","MODERATE"],["#633B3B","LOW"]].map(([c,label])=><span key={label} style={{display:"inline-flex",alignItems:"center",gap:5}}><i style={{width:9,height:9,borderRadius:2,background:c,display:"inline-block"}}/>{label}</span>)}
        <span>Relative frequency · not field coordinates</span>
      </div>}
      <div style={{fontSize:10,color:"#FFFFFF",lineHeight:1.45,marginTop:9,padding:"8px 10px",borderRadius:8,background:"rgba(255,255,255,.07)",border:"1px solid rgba(255,255,255,.14)"}}><b>LOS = Line of Scrimmage.</b> The imaginary line where the ball is placed before the play starts. “BEHIND LOS” means the play happened behind that line.</div>
      <div style={{fontSize:9,color:"#EDF4FF",lineHeight:1.45,marginTop:8}}>Source: nflverse player play-location feed · Updated {data?.meta?.updatedAt?new Date(data.meta.updatedAt).toLocaleDateString("en-CA"):"—"}. Zone counts are grouped by recorded field depth and horizontal lane.</div>
    </>}
  </section>;
}
