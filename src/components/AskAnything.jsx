import React,{useMemo,useState} from "react";
import {MessageCircle,Send,ArrowUpRight,Sparkles,BarChart3} from "lucide-react";
import {dvpTier,normalizeDvpTeam} from "../lib/dvpCalculator.js";
const num=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:Number(v);
const pct=v=>v===null?"—":Math.round(v)+"%";
const implied=o=>o<0?Math.abs(o)/(Math.abs(o)+100)*100:100/(o+100)*100;
const fmtOdds=o=>o>0?"+"+o:String(o);
const markets=[
 {key:"points",label:"Points",aliases:["points","pts","scoring"],field:"points",provider:["player_points","player_points_alternate"]},
 {key:"rebounds",label:"Rebounds",aliases:["rebounds","reb","boards"],field:"rebounds",provider:["player_rebounds","player_rebounds_alternate"]},
 {key:"assists",label:"Assists",aliases:["assists","ast","dimes"],field:"assists",provider:["player_assists","player_assists_alternate"]},
 {key:"threes",label:"3-pointers made",aliases:["threes","3pm","three pointers","3 pointers"],field:"threes",provider:["player_threes","player_threes_alternate"]},
 {key:"steals",label:"Steals",aliases:["steals","stl"],field:"steals",provider:["player_steals","player_steals_alternate"]},
 {key:"blocks",label:"Blocks",aliases:["blocks","blk"],field:"blocks",provider:["player_blocks","player_blocks_alternate"]}
];

