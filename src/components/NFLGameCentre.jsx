import React from "react";
import { CalendarDays, CloudSun, Users, Mail } from "lucide-react";
import NFLTeamSoftSpots from "./NFLTeamSoftSpots.jsx";
import "./nfl-game-centre.css";

const logo=t=>t?.abbreviation ? "https://a.espncdn.com/i/teamlogos/nfl/500/"+t.abbreviation.toLowerCase()+".png" : "";
const num=v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v))?Number(v):null;
const fmt=v=>num(v)===null?"—":String(Number(Number(v).toFixed(1)));
const hits=(a,l)=>a.length?Math.round(a.filter(v=>v>l).length/a.length*100):null;
const date=v=>v?new Date(v).toLocaleDateString("en-CA",{timeZone:"America/Toronto",weekday:"short",month:"short",day:"numeric"}):"";
const time=v=>v?new Date(v).toLocaleTimeString("en-CA",{timeZone:"America/Toronto",hour:"numeric",minute:"2-digit"})+" ET":"Time TBA";
const colors={BAL:"#241773",CIN:"#FB4F14",BUF:"#00338D",KC:"#E31837",DET:"#0076B6",PHI:"#004C54",SF:"#AA0000",GB:"#203731",DAL:"#003594",CHI:"#0B162A",NYJ:"#125740",NE:"#002244",MIA:"#008E97",PIT:"#8B6500",CLE:"#311D00",HOU:"#03202F",IND:"#002C5F",JAX:"#006778",LAC:"#0080C6",LAR:"#003594",LV:"#555",DEN:"#FB4F14",MIN:"#4F2683",ATL:"#A71930",CAR:"#0085CA",NO:"#876A35",TB:"#D50A0A",TEN:"#0C2340",ARI:"#97233F",SEA:"#002244",NYG:"#0B2265",WAS:"#5A1414"};
const initials=n=>String(n||"").trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();
function Logo({team}){return logo(team)?<img className="fg-logo" src={logo(team)} alt="" />:null}
function Card({row,open}){
 const line=num(row.fanDuelLine?.line), odds=num(row.fanDuelLine?.odds);
 const values=(row.recentGameValues||[]).map(num).filter(v=>v!==null);
 const recent=values.slice(0,5).reverse(), max=Math.max(1,line||0,...recent)*1.05;
 const rank=row.defenseRank, tier=rank>=21?"soft":rank>=11?"neutral":"tough";
 const pct5=hits(values.slice(0,5),line),pct10=hits(values.slice(0,10),line),season=hits(values,line);
 const hitLabel=(n,p)=>{const sample=values.slice(0,n);return p===null?"":`${p}% (${sample.filter(v=>v>line).length}/${sample.length} L${n})`;};
 const rb=["RB","FB"].includes(row.position);
 return <article className="fg-prop">
  <div className="fg-player"><div className="fg-avatar">{initials(row.player)}{row.playerId && <img alt="" src={`https://a.espncdn.com/i/headshots/nfl/players/full/${encodeURIComponent(row.playerId)}.png`} onError={e=>{e.currentTarget.style.display="none"}}/>}</div>
  <div className="fg-identity"><strong>{row.player}</strong><small>{rb?"RB":row.position} · <b style={{color:colors[row.team]||"#334155"}}>{row.team}</b> vs {row.opponent}</small><span className={"fg-dvp "+tier}>DvP #{rank}/32 · {tier==="soft"?"SOFT MATCHUP (A-)":tier==="neutral"?"MODERATE (B)":"TOUGH"}</span></div>
  <span className="fg-market">{row.market}</span></div>
  <div className="fg-performance"><div className="fg-performance-copy">  <div className="fg-line">OVER {fmt(line)} <small>{odds>0?"+":""}{odds} FanDuel</small></div>
  <div className="fg-hits">{[[pct5,hitLabel(5,pct5)],[pct10,hitLabel(10,pct10)],[season,season===null?"":`${season}% Season`]].map(([p,label])=>p!==null&&<span key={label} className={p>=60?"good":""}>{label}</span>)}</div>
</div>  {recent.length>0&&<div className="fg-chart" role="img" aria-label={"Recent games: "+recent.join(", ")+". Line "+line}>
   <div className="fg-plot"><div className="fg-threshold" style={{bottom:(line/max*100)+"%"}}/><span className="fg-threshold-label" style={{bottom:(line/max*100)+"%"}}>LINE {fmt(line)}</span>
   {recent.map((v,i)=><div className="fg-column" key={i}><div className={"fg-bar "+(v>line?"hit":"miss")} style={{height:Math.max(2,v/max*100)+"%"}} /></div>)}</div>
   <div className="fg-values">{recent.map((v,i)=><span key={i}>{fmt(v)}</span>)}</div>
  </div>}
</div>
  <div className="fg-usage">{rb?<>{num(row.l3Share)!==null&&<span>{fmt(row.l3Share)}% Touch Share</span>}{num(row.touchesPerGame)!==null&&<span>{fmt(row.touchesPerGame)} Touches/G</span>}{num(row.carriesPerGame)!==null&&<span>{fmt(row.carriesPerGame)} Rush/G</span>}</>:<>{num(row.l3Share)!==null&&<span>{fmt(row.l3Share)}% Target Share</span>}{num(row.targetsPerGame)!==null&&<span>{fmt(row.targetsPerGame)} Tgts/G</span>}{num(row.receptionsPerGame)!==null&&<span>{fmt(row.receptionsPerGame)} Rec/G</span>}</>}</div>
  <button className="fg-analyze" onClick={open}>→ Tap to Analyze This Play</button>
 </article>
}
// Older snapshots lack week metadata. Use the first regular-season game as the Thursday week anchor.
function gameWeek(game, data) {
 const explicit = game?.week ?? data?.meta?.week ?? data?.week;
 if (Number(explicit) > 0) return Number(explicit);
 const dates = (data?.slateGames || []).map(g => Date.parse(g.date)).filter(Number.isFinite);
 const current = Date.parse(game?.date);
 if (!dates.length || !Number.isFinite(current)) return null;
 const day = 86400000, first = Math.min(...dates);
 const torontoDay = t => {
   const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Toronto", year:"numeric", month:"numeric", day:"numeric"}).formatToParts(new Date(t));
   const get = type => Number(parts.find(p => p.type === type)?.value);
   return Date.UTC(get("year"), get("month")-1, get("day"));
 };
 const start = torontoDay(first);
 const thursday = start - ((new Date(start).getUTCDay()+3)%7)*day;
 const week = Math.floor((torontoDay(current)-thursday)/(7*day))+1;
 return week >= 1 && week <= 18 ? week : null;
}
export default function NFLGameCentre({data,injuryData,groups,game,filter,setFilter,selectedId,setSelectedId,teamView,setTeamView,rows,weather,stadiums,pricedOnly,setPricedOnly,openProfile,openTeam}){
 const [softFilter,setSoftFilter]=React.useState("all");
 const away=game?.awayTeam||{},home=game?.homeTeam||{},m=game?.odds||null;
 const implied=side=>num(m?.total)!==null&&num(m?.awaySpread)!==null?(Number(m.total)+(side==="away"?-Number(m.awaySpread):Number(m.awaySpread)))/2:null;
 const w=game?weather[String(game.id)]:null,stad=stadiums[game?.venue];
 const week=gameWeek(game,data);
 const options=[["Both","Both Teams"],[away.abbreviation||"Away",(away.name||"Away").split(" ").pop()+" ("+(away.abbreviation||"AWAY")+")"],[home.abbreviation||"Home",(home.name||"Home").split(" ").pop()+" ("+(home.abbreviation||"HOME")+")"],["Intel","Matchup Intel"]];
 return <section className="fg-centre">
  <div className="fg-heading"><span className="fg-heading-icon">🏈</span><strong>NFL Game Centre</strong>{week!=null&&<span>WEEK {week}</span>}</div>
  <div className="fg-tabs">{[["Today","Today"],["Next","Upcoming"]].map(([k,l])=><button key={k} className={filter===k?"active":""} onClick={()=>setFilter(k)}><CalendarDays size={13}/>{l}</button>)}</div>
  {groups.filter(g=>filter!=="Today"||g.games.length>1).map(g=><div className="fg-group" key={g.label}><div className="fg-date">{g.label}</div><div className="fg-games">{g.games.map(x=><button key={x.id} className={String(x.id)===String(selectedId)?"active":""} onClick={()=>{setSelectedId(String(x.id));setTeamView("Both")}}><Logo team={x.awayTeam}/>{x.awayTeam?.abbreviation} @ <Logo team={x.homeTeam}/>{x.homeTeam?.abbreviation}</button>)}</div></div>)}
  {!game?<p className="fg-empty">No {filter==="Today"?"games today":"upcoming games"} in the current schedule.</p>:<>
  <div className="fg-info"><div className="fg-info-logos"><Logo team={away}/><span>@</span><Logo team={home}/></div><div><b>{time(game.date)} · {date(game.date)}{game.venue?" · "+game.venue:""}{game.broadcast?.length?<> · <em>{game.broadcast.join(", ")}</em></>:""}</b><small>{stad?.roof||"Roof unavailable"}{w&&!w.error&&num(w.temperature)!==null?" · "+Math.round(w.temperature)+"°C":""}{w&&!w.error&&num(w.wind)!==null?" · "+Math.round(w.wind/1.609344)+" mph":""}{w&&!w.error&&num(w.precipChance)!==null?" · "+Math.round(w.precipChance)+"% rain":""}</small></div></div>
  <div className="fg-match">
   <div className="fg-versus">{[[away,"Away"],[home,"Home"]].map(([t,side],i)=><React.Fragment key={side}>{i===1&&<span className="fg-at">@</span>}<button className="fg-team" onClick={()=>openTeam(t)}><Logo team={t}/><small>{t.location||""}</small><strong style={{color:colors[t.abbreviation]||"#172638"}}>{t.name||t.abbreviation}</strong><small>{side}</small></button></React.Fragment>)}</div>
   <div className="fg-odds"><div className="fg-odds-head"><span>TEAM</span><span>SPREAD</span><span>ML</span><span>TOTAL</span><span>IMPLIED</span></div>
   {[[away,true],[home,false]].map(([t,a])=><div className="fg-odds-row" key={a?"a":"h"}><b style={{color:colors[t.abbreviation]||"#172638"}}>{t.abbreviation}</b><span>{(a?m?.awaySpread:m?.homeSpread)??"—"}{(a?m?.awaySpreadOdds:m?.homeSpreadOdds)!=null?" ("+(a?m?.awaySpreadOdds:m?.homeSpreadOdds)+")":""}</span><span>{(a?m?.awayMoneyline:m?.homeMoneyline)??"—"}</span><span>{num(m?.total)!==null?(a?"O ":"U ")+m.total:"—"}</span><b>{fmt(implied(a?"away":"home"))}{implied(a?"away":"home")!==null?" PTS":""}</b></div>)}</div>
  </div>
  <div className="fg-tabs fg-team-tabs">{options.map(([k,l])=><button key={k} className={teamView===k?"active":""} onClick={()=>setTeamView(k)}>{k==="Both"?<Users size={12}/>:k==="Intel"?<Mail size={12}/>:<Logo team={k===away.abbreviation?away:home}/>}{l}</button>)}</div>

  <div className="fg-section-title"><strong>PRIMARY OPPORTUNITIES · BEST VALUE PROPS</strong><label><span>Verified FanDuel Lines Only</span><input type="checkbox" checked={pricedOnly} onChange={e=>setPricedOnly(e.target.checked)}/></label></div>

  {teamView==="Intel"?<div className="fg-intel">{[[away,home],[home,away]].map(([t,o])=><div key={t.id}><b>{t.abbreviation} defensive matchup</b><NFLTeamSoftSpots team={t} opponent={o} data={data} injuryData={injuryData}/></div>)}</div>:
   <div className="fg-props">{rows.filter(r=>(teamView==="Both"||r.team===teamView) && (softFilter==="all" || (softFilter==="bal-te"&&r.team==="BAL"&&r.position==="TE") || (softFilter==="cin-wr"&&r.team==="CIN"&&r.position==="WR") || (softFilter==="qb"&&r.position==="QB") || (softFilter==="rb"&&["RB","FB"].includes(r.position)))).map(r=><Card key={r.playerId+"-"+r.marketKey} row={r} open={()=>openProfile(r,r.team===(away.abbreviation||away.name)?away:home)}/>)}
   {!rows.some(r=>(teamView==="Both"||r.team===teamView) && (softFilter==="all" || (softFilter==="bal-te"&&r.team==="BAL"&&r.position==="TE") || (softFilter==="cin-wr"&&r.team==="CIN"&&r.position==="WR") || (softFilter==="qb"&&r.position==="QB") || (softFilter==="rb"&&["RB","FB"].includes(r.position))))&&<p className="fg-empty">No eligible picks match this soft-spot filter.</p>}</div>}
  </>}
  <section className="fg-dvp-summary" aria-label="DVP and soft spots summary">
   <div className="fg-dvp-heading"><span>DVP &amp; SOFT SPOTS SUMMARY</span><small>BALTIMORE @ CINCINNATI</small></div>
   <div className="fg-dvp-team">
    <div className="fg-dvp-team-heading"><b>BALTIMORE RAVENS</b><span>OFFENSE vs CINCINNATI DEFENSE</span></div>
    <div className="fg-dvp-grid">
     <article><b>TEs vs CIN</b><strong className="fg-dvp-rank">#1 SOFT SPOT</strong><p>Cincinnati allows 73.8 receiving yards per game to tight ends — the most in the NFL.</p><small>Play angle: Isaiah Likely / Mark Andrews Over receiving yards or receptions.</small></article>
     <article><b>QB passing vs CIN</b><strong className="fg-dvp-rank">PASSING EDGE</strong><p>Cincinnati allows 246 passing yards per game, creating a favorable passing-yard matchup.</p><small>Play angle: Baltimore quarterback passing yards Over.</small></article>
     <article><b>RBs vs CIN</b><strong className="fg-dvp-tough">TOUGH MATCHUP</strong><p>Cincinnati allows 89 rushing yards per game.</p><small>Play angle: Be cautious with Baltimore running-back rushing-yard Overs.</small></article>
    </div>
   </div>
   <div className="fg-dvp-team">
    <div className="fg-dvp-team-heading"><b>CINCINNATI BENGALS</b><span>OFFENSE vs BALTIMORE DEFENSE</span></div>
    <div className="fg-dvp-grid">
     <article><b>WRs vs BAL</b><strong className="fg-dvp-rank">SOFT SPOT</strong><p>Baltimore allows 162 receiving yards per game to wide receivers, 7th-most in the NFL.</p><small>Play angle: Tee Higgins / Ja’Marr Chase Over receiving yards.</small></article>
     <article><b>QB passing vs BAL</b><strong className="fg-dvp-rank">PASSING EDGE</strong><p>Baltimore allows 244 passing yards per game, among the league’s most generous pass defenses.</p><small>Play angle: Cincinnati quarterback passing yards Over.</small></article>
     <article><b>RBs vs BAL</b><strong className="fg-dvp-tough">TOUGH MATCHUP</strong><p>Baltimore allows 82 rushing yards per game.</p><small>Play angle: Be cautious with Cincinnati running-back rushing-yard Overs.</small></article>
    </div>
   </div>
   <div className="fg-dvp-filters" role="group" aria-label="Filter best value picks">
    {[["all","All Picks"],["bal-te","BAL TEs vs CIN"],["cin-wr","CIN WRs vs BAL"],["qb","QB Pass Funnel"],["rb","RB Caution"]].map(([key,label])=><button type="button" key={key} aria-pressed={softFilter===key} onClick={()=>setSoftFilter(key)}>{label}</button>)}
   </div>
  </section>>
 </section>
}