function summarize(games,field,line,side,count){
 const sample=games.slice(0,count).map(g=>num(g[field])).filter(v=>v!==null);
 const decided=sample.filter(v=>v!==line),hits=decided.filter(v=>side==="under"?v<line:v>line).length;
 return {hits,total:decided.length,pct:decided.length?hits/decided.length*100:null,avg:sample.length?sample.reduce((a,b)=>a+b,0)/sample.length:null};
}
export default function AskAnything({roster=[],season=[],odds,positionDefenseRows=[],playerPositions={},games=[],injuries=[],onSelectPlayer}){
 const [league,setLeague]=useState("NBA"),[question,setQuestion]=useState(""),[messages,setMessages]=useState([]),[chartRange,setChartRange]=useState("L10"),[analysis,setAnalysis]=useState(null);
 const seasonByName=useMemo(()=>new Map(season.map(p=>[String(p.player||p.name||"").toLowerCase(),p])),[season]);
 const runQuestion=raw=>{
  const q=String(raw||"").trim();if(!q)return;
  const userMessage={role:"user",text:q};
  if(league!=="NBA"){setMessages(old=>[...old,userMessage,{role:"assistant",text:league+" prop data is not connected yet. I won't invent player logs, defensive ranks, odds or recommendations. NBA is the only currently connected league in this workspace."}]);setQuestion("");setAnalysis(null);return;}
  const normalized=q.toLowerCase();
  const found=[...roster].sort((a,b)=>String(b.name||"").length-String(a.name||"").length).find(p=>p.name&&normalized.includes(p.name.toLowerCase()));
  if(!found){setMessages(old=>[...old,userMessage,{role:"assistant",text:"I couldn't match a player name in the current NBA roster. Try a full name, for example: “Should I take Jayson Tatum over 25.5 points?”"}]);setQuestion("");return;}
  const player=seasonByName.get(String(found.name).toLowerCase());
  if(!player){setMessages(old=>[...old,userMessage,{role:"assistant",text:"I found "+found.name+" on the roster, but there is no matching verified game-log profile in the current feed."}]);setQuestion("");return;}
  const market=markets.find(m=>m.aliases.some(a=>normalized.includes(a)))||markets[0];
  const lineMatch=normalized.match(/\b(?:over|under|o|u)\s*(\d+(?:\.\d+)?)/i)||normalized.match(/\b(\d+\.\d+)\s*(?:points|pts|rebounds|reb|assists|ast|threes|3pm)/i);
  const line=lineMatch?Number(lineMatch[1]):null,side=/\bunder\b|\bu\s*\d/.test(normalized)?"under":"over";
  const matchup=games.map(g=>({teams:g.competitions?.[0]?.competitors||[]})).find(x=>x.teams.some(t=>String(t.team?.displayName||t.team?.name||t.team||"").toLowerCase()===String(found.team).toLowerCase()));
  const opponent=matchup?.teams.map(t=>t.team?.displayName||t.team?.name||t.team).find(t=>String(t).toLowerCase()!==String(found.team).toLowerCase())||"";
  const logs=(player.games||[]).filter(g=>num(g[market.field])!==null);
  const quotes=(odds?.events||[]).flatMap(e=>(e.outcomes||[]).filter(o=>String(o.player||"").toLowerCase()===String(player.player||found.name).toLowerCase()&&market.provider.includes(o.provider_market||o.market)).map(o=>({...o,matchup:(e.away_team||"")+" @ "+(e.home_team||"")})));
  const quote=quotes.filter(x=>num(x.line)!==null&&num(x.odds)!==null).sort((a,b)=>line===null?0:Math.abs(Number(a.line)-line)-Math.abs(Number(b.line)-line))[0]||null;
  const actualLine=line??num(quote?.line),price=num(quote?.odds);
  const pos=playerPositions[String(player.player_id)]||playerPositions[String(found.id)]||{},posOk=Number(pos.position_games_last5||0)>=3;
  const dvp=posOk?positionDefenseRows.find(r=>normalizeDvpTeam(r.team)===normalizeDvpTeam(opponent)&&String(r.position||"").toUpperCase()===String(pos.position||"").toUpperCase()):null;
  const stat=market.key==="threes"?"points":market.key,rank=num(dvp?.[stat+"_allowed_rank_l10"]),rankCount=num(dvp?.[stat+"_allowed_rank_count_l10"]),tier=dvpTier(rank,rankCount);
  const l10=actualLine===null?null:summarize(logs,market.field,actualLine,side,10),l5=actualLine===null?null:summarize(logs,market.field,actualLine,side,5),l3=actualLine===null?null:summarize(logs,market.field,actualLine,side,3);
  const breakEven=price===null?null:implied(price),edge=l10?.pct!=null&&breakEven!==null?l10.pct-breakEven:null,avg=l10?.avg;
  const enough=(l10?.total??0)>=5&&logs.length>=8;
  const play=!!(enough&&l10?.pct!=null&&edge!==null&&edge>=5&&avg!==null&&(side==="over"?avg>actualLine:avg<actualLine)&&tier==="soft");
  const lean=!!(enough&&l10?.pct!=null&&edge!==null&&edge>=0&&avg!==null&&(side==="over"?avg>actualLine:avg<actualLine));
  const verdict=play?"PLAY":lean?"LEAN":"PASS";
  const injury=(injuries||[]).flatMap(t=>t.injuries||[]).find(i=>String(i.athlete?.displayName||"").toLowerCase()===String(found.name).toLowerCase())||null;
  const result={player:player.player||found.name,team:found.team,opponent,market,line:actualLine,side,price,breakEven,edge,l10,l5,l3,avg,tier,rank,rankCount,verdict,logs:logs.slice(0,10),injury};
  setAnalysis(result);setChartRange("L10");
  const answer=actualLine===null?"I found "+result.player+", but no line was supplied and no matching FanDuel quote was available. Add a line so I can grade the prop.":verdict==="PLAY"?"The evidence supports a PLAY at this line and price: recent hit rate clears break-even by at least five points, the recent average is on the right side of the line, and the opponent has a fully qualified soft DvP rank.":verdict==="LEAN"?"This is a LEAN, not a strong play. Recent production and price show some support, but the full matchup/evidence gate is not cleared.":"PASS for now. The available evidence does not clear every required check. A missing or incomplete 30-team DvP rank receives no soft-spot credit.";
  setMessages(old=>[...old,userMessage,{role:"assistant",text:answer}]);setQuestion("");
 };
 const chartRows=analysis?analysis.logs.slice(0,chartRange==="L3"?3:chartRange==="L5"?5:10).slice().reverse():[];
 const chartMax=Math.max(1,analysis?.line||0,...chartRows.map(g=>num(g[analysis.market.field])||0));
 const quickPrompts=roster.slice(0,3).map(p=>"Analyze "+p.name+" points prop");
 return <div className="sp-ask-page">
  <div className="sp-ask-title"><div><span className="eyebrow">SMARTPROPS INTELLIGENCE</span><h2>Ask Anything</h2><p>Ask a prop question in plain English. Get the verdict and the evidence together.</p></div><span className="sp-ask-status"><i/> LIVE NBA DATA</span></div>
  <div className="sp-league-switch">{["NFL","NBA","NHL","MLB"].map(x=><button key={x} className={league===x?"active":""} onClick={()=>{setLeague(x);setAnalysis(null);}}>{x}</button>)}</div>
  <div className="sp-ask-layout">
   <section className="sp-ask-chat">
    <div className="sp-ask-chat-head"><div className="sp-ask-avatar"><Sparkles size={17}/></div><div><b>SmartProps AI</b><small>{league} · Ask your prop question</small></div><span className="sp-ask-online">ONLINE</span></div>
    <div className="sp-ask-messages">
     {!messages.length&&<div className="sp-ask-welcome"><div className="sp-ask-welcome-icon"><MessageCircle size={22}/></div><h3>What are we researching?</h3><p>Ask about a player, prop line, matchup or price. I’ll check the available data and show what passes—and what doesn’t.</p><div className="sp-ask-chips">{quickPrompts.map(c=><button key={c} onClick={()=>runQuestion(c)}>{c}<ArrowUpRight size={12}/></button>)}</div></div>}
     {messages.map((m,i)=><div className={"sp-chat-message "+m.role} key={i}><span className="sp-chat-label">{m.role==="user"?"YOU":"SMARTPROPS AI"}</span><p>{m.text}</p></div>)}
    </div>
    <form className="sp-ask-input" onSubmit={e=>{e.preventDefault();runQuestion(question);}}><input value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Ask about a player, line or matchup…"/><button type="submit" disabled={!question.trim()} aria-label="Send question"><Send size={16}/></button></form>
   </section>
   <section className="sp-ask-result">
    {!analysis?<div className="sp-ask-empty"><BarChart3 size={25}/><b>Your prop breakdown appears here</b><span>Ask a question or choose a quick prompt to generate the matchup card, metrics and game-log chart.</span></div>:<>
     <div className="sp-prop-card-head"><div><span className="eyebrow">{analysis.team} {analysis.opponent?"VS "+analysis.opponent:""} · {analysis.market.label.toUpperCase()}</span><h3>{analysis.player}</h3><p>{analysis.side.toUpperCase()} {analysis.line??"LINE NEEDED"} {analysis.market.label.toUpperCase()} {analysis.price!==null?"· FD "+fmtOdds(analysis.price):"· PRICE UNAVAILABLE"}</p></div><span className={"sp-prop-verdict "+analysis.verdict.toLowerCase()}>{analysis.verdict}</span></div>
     <div className="sp-prop-metrics"><div><small>DEF VS POS</small><b>{analysis.tier==="unranked"?"PENDING":analysis.rank+"/30"}</b><span>{analysis.tier==="unranked"?(analysis.rankCount??0)+"/30 teams":analysis.tier.toUpperCase()}</span></div><div><small>EDGE</small><b>{analysis.edge===null?"—":(analysis.edge>0?"+":"")+analysis.edge.toFixed(1)+"%"}</b><span>vs break-even</span></div><div><small>PROB</small><b>{pct(analysis.l10?.pct??null)}</b><span>Historical L10 hit rate</span></div></div>
     <div className="sp-prop-chart"><div className="sp-prop-chart-head"><div><b>GAME LOG</b><span>Results vs {analysis.line??"your line"}</span></div><div className="sp-prop-range">{["L10","L5","L3"].map(x=><button key={x} className={chartRange===x?"active":""} onClick={()=>setChartRange(x)}>{x}</button>)}</div></div>
      {chartRows.length?<div className="sp-prop-bars">{analysis.line!==null&&<div className="sp-prop-threshold" style={{bottom:Math.min(100,analysis.line/chartMax*100)+"%"}}><span>LINE {analysis.line}</span></div>}{chartRows.map((g,i)=>{const v=num(g[analysis.market.field]),height=Math.max(5,Math.min(100,(v/chartMax)*100)),win=analysis.line!==null&&(analysis.side==="under"?v<analysis.line:v>analysis.line);return <div className="sp-prop-bar-col" key={g.game_id||g.date||i}><span>{v??"—"}</span><div className={"sp-prop-bar "+(analysis.line===null?"unknown":win?"hit":"miss")} style={{height:height+"%"}}/><small>{g.opponent||"—"}</small></div>;})}</div>:<div className="sp-ask-empty compact">No verified game-log values to chart.</div>}
      <div className="sp-prop-line-key"><i/> Line {analysis.line??"—"} <span>Green = hit · Red = miss</span></div>
     </div>
     <div className="sp-prop-details"><div><b>Trend</b><span>L10 {analysis.l10?analysis.l10.hits+"/"+analysis.l10.total+" ("+pct(analysis.l10.pct)+")":"—"} · L5 {analysis.l5?analysis.l5.hits+"/"+analysis.l5.total:"—"} · L3 {analysis.l3?analysis.l3.hits+"/"+analysis.l3.total:"—"}</span></div><div><b>Price</b><span>{analysis.price===null?"FanDuel odds unavailable":"Implied break-even "+analysis.breakEven.toFixed(1)+"% at "+fmtOdds(analysis.price)}</span></div><div><b>Defense</b><span>{analysis.tier==="unranked"?"No full 30-team rank; no soft-spot credit.":"Opponent rank #"+analysis.rank+"/30 is "+analysis.tier+"."}</span></div>{analysis.injury&&<div><b>Availability</b><span>{analysis.injury.status} · {analysis.injury.shortComment||analysis.injury.longComment||""}</span></div>}</div>
     <button className="sp-ask-open-profile" onClick={()=>onSelectPlayer?.(analysis.player)}>Open player research <ArrowUpRight size={13}/></button>
    </>}
   </section>
  </div>
  <p className="sp-ask-footnote">Historical hit rate is descriptive, not a true predictive probability. Implied break-even uses American odds. DvP is labeled soft only with a complete qualified 30-team rank. NFL, NHL and MLB data are not yet connected.</p>
 </div>;
}
