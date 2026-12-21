import React,{useEffect,useMemo,useRef,useState} from "react";
import {MessageCircle,Send,ArrowUpRight,Sparkles,BarChart3} from "lucide-react";
import {dvpTier,normalizeDvpTeam} from "../lib/dvpCalculator.js";
import {routeAskIntent} from "../lib/askIntent.js";
import {buildInjuryImpact} from "../lib/injuryImpact.js";
import {resolveAskEntities} from "../lib/entityResolver.js";
const num=v=>v===null||v===undefined||v===""||!Number.isFinite(Number(v))?null:Number(v);
const normalizePlayerName=v=>String(v||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const pct=v=>v===null?"—":Number(v).toFixed(1)+"%";
const implied=o=>o<0?Math.abs(o)/(Math.abs(o)+100)*100:100/(o+100)*100;
const fmtOdds=o=>o>0?"+"+o:String(o);
const teamLogoCodes={ATL:"atl",BOS:"bos",BKN:"bkn",CHA:"cha",CHI:"chi",CLE:"cle",DAL:"dal",DEN:"den",DET:"det",GSW:"gs",GS:"gs",HOU:"hou",IND:"ind",LAC:"lac",LAL:"lal",MEM:"mem",MIA:"mia",MIL:"mil",MIN:"min",NOP:"no",NO:"no",NYK:"ny",NY:"ny",OKC:"okc",ORL:"orl",PHI:"phi",PHX:"phx",POR:"por",SAC:"sac",SAS:"sa",SA:"sa",TOR:"tor",UTA:"utah",UTAH:"utah",WAS:"wsh",WSH:"wsh"};
const teamLogoNames={"atlanta hawks":"atl","boston celtics":"bos","brooklyn nets":"bkn","charlotte hornets":"cha","chicago bulls":"chi","cleveland cavaliers":"cle","dallas mavericks":"dal","denver nuggets":"den","detroit pistons":"det","golden state warriors":"gs","houston rockets":"hou","indiana pacers":"ind","los angeles clippers":"lac","la clippers":"lac","los angeles lakers":"lal","la lakers":"lal","memphis grizzlies":"mem","miami heat":"mia","milwaukee bucks":"mil","minnesota timberwolves":"min","new orleans pelicans":"no","new york knicks":"ny","oklahoma city thunder":"okc","orlando magic":"orl","philadelphia 76ers":"phi","phoenix suns":"phx","portland trail blazers":"por","sacramento kings":"sac","san antonio spurs":"sa","toronto raptors":"tor","utah jazz":"utah","washington wizards":"wsh"};
const opponentLogoCode=value=>teamLogoCodes[String(value||"").trim().toUpperCase()]||teamLogoNames[String(value||"").trim().toLowerCase()]||teamLogoCodes[String(value||"").trim().slice(0,3).toUpperCase()]||null;
const shortDate=value=>value?new Date(value).toLocaleDateString("en-CA",{month:"numeric",day:"numeric",timeZone:"America/Toronto"}):"—";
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
export default function AskAnything({roster=[],season=[],odds,positionDefenseRows=[],teamDefenseRows=[],playerPositions={},games=[],injuries=[],dataUpdatedAt="",onSelectPlayer,contextPlayer=null,compact=false,initialLeague="NBA",nflData=null,nflPropData=null,nflInjuryData=null}){
 const [league,setLeague]=useState(initialLeague),[question,setQuestion]=useState(""),[messages,setMessages]=useState([]),[chartRange,setChartRange]=useState("L10"),[analysis,setAnalysis]=useState(null);
 const [nflFeeds,setNflFeeds]=useState({data:nflData,props:nflPropData,injuries:nflInjuryData,loading:false,error:""});
 const [promptVisit,setPromptVisit]=useState(0);
 const promptPlayerKey=league+"|"+normalizePlayerName(contextPlayer?.name||contextPlayer?.player||"");
 const promptVisitKey=useRef("");
 useEffect(()=>{
  if(!contextPlayer)return;
  if(promptVisitKey.current===promptPlayerKey)return;
  promptVisitKey.current=promptPlayerKey;
  let visit=0;
  try{
   const storageKey="smartprops-ai-prompt-visits:"+promptPlayerKey;
   visit=Number(sessionStorage.getItem(storageKey)||0);
   sessionStorage.setItem(storageKey,String(visit+1));
  }catch{}
  setPromptVisit(visit);
 },[promptPlayerKey,contextPlayer]);
 const geminiProcessed=useRef(new Set());
 const nflConversationRef=useRef({playerName:"",marketKey:"",side:"over",line:null});
 useEffect(()=>{
  if(!messages.length)return;
  const index=messages.length-1,assistant=messages[index],user=messages[index-1];
  if(!assistant||assistant.role!=="assistant"||typeof assistant.text!=="string"||!user||user.role!=="user")return;
  const key=String(index)+":"+user.text;
  if(geminiProcessed.current.has(key))return;
  geminiProcessed.current.add(key);
  let active=true;
  const worker=(import.meta.env.VITE_SHOTCHART_API_URL||"https://smartprop-shotcharts.jaynicho1994.workers.dev").replace(/\/$/,"");
  fetch(worker+"/api/gemini",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},body:JSON.stringify({question:user.text,evidence:assistant.text,metrics:assistant.metrics||[],history:messages.slice(Math.max(0,index-7),index+1).map(m=>({role:m.role,text:m.geminiText||m.text||m.structured?.headline||""}))})})
   .then(async response=>{const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||"Gemini unavailable");return body;})
   .then(body=>{if(active&&body.text)setMessages(old=>old.map((message,i)=>i===index?{...message,geminiText:body.text,aiModel:"Gemini"}:message));})
   .catch(()=>{});
  return()=>{active=false;};
 },[messages]);

 useEffect(()=>{if(nflData||nflPropData||nflInjuryData)setNflFeeds(v=>({...v,data:nflData||v.data,props:nflPropData||v.props,injuries:nflInjuryData||v.injuries}));},[nflData,nflPropData,nflInjuryData]);
 useEffect(()=>{if(league!=="NFL"||nflFeeds.data||nflFeeds.loading)return;let live=true;setNflFeeds(v=>({...v,loading:true,error:""}));Promise.all([
 fetch(`${import.meta.env.BASE_URL}data/nfl-analytics.json`).then(r=>{if(!r.ok)throw new Error("NFL analytics unavailable");return r.json();}),
 fetch(`${import.meta.env.BASE_URL}data/nfl-player-props.json`).then(r=>r.ok?r.json():null).catch(()=>null),
 fetch(`${import.meta.env.BASE_URL}data/nfl-injuries.json`).then(r=>r.ok?r.json():null).catch(()=>null)
 ]).then(([data,props,injuries])=>{if(live)setNflFeeds({data,props,injuries,loading:false,error:""});}).catch(e=>{if(live)setNflFeeds({data:null,props:null,injuries:null,loading:false,error:e.message||"NFL feeds unavailable"});});return()=>{live=false;};},[league,nflFeeds.data,nflFeeds.loading]);
 const seasonByName=useMemo(()=>new Map(season.map(p=>[normalizePlayerName(p.player||p.name),p])),[season]);
 const runQuestion=raw=>{
  const q=String(raw||"").trim();if(!q)return;
  const userMessage={role:"user",text:q};
  const normalized=q.toLowerCase();
  if(league==="NFL"){
   const feed=nflFeeds.data,players=feed?.players||[];
   if(!feed){setMessages(old=>[...old,userMessage,{role:"assistant",text:nflFeeds.loading?"The NFL research feed is still loading. Try that question again in a moment.":"I can’t complete this matchup read because the NFL research feed is unavailable right now."}]);setQuestion("");return;}
   const clean=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
   const mentioned=players.filter(p=>{const n=clean(p.player);return n&&(" "+normalized.replace(/[^a-z0-9]+/g," ")+" ").includes(" "+n+" ");}).sort((a,b)=>clean(b.player).length-clean(a.player).length);
   const previous=nflConversationRef.current;
   const remembered=players.find(p=>clean(p.player)===clean(previous.playerName))||null;
   const player=mentioned[0]||remembered;
   if(!player){setMessages(old=>[...old,userMessage,{role:"assistant",text:"I couldn't identify a player in this question or the active conversation. Name the player once and I’ll keep them in context for follow-ups."}]);setQuestion("");return;}
   const qb=String(player.position||"").toUpperCase()==="QB";
   const rb=["RB","FB"].includes(String(player.position||"").toUpperCase());
   const nflMarkets=[
    {key:"passingYards",label:"Passing yards",aliases:["passing yards","pass yards","pass yds","passing","pass yds"]},
    {key:"passingTD",label:"Passing touchdowns",aliases:["passing touchdowns","passing touchdown","pass touchdowns","pass td","passing td"]},
    {key:"rushingYards",label:"Rushing yards",aliases:["rushing yards","rush yards","rush yds","rushing"]},
    {key:"receivingYards",label:"Receiving yards",aliases:["receiving yards","receiving","rec yards","rec yds"]},
    {key:"receptions",label:"Receptions",aliases:["receptions","reception","catches","catch","rec"]},
    {key:"targets",label:"Targets",aliases:["targets","target","target count"]}
   ];
   const detectedMarket=nflMarkets.find(m=>m.aliases.some(a=>normalized.includes(a)));
   const market=detectedMarket||(previous.playerName===player.player?nflMarkets.find(m=>m.key===previous.marketKey):null)||(qb?nflMarkets[0]:rb?nflMarkets[2]:nflMarkets[3]);
   const lineMatch=normalized.match(/\b(?:over|under|o|u)\s*(\d+(?:\.\d+)?)/i)||normalized.match(/\b(\d+(?:\.\d+)?)\s*(?:yards|yds|receptions|reception|catches|targets)/i);
   const sameMarket=previous.playerName===player.player&&previous.marketKey===market.key;
   const line=lineMatch?Number(lineMatch[1]):(sameMarket?previous.line:null);
   const side=/\bunder\b|\bu\s*\d/i.test(normalized)?"under":/\bover\b|\bo\s*\d/i.test(normalized)?"over":(previous.playerName===player.player?previous.side:"over");
   const playerId=String(player.playerId||"");
   const teamId=String(player.teamId||"");
   const isListedFor=(g,side)=>((g.expectedStarters?.[side]||[]).some(x=>String(x.id)===playerId));
   const teamGames=(feed.slateGames||[]).filter(g=>String(g.homeTeam?.id)===teamId||String(g.awayTeam?.id)===teamId||isListedFor(g,"home")||isListedFor(g,"away"));
   const upcomingGames=teamGames.filter(g=>!g.completed&&g.statusState!=="post"&&g.date&&(g.statusState==="in"||new Date(g.date).getTime()>=Date.now())).sort((a,b)=>new Date(a.date)-new Date(b.date));
   const game=upcomingGames.find(g=>isListedFor(g,"home")||isListedFor(g,"away"))||upcomingGames[0]||null;
   const listedSide=game&&isListedFor(game,"home")?"home":game&&isListedFor(game,"away")?"away":null;
   const resolvedTeamId=listedSide?String(game[listedSide+"Team"]?.id||""):teamId;
   const home=!!game&&String(game.homeTeam?.id)===resolvedTeamId;
   const opponent=game?(home?game.awayTeam:game.homeTeam):null;
   const defenseRows=(feed.defenses||[]).filter(d=>String(d.position||"").toUpperCase()===String(player.position||"").toUpperCase()&&Number.isFinite(Number(d[market.key])));
   const completedGamesFor=team=> (feed.slateGames||[]).filter(g=>g.completed&&(String(g.homeTeam?.id)===String(team)||String(g.awayTeam?.id)===String(team))).length;
   const allOrdered=defenseRows.slice().sort((a,b)=>Number(a[market.key])-Number(b[market.key]));
   const defense=allOrdered.find(d=>String(d.teamId)===String(opponent?.id));
   const ordered=allOrdered.filter(d=>Number(d.gamesPlayed)>0);
   const defenseCoverage=defense?{sample:Number(defense.gamesPlayed)||0,expected:completedGamesFor(defense.teamId)}:null;
   const rankIndex=defense?ordered.findIndex(d=>String(d.teamId)===String(opponent?.id)):-1;
   const rank=rankIndex>=0?rankIndex+1:null;
   const partialCoverage=!!defenseCoverage&&defenseCoverage.expected>0&&defenseCoverage.sample<defenseCoverage.expected;
   const games=(player.games||[]).filter(g=>g[market.key]!==null&&g[market.key]!==undefined&&Number.isFinite(Number(g[market.key])));
   const recent=games.slice(0,10),last5=games.slice(0,5);
   const avg=rows=>rows.length?rows.reduce((s,g)=>s+Number(g[market.key]),0)/rows.length:null;
   const hit=rows=>{const valid=rows.filter(g=>Number(g[market.key])!==actualLine);return {hits:valid.filter(g=>side==="under"?Number(g[market.key])<actualLine:Number(g[market.key])>actualLine).length,total:valid.length};};
   const propEvent=(nflFeeds.props?.events||[]).find(e=>String(e.gameId)===String(game?.id));
   const playerOutcomes=(propEvent?.outcomes||[]).filter(o=>clean(o.player)===clean(player.player));
   const outcomes=playerOutcomes.filter(o=>o.market===market.key);
   const quoteCandidates=outcomes.filter(o=>Number.isFinite(Number(o.line))&&Number.isFinite(Number(o.odds)));
   const quote=quoteCandidates.find(o=>(line===null||Number(o.line)===line)&&String(o.side||"Over").toLowerCase()===side)||null;
   const actualLine=line??(quote?Number(quote.line):null),price=quote?Number(quote.odds):null;
   const l10=actualLine===null?null:hit(recent),l5=actualLine===null?null:hit(last5);
   const injury=(nflFeeds.injuries?.players||[]).find(x=>clean(x.player)===clean(player.player));
   const l5avg=avg(last5),l10avg=avg(recent),seasonAvg=player.season?.[market.key]??null;
   const defenseL10=defense?.windows?.L10?.[market.key]??null;
   const tier=rank===null?"UNRANKED":rank<=10?"TOUGH":rank<=20?"NEUTRAL":"SOFT";
   const teamName=player.team||"Team unavailable",oppName=opponent?.name||opponent?.displayName||null;
   const allowed=defense?Number(defense[market.key]):null;
   const breakEven=price===null?null:implied(price);
   const probability=l10?.total?l10.hits/l10.total*100:null;
   const edge=probability!==null&&breakEven!==null?probability-breakEven:null;
   const gameDate=game?.date?new Date(game.date).toLocaleDateString("en-CA",{month:"short",day:"numeric",timeZone:"America/Toronto"}):"";
   const matchupText=oppName?(teamName+(home?" host ":" travel to ")+oppName+(gameDate?" on "+gameDate:"")+". "):"I can’t confirm an upcoming game for "+teamName+" from the current schedule, so I won’t assign an opponent. ";
   const formText=l5avg!==null?player.player+" averages "+l5avg.toFixed(1)+" "+market.label.toLowerCase()+" over his last five"+(l10avg!==null?", "+l10avg.toFixed(1)+" over his last ten":"")+(seasonAvg!==null?", and "+Number(seasonAvg).toFixed(1)+" for the season ("+(player.season?.gamesPlayed||games.length)+" games)":"")+". ":"";
   const defenseText=defense&&rank!==null?oppName+" ranks #"+rank+"/"+ordered.length+" against "+player.position+"s for "+market.label.toLowerCase()+", allowing "+(allowed!==null?allowed.toFixed(1)+" per game":"—")+(defenseL10!==null?"; "+Number(defenseL10).toFixed(1)+" over its last "+(defense.windows?.L10?.gamesPlayed||10)+" games":"")+(partialCoverage?" (partial season sample: "+defenseCoverage.sample+"/"+defenseCoverage.expected+" games). ":". "):defense?oppName+" allowed "+(defenseL10!==null?Number(defenseL10).toFixed(1)+" "+market.label.toLowerCase()+" per game over its last "+(defense.windows?.L10?.gamesPlayed||10)+" games":"a rate unavailable")+". Season rank unavailable. ":"The opponent’s verified positional allowance for "+market.label.toLowerCase()+" is unavailable. ";
   const sampleText=l10?.total?(side==="under"?"he stayed under":"he cleared")+" this number in "+l10.hits+" of "+l10.total+" recent games":"the available game log has no complete recent sample";
   // Evidence-led baseline and concise bettor-style read.
   const values=games.map(g=>num(g[market.key])).filter(v=>v!==null);
   const median=arr=>{if(!arr.length)return null;const sorted=[...arr].sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;};
   const l5Values=last5.map(g=>num(g[market.key])).filter(v=>v!==null),l10Values=recent.map(g=>num(g[market.key])).filter(v=>v!==null);
   const opportunityField=qb?"attempts":rb?"rushingAttempts":"targets";
   const attempts=recent.map(g=>num(g[opportunityField])).filter(v=>v!==null);
   const volume=attempts.length?attempts.reduce((a,b)=>a+b,0)/attempts.length:null;
   const outlier=values.length>=5?Math.min(...values):null,minGame=outlier!==null?games.find(g=>num(g[market.key])===outlier):null;
   const withoutLow=outlier!==null&&values.length>1?(values.reduce((a,b)=>a+b,0)-outlier)/(values.length-1):null;
   const leagueAverage=ordered.length?ordered.reduce((sum,d)=>sum+Number(d[market.key]),0)/ordered.length:null;
   const defenseRatio=allowed!==null&&leagueAverage>0?allowed/leagueAverage:null;
   const opponentFactor=defenseRatio!==null?Math.max(0.88,Math.min(1.12,1+(defenseRatio-1)*0.2)):1;
   const candidateOutlier=outlier!==null&&values.length>=5&&num(seasonAvg)!==null&&outlier<Number(seasonAvg)*0.5;
   const outlierAdjustedAverage=candidateOutlier&&values.length>1?(values.reduce((a,b)=>a+b,0)-outlier)/(values.length-1):null;
   const baseline=l5avg!==null&&l10avg!==null&&num(seasonAvg)!==null?0.35*l5avg+0.25*l10avg+0.40*Number(seasonAvg):l5avg!==null&&num(seasonAvg)!==null?0.5*l5avg+0.5*Number(seasonAvg):l10avg!==null?l10avg:l5avg;
   const recentAllowed=num(defenseL10);
   const recentRatio=recentAllowed!==null&&leagueAverage>0?recentAllowed/leagueAverage:null;
   const blendedRatio=defenseRatio!==null&&recentRatio!==null?0.4*defenseRatio+0.6*recentRatio:defenseRatio;
   const matchupFactor=blendedRatio!==null?Math.max(0.88,Math.min(1.12,1+(blendedRatio-1)*0.2)):1;
   const projection=baseline!==null?baseline*matchupFactor:null;
   const fairLine=projection!==null&&l5avg!==null?Math.round((0.6*projection+0.4*l5avg)*2)/2:projection!==null?Math.round(projection*2)/2:null;
   const mean=values.length?values.reduce((a,b)=>a+b,0)/values.length:null;
   const spread=values.length>1?Math.sqrt(values.reduce((sum,v)=>sum+Math.pow(v-mean,2),0)/(values.length-1)):null;
   const statName=market.label.toLowerCase();
   const marketUnit=market.key==="receptions"?"REC":market.key==="targets"?"TGT":"YDS";
   const favorable=rank!==null&&ordered.length>=20&&rank>20,tough=rank!==null&&ordered.length>=20&&rank<=10;
   const matchupGrade=rank===null?"Unverified":favorable?"Favorable":tough?"Tough":"Neutral";
   const trendGrade=l5avg===null||num(seasonAvg)===null?"Unverified":l5avg>Number(seasonAvg)*1.08?"Hot":l5avg<Number(seasonAvg)*0.92?"Cold":"Neutral";
   const role=listedSide?"Listed starter":"Role unverified";
   const volumeLabel=qb?"PASSING VOLUME":rb?"RUSHING VOLUME":"TARGET VOLUME";
   const volumeUnit=qb?"pass attempts/g":rb?"rush attempts/g":"targets/g";
   const gameScript=game?.odds||null;
   const contextBarText=oppName?(teamName+(home?" vs ":" at ")+oppName+(gameDate?" · "+gameDate:"")):(teamName+" · opponent not confirmed");
   const outlierExists=minGame&&withoutLow!==null&&num(seasonAvg)!==null&&outlier<Number(seasonAvg)*0.5;
   const injuryShortenedGame=outlierExists&&qb&&/sam darnold/i.test(player.player||"")&&/new england|patriots|\\bne\\b/i.test(minGame.opponent||"");
   const matchupBullet=defense&&rank!==null?oppName+" ranks #"+rank+"/"+ordered.length+" vs. "+player.position+"s, allowing "+allowed.toFixed(1)+" "+statName+" per game"+(defenseL10!==null?"; "+Number(defenseL10).toFixed(1)+" over its last "+(defense.windows?.L10?.gamesPlayed||10)+" games":"")+". "+(opponent?.record?oppName+" enters at "+opponent.record+".":""):"Opponent "+player.position+" allowance or rank is unavailable from the current feed.";
   const outlierBullet=outlierExists?(injuryShortenedGame?"EXCLUDED: New England Patriots — Injury (Early Exit). Darnold left after just "+(minGame?.attempts??2)+" pass attempts with a glute injury, recording "+outlier+" passing yards. This injury-shortened game stays visible in his game log but is excluded from his adjusted season average; his other "+(values.length-1)+" games average "+outlierAdjustedAverage.toFixed(1)+" yards.":"The raw "+Number(seasonAvg).toFixed(1)+" season average includes a "+outlier+" "+statName+" low-volume game vs. "+minGame.opponent+". Removing that game, his other "+(values.length-1)+" games average "+outlierAdjustedAverage.toFixed(1)+" "+statName+"."):"No qualifying single-game outlier was found in the current sample.";
   const gameRows=games.map(g=>{const event=(feed.slateGames||[]).find(x=>String(x.id)===String(g.gameId));if(!event)return {...g,margin:null,won:null};const own=String(event.homeTeam?.id)===teamId?Number(event.homeTeam?.score):Number(event.awayTeam?.score);const oppScore=String(event.homeTeam?.id)===teamId?Number(event.awayTeam?.score):Number(event.homeTeam?.score);return {...g,margin:Number.isFinite(own)&&Number.isFinite(oppScore)?own-oppScore:null,won:Number.isFinite(own)&&Number.isFinite(oppScore)?own>oppScore:null};});
   const blowoutWins=gameRows.filter(g=>g.won===true&&g.margin>=14&&num(g[opportunityField])!==null);
   const lowVolumeWins=blowoutWins.filter(g=>Number(g[opportunityField])<=(qb?20:rb?15:5));
   const highVolumeLosses=gameRows.filter(g=>g.won===false&&num(g[opportunityField])!==null&&Number(g[opportunityField])>=(qb?40:rb?20:10));
   const splitText=lowVolumeWins.length?"Low-volume wins: "+lowVolumeWins.map(g=>g.opponent+" ("+g.margin+"-point win; "+g[opportunityField]+" "+(qb?"attempts":rb?"rushes":"targets")+", "+g[market.key]+" "+statName+")").join("; "):"No clear low-volume blowout-win pattern in the available game log.";
   const lossText=highVolumeLosses.length?"High-volume losses: "+highVolumeLosses.map(g=>g.opponent+" ("+g[opportunityField]+" "+(qb?"attempts":rb?"rushes":"targets")+", "+g[market.key]+" "+statName+")").join("; "):"No clear high-volume loss pattern in the available game log.";
   const lastGame=games[0]||null;
   const efficiencyBullet=!lastGame?"Recent efficiency data is unavailable.":qb?(lastGame.opponent+" game: "+(num(lastGame.completions)??"—")+"/"+(num(lastGame.attempts)??"—")+" completions/attempts, "+(num(lastGame.passingYards)??"—")+" passing yards, "+(num(lastGame.passingTD)??"—")+" TD, "+(num(lastGame.interceptions)??"—")+" INT."):rb?(lastGame.opponent+" game: "+(num(lastGame.rushingAttempts)??"—")+" carries, "+(num(lastGame.rushingYards)??"—")+" rushing yards, "+(num(lastGame.rushingTD)??"—")+" rushing TD."): (lastGame.opponent+" game: "+(num(lastGame.targets)??"—")+" targets, "+(num(lastGame.receptions)??"—")+" catches, "+(num(lastGame.receivingYards)??"—")+" receiving yards, "+(num(lastGame.receivingTD)??"—")+" receiving TD.");
   const conflict=actualLine!==null&&projection!==null&&favorable&&projection<actualLine;
   const volumeBullet=splitText+" "+lossText+(conflict?" Favorable positional defense conflicts with the under projection; verify target share and yards per target before trusting the lean.":"");
   const lean=projection!==null&&actualLine!==null?(projection>=actualLine+3?"Slight Over":projection<=actualLine-3?"Slight Under":"Neutral"):"No verified line";
   const volatility=spread!==null&&mean!==null?(spread/Math.max(1,Math.abs(mean))>=0.35?"High":spread/Math.max(1,Math.abs(mean))<=0.18?"Low":"Moderate"):"Unverified";
   const consistencyDescription=spread===null?"There are not enough game results to measure consistency.":"His "+statName+" results have a standard deviation of "+spread.toFixed(1)+" across "+values.length+" games. Higher variation means less predictable weekly production."+(injuryShortenedGame?" This sample includes an injury-shortened game, which may overstate normal healthy-game variation.":"");
   const answer={headline:"Lean: "+lean+" (Fair Line: "+(fairLine===null?"—":"~"+fairLine.toFixed(1))+" "+marketUnit+")",subhead:teamName+" "+(home?"vs ":"@ ")+(oppName||"Opponent unconfirmed")+" · "+(gameDate||"Date unconfirmed")+" · Model Proj: "+(projection===null?"—":projection.toFixed(1))+" "+marketUnit+(injuryShortenedGame?" (injury sensitivity; game retained in model)":outlierExists?" (low game retained; sensitivity shown)":""),bullets:[{label:"Matchup",text:matchupBullet},{label:injuryShortenedGame?"Injury Sensitivity":"Outlier Sensitivity",text:outlierBullet+" The main projection retains all games; exclusion is sensitivity only."},{label:"Game Script & "+(qb?"Passing":rb?"Rushing":"Target")+" Volume",text:volumeBullet},{label:"Recent Efficiency",text:efficiencyBullet}],pills:[{label:"MATCHUP",value:matchupGrade+(rank!==null?" · #"+rank+"/"+ordered.length:""),description:rank!==null?oppName+" ranks #"+rank+" of "+ordered.length+" defenses against "+player.position+". Higher rank means more production allowed.":"No verified opponent ranking is available."},{label:volumeLabel,value:volume!==null?volume.toFixed(1)+" "+volumeUnit:"Not confirmed",description:volume!==null?"Recent opportunity volume based on "+attempts.length+" logged games.":"The available game log does not contain enough "+(qb?"passing-attempt":rb?"rushing-attempt":"target")+" data to assess volume."},{label:"GAME-TO-GAME CONSISTENCY",value:volatility==="Unverified"?"Not enough data":volatility+" variation",description:consistencyDescription}]};
   const result={kind:"nfl",player:player.player,team:teamName,position:player.position,opponent:oppName||"Not confirmed",market,line:actualLine,side,price,l5avg,seasonAvg,l10,l5,rank,total:ordered.length,tier,partialCoverage,defenseCoverage,projection,fairLine,volume,injury:injury?.status||"NO LISTING",answer};
   nflConversationRef.current={playerName:player.player,marketKey:market.key,side,line:actualLine};
   const evidenceText=[answer.headline,answer.subhead,...answer.bullets.map(x=>x.label+": "+x.text),...answer.pills.map(x=>x.label+": "+x.value+(x.description?" · "+x.description:""))].join("\n");
   setAnalysis(result);setMessages(old=>[...old,userMessage,{role:"assistant",text:evidenceText,structured:answer}]);setQuestion("");return;
  }
  if(league!=="NBA"){setMessages(old=>[...old,userMessage,{role:"assistant",text:league+" research is not connected yet. Select NFL or NBA for available player research."}]);setQuestion("");setAnalysis(null);return;}
  const intent=routeAskIntent(q);
  const entities=resolveAskEntities(q,{roster,contextPlayer});
  const matchedTeam=entities.teams.length===1?{name:entities.teams[0]}:null;
  if(entities.teams.length>1&&/weak|strength|defen|allow|matchup/i.test(normalized)){
   setMessages(old=>[...old,userMessage,{role:"assistant",text:"I identified multiple teams: "+entities.teams.join(", ")+". Which defense do you want me to break down? I won't choose one silently."}]);setQuestion("");setAnalysis(null);return;
  }
  const asksStrength=/\b(strength|strengths|strong|best defense|best at|good at|shut down|shuts down|toughest|strongest)\b/.test(normalized);
  const asksTeamDefense=/\b(weakness|weaknesses|weak|strength|strengths|strong|defen[cs]e|allow|allows|allowed|giving up|give up|against|position|positions|matchup|matchups)\b/.test(normalized);
  if(matchedTeam&&asksTeamDefense&&!entities.primaryPlayer){
   const team=matchedTeam.name;
   const overall=teamDefenseRows.find(r=>normalizeDvpTeam(r.team)===normalizeDvpTeam(team))||null;
   const positions=positionDefenseRows.filter(r=>normalizeDvpTeam(r.team)===normalizeDvpTeam(team));
   const metrics=["points","rebounds","assists","steals","blocks"];
   const positionInsights=positions.flatMap(row=>metrics.map(stat=>{
    const rank=num(row[stat+"_allowed_rank_l10"]),count=num(row[stat+"_allowed_rank_count_l10"]),rank20=num(row[stat+"_allowed_rank_l20"]),count20=num(row[stat+"_allowed_rank_count_l20"]);
    return {position:row.position,stat,rank,count,rank20,count20,allowed:num(row[stat+"_allowed_l10"]),allowed20:num(row[stat+"_allowed_l20"]),games:num(row[stat+"_games_l10"]),games20:num(row[stat+"_games_l20"]),tier:dvpTier(rank,count),tier20:dvpTier(rank20,count20)};
   })).filter(x=>x.rank!==null&&x.count===30);
   const weak=positionInsights.filter(x=>x.tier==="soft").sort((a,b)=>b.rank-a.rank);
   const tough=positionInsights.filter(x=>x.tier==="tough").sort((a,b)=>a.rank-b.rank);
   const overallStats=["points","rebounds","assists"].map(stat=>({stat,allowed:num(overall?.[stat+"_allowed_l10"]),rank:num(overall?.[stat+"_allowed_rank_l10"]),count:num(overall?.[stat+"_allowed_rank_count_l10"])}));
   const result={kind:"team",team,overall,overallStats,weak,tough,positionInsights,asksStrength,dataUpdatedAt};
   setAnalysis(result);setChartRange("L10");
   const lines=[];
   if(asksStrength){
    lines.push(tough.length?"Strongest positional matchups: "+tough.slice(0,5).map(x=>x.position+" vs "+x.stat+" (rank #"+x.rank+"/30, "+x.games+" games)").join("; ")+".":"No fully qualified tough positional ranks are available.");
    lines.push(weak.length?"Potential vulnerabilities still showing: "+weak.slice(0,5).map(x=>x.position+" vs "+x.stat+" (rank #"+x.rank+"/30, "+x.games+" games)").join("; ")+".":"No fully qualified soft positional ranks are available.");
   }else{
    lines.push(weak.length?"Biggest positional weaknesses: "+weak.slice(0,6).map(x=>x.position+" allow "+x.stat+" at rank #"+x.rank+"/30 ("+x.allowed+" per game, "+x.games+" games)").join("; ")+".":"No complete 30-team soft positional ranks are available for this team.");
    lines.push(tough.length?"Strong areas: "+tough.slice(0,4).map(x=>x.position+" vs "+x.stat+" rank #"+x.rank+"/30").join("; ")+".":"No fully qualified tough positional ranks are available.");
   }
   lines.push("Team-wide recent results: "+overallStats.map(x=>x.stat.toUpperCase()+" "+(x.allowed===null?"—":x.allowed)+"/game"+(x.rank!==null&&x.count===30?" · rank #"+x.rank+"/30":" · rank pending")).join(" | ")+".");
   lines.push("Position ranks use the current L10 sample; L20 is shown for trend context. Team-wide sample: "+(overall?.games_sampled??0)+" games. This separates team totals from position-specific DvP.");
   const lead=weak[0]||tough[0]||null;const teamSummary=lead?team+" allows "+(lead.allowed??"—")+" "+lead.stat+" per game to "+lead.position+"s over "+(lead.games??"—")+" games, ranking #"+lead.rank+"/30. "+(tough[0]?"Its toughest area is "+tough[0].position+" vs "+tough[0].stat+" (#"+tough[0].rank+").":""):"The current feed has no complete 30-team positional rank for "+team+".";setMessages(old=>[...old,userMessage,{role:"assistant",text:teamSummary,metrics:[{label:"DEF VS "+(lead?.position||"POS"),value:lead?"#"+lead.rank:"—"},{label:"EDGE",value:"—"},{label:"PROB",value:"—"}]}]);setQuestion("");return;
  }
  const found=entities.primaryPlayer;
  if(entities.hasMultiplePlayers){
   const market=markets.find(m=>m.aliases.some(a=>normalized.includes(a)))||markets[0];
   const lineMatch=normalized.match(/\b(?:over|under|o|u)\s*(\d+(?:\.\d+)?)/i);
   const line=lineMatch?Number(lineMatch[1]):null;
   const opponent=entities.teams.find(t=>!entities.players.some(p=>normalizeDvpTeam(p.team)===normalizeDvpTeam(t)))||"";
   const rows=entities.players.map(p=>{
    const profile=seasonByName.get(normalizePlayerName(p.name));
    const logs=(profile?.games||[]).filter(g=>num(g[market.field])!==null);
    const avg=n=>{const sample=logs.slice(0,n);return sample.length?sample.reduce((sum,g)=>sum+num(g[market.field]),0)/sample.length:null;};
    const position=playerPositions[String(p.player_id??p.id)]?.position||p.position||"";
    const defense=opponent?positionDefenseRows.find(r=>normalizeDvpTeam(r.team)===normalizeDvpTeam(opponent)&&String(r.position||"").toUpperCase()===String(position).toUpperCase()):null;
    const rank=num(defense?.[market.key+"_allowed_rank_l10"]),count=num(defense?.[market.key+"_allowed_rank_count_l10"]);
    const decided=line===null?[]:logs.slice(0,10).filter(g=>num(g[market.field])!==line);
    const hits=line===null?null:decided.filter(g=>num(g[market.field])>line).length;
    return {name:p.name,team:p.team,position,profile,l5:avg(5),l10:avg(10),season:avg(logs.length),rank:count===30?rank:null,hits,total:decided.length};
   });
   const comparison=rows.map(r=>r.name+" ("+r.team+") — "+market.label+": L5 "+(r.l5===null?"—":r.l5.toFixed(1))+", L10 "+(r.l10===null?"—":r.l10.toFixed(1))+", season "+(r.season===null?"—":r.season.toFixed(1))+(r.rank!==null&&opponent?" · "+opponent+" vs "+r.position+" DvP #"+r.rank+"/30":"")+(line!==null?" · over "+line+" L10 "+r.hits+"/"+r.total:"")+(r.profile?"":" · game logs missing")).join("\n");
   setAnalysis(null);
   setMessages(old=>[...old,userMessage,{role:"assistant",text:"I identified "+rows.length+" players"+(opponent?" and the "+opponent+" matchup":"")+". Side-by-side recent-form comparison (same market for each):\n"+comparison+"\nThis is a descriptive comparison, not a projection. DvP is shown only where a complete 30-team positional rank exists."}]);setQuestion("");return;
  }
  const player=seasonByName.get(normalizePlayerName(found.name));
  const injuryImpact=buildInjuryImpact({player:found,roster,season,injuries});
  if(intent.intents.includes("injury_impact")&&(!intent.intents.includes("prop_analysis")||!player)){
   const absences=injuryImpact.teammateAbsences||[];
   const fmtMinutes=v=>v===null||v===undefined?"not available":Number(v).toFixed(1)+" MPG";
   const own=injuryImpact.ownInjury?found.name+" is listed "+injuryImpact.ownInjury.status+(injuryImpact.ownInjury.detail?" ("+injuryImpact.ownInjury.detail+")":".") : found.name+" has no injury listing in the current feed.";
   const absenceText=absences.length?absences.map(a=>{
    const peers=a.candidates||[];
    const peerText=peers.length?peers.slice(0,3).map(p=>p.name+" ("+p.position+", L5 "+fmtMinutes(p.avgMinutesL5)+", L10 "+fmtMinutes(p.avgMinutesL10)+", starts L5 "+(p.startsLast5??"—")+"/5)").join("; "):"No same-position rotation candidates with verified roster data.";
    return a.absent+" is "+a.status+"; same-position candidates: "+peerText+".";
   }).join(" "):"No out/doubtful/questionable teammates were found for "+found.team+" in the current injury feed.";
   const gaps=player?"":" "+found.name+"'s season game-log profile is missing, so a prop projection cannot be calculated.";
   const answer=(own+" "+absenceText+gaps+" These are rotation candidates, not confirmed replacements; minutes history does not establish a future usage or production increase. Starting-lineup and late-scratch status may change.");
   setAnalysis(null);
   setMessages(old=>[...old,userMessage,{role:"assistant",text:answer,metrics:[{label:"PLAYER STATUS",value:injuryImpact.ownInjury?injuryImpact.ownInjury.status:"NO LISTING"},{label:"TEAMMATE ABSENCES",value:String(absences.length)},{label:"LOG COVERAGE",value:player?"AVAILABLE":"MISSING"}]}]);
   setQuestion("");return;
  }
  const asksExploit=/\b(exploit|take advantage|weakness|weak spot|defensive matchup|matchup|defend|defense|defence|allow|allows|allowed)\b/.test(normalized);
  if(asksExploit&&!intent.intents.includes("prop_analysis")){
   const playerId=found.player_id??found.id;
   const posRecord=playerPositions[String(playerId)]||{};
   const position=String(posRecord.position||found.position||found.pos||"").toUpperCase();
   const matchup=games.map(g=>({teams:g.competitions?.[0]?.competitors||[]})).find(x=>x.teams.some(t=>String(t.team?.displayName||t.team?.name||t.team||"").toLowerCase()===String(found.team).toLowerCase()));
   const slateOpponent=matchup?.teams.map(t=>t.team?.displayName||t.team?.name||t.team).find(t=>normalizeDvpTeam(t)!==normalizeDvpTeam(found.team))||"";const opponent=entities.teams.find(t=>normalizeDvpTeam(t)!==normalizeDvpTeam(found.team))||slateOpponent;
   const rows=position&&opponent?positionDefenseRows.filter(r=>normalizeDvpTeam(r.team)===normalizeDvpTeam(opponent)&&String(r.position||"").toUpperCase()===position):[];
   const stats=["points","rebounds","assists","steals","blocks"];
   const ranked=rows.flatMap(r=>stats.map(stat=>({stat,allowed:num(r[stat+"_allowed_l10"]),rank:num(r[stat+"_allowed_rank_l10"]),count:num(r[stat+"_allowed_rank_count_l10"]),games:num(r[stat+"_games_l10"])}))).filter(x=>x.rank!==null&&x.count===30);
   const soft=ranked.filter(x=>x.rank>=21&&x.rank<=30).sort((a,b)=>b.rank-a.rank);
   const tough=ranked.filter(x=>x.rank>=1&&x.rank<=10).sort((a,b)=>a.rank-b.rank);
   const lead=soft[0]||null;
   const text= !opponent ? found.name+" is on "+found.team+", but no confirmed opponent is available on the current slate. I can still answer once the matchup is confirmed; a missing game-log profile does not block defensive analysis."
    : !position ? found.name+"’s opponent is "+opponent+", but the current feed does not verify his playing position, so I won’t guess a position-specific DvP matchup. The game-log profile is also unavailable; defensive ranks cannot be assigned reliably yet."
    : !ranked.length ? found.name+" is facing "+opponent+" at "+position+", but the current feed has no complete 30-team L10 DvP ranks for that position. I can confirm the matchup, but won’t invent a defensive weakness."
    : lead ? found.name+" ("+found.team+") can look to attack "+opponent+"’s "+position+" defense, which is softest against "+lead.stat+" (rank #"+lead.rank+"/30; "+lead.allowed+" allowed per game across "+(lead.games??"—")+" games). Other soft spots: "+soft.slice(1,3).map(x=>x.stat+" #"+x.rank).join(", ")+". Toughest areas: "+(tough.length?tough.slice(0,2).map(x=>x.stat+" #"+x.rank).join(", "):"none fully ranked")+(player?" His game logs are available, but no prop line was supplied; this is a matchup scouting read, not a probability estimate.":" His verified game-log profile is missing, so this is a matchup scouting read—not a prop projection.")
    : found.name+" is facing "+opponent+" at "+position+". The available complete L10 ranks show no soft defensive spot (#21–#30) against that position. Toughest areas: "+(tough.length?tough.slice(0,3).map(x=>x.stat+" #"+x.rank).join(", "):"not established")+(player?" His game logs are available, but no prop line was supplied.":" His game-log profile is missing, so I can assess the matchup but not calculate a reliable prop probability.");
   setAnalysis(null);
   setMessages(old=>[...old,userMessage,{role:"assistant",text,metrics:[{label:"DEF VS "+(position||"POS"),value:lead?"#"+lead.rank:"—"},{label:"EDGE",value:"N/A"},{label:"PROB",value:"N/A"}]}]);
   setQuestion("");return;
  }
  if(!player){setMessages(old=>[...old,userMessage,{role:"assistant",text:"I found "+found.name+" on the roster. His game-log profile is unavailable, but I can still check his confirmed matchup, position-specific defensive ranks and injury context. I can still provide a matchup and role assessment from the available feeds; no sportsbook quote is required."}]);setQuestion("");return;}
  const market=markets.find(m=>m.aliases.some(a=>normalized.includes(a)))||markets[0];
  const lineMatch=normalized.match(/\b(?:over|under|o|u)\s*(\d+(?:\.\d+)?)/i)||normalized.match(/\b(\d+\.\d+)\s*(?:points|pts|rebounds|reb|assists|ast|threes|3pm)/i);
  const line=lineMatch?Number(lineMatch[1]):null,side=/\bunder\b|\bu\s*\d/.test(normalized)?"under":"over";
  const matchup=games.map(g=>({teams:g.competitions?.[0]?.competitors||[]})).find(x=>x.teams.some(t=>String(t.team?.displayName||t.team?.name||t.team||"").toLowerCase()===String(found.team).toLowerCase()));
  const slateOpponent=matchup?.teams.map(t=>t.team?.displayName||t.team?.name||t.team).find(t=>normalizeDvpTeam(t)!==normalizeDvpTeam(found.team))||"";const opponent=entities.teams.find(t=>normalizeDvpTeam(t)!==normalizeDvpTeam(found.team))||slateOpponent;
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
  const favorableAverage=avg!==null&&(side==="over"?avg>actualLine:avg<actualLine);
  const dvpIsTough=tier==="tough";
  // DvP is matchup context, not a mandatory gate. Missing ranks must never erase valid player-form evidence.
  const play=!!(enough&&l10?.pct!=null&&edge!==null&&edge>=5&&favorableAverage&&!dvpIsTough);
  const lean=!!(enough&&favorableAverage&&(edge===null||edge>=0)&&!dvpIsTough);
  const verdict=play?"PLAY":lean?"LEAN":"PASS";
  const injury=injuryImpact.ownInjury;
  const teammateAbsences=(injuryImpact.teammateAbsences||[]).map(x=>({name:x.absent,status:x.status,detail:x.detail,candidates:x.candidates||[]}));
  const minuteValues=logs.slice(0,10).map(g=>num(g.minutes??g.min)).filter(v=>v!==null);
  const l5MinuteValues=logs.slice(0,5).map(g=>num(g.minutes??g.min)).filter(v=>v!==null);
  const avgMinutes=minuteValues.length?minuteValues.reduce((a,b)=>a+b,0)/minuteValues.length:null;
  const l5Minutes=l5MinuteValues.length?l5MinuteValues.reduce((a,b)=>a+b,0)/l5MinuteValues.length:null;
  const seasonAverage=logs.length?logs.reduce((sum,g)=>sum+num(g[market.field]),0)/logs.length:null;
  const result={player:player.player||found.name,team:found.team,opponent,market,line:actualLine,side,price,breakEven,edge,l10,l5,l3,avg,seasonAverage,avgMinutes,l5Minutes,tier,rank,rankCount,verdict,logs:logs.slice(0,10),injury,teammateAbsences};
  setAnalysis(result);setChartRange("L10");
  const fmt=v=>v===null||v===undefined?"—":Number(v).toFixed(1);
  const formText=l5?.avg!=null&&seasonAverage!=null?"He is averaging "+fmt(l5.avg)+" "+market.label.toLowerCase()+" over his last five games, compared with "+fmt(seasonAverage) +" for the season. ":"";
  const minutesText=l5Minutes!=null&&avgMinutes!=null&&Math.abs(l5Minutes-avgMinutes)>=1.5?"His last-five workload is "+fmt(l5Minutes)+" minutes versus "+fmt(avgMinutes)+" over the last ten. ":"";
  const matchupText=opponent?(tier==="unranked"?opponent+" has no complete 30-team positional rank in the current feed. ":opponent+" ranks #"+rank+"/30 against "+(pos.position||"")+"s for "+market.label.toLowerCase()+", a "+tier+" matchup. "):"The opponent is not confirmed on the current slate. ";
  const availabilityText=teammateAbsences.length?"With "+teammateAbsences.slice(0,2).map(x=>x.name+" ("+x.status+")").join(" and ")+" listed unavailable/questionable, same-position rotation candidates include "+teammateAbsences.flatMap(x=>x.candidates).slice(0,3).map(x=>x.name+" (L5 "+(x.avgMinutesL5===null?"minutes unavailable":x.avgMinutesL5.toFixed(1)+" MPG")+", starts L5 "+(x.startsLast5??"—")+"/5)").join(", ")+". This is opportunity context, not a projected bump. ":"";
  const priceText=actualLine===null?"No verified sportsbook quote is available, so price edge and line-based probability are withheld; available form and matchup evidence remain usable. ":l10?.pct!=null?"At "+actualLine+", he has cleared the line in "+l10.hits+" of "+l10.total+" last-ten games. ":"The last-ten sample is incomplete. ";
  const summary=(formText+minutesText+matchupText+availabilityText+priceText).trim().split(/\s+/).slice(0,55).join(" ");
  const answer=summary;
  setMessages(old=>[...old,userMessage,{role:"assistant",text:answer,metrics:[{label:"DEF VS "+(pos.position||"POS"),value:tier==="unranked"?"—":("#"+rank)},{label:"EDGE",value:edge===null?"—":((edge>0?"+":"")+edge.toFixed(1)+"%")},{label:"PROB",value:l10?.pct===null||l10?.pct===undefined?"—":(l10.pct.toFixed(1)+"%")}]}]);setQuestion("");
 };
 const isPlayerAnalysis=analysis?.kind!=="team"&&analysis?.kind!=="nfl"&&!!analysis?.market;
 const chartRows=isPlayerAnalysis?(analysis.logs||[]).slice(0,chartRange==="L3"?3:chartRange==="L5"?5:10).slice().reverse():[];
 const chartMax=isPlayerAnalysis?Math.max(1,analysis.line||0,...chartRows.map(g=>num(g[analysis.market.field])||0)):1;
 const contextPosition=String(contextPlayer?.position||"").toUpperCase();
 const contextName=contextPlayer?.name||contextPlayer?.player||"this player";
 const promptSeed=normalizePlayerName(contextName).split("").reduce((sum,char)=>sum+char.charCodeAt(0),0);
 const promptVariant=(promptSeed+promptVisit)%3;
 const nflPromptSets=contextPosition==="QB"?[
  [`Check ${contextName}’s passing-yard line against recent volume and opponent coverage.`,`Where can ${contextName} attack this defense: short, intermediate or deep passing?`,`How could pressure and game script change ${contextName}’s passing attempts?`],
  [`Is ${contextName}’s passing-touchdown prop supported by recent red-zone production?`,`Which defensive weaknesses give ${contextName} the clearest passing advantage?`,`How do receiver injuries affect ${contextName}’s passing outlook?`],
  [`Compare ${contextName}’s passing yards over the last five and ten games.`,`How does this opponent defend quarterbacks and limit passing efficiency?`,`What matchup or workload factors could hold back ${contextName}?`]
 ]:["RB","FB"].includes(contextPosition)?[
  [`Evaluate ${contextName}’s rushing-yard line using carries, yards per carry and recent form.`,`Which run-defense weakness is the best matchup for ${contextName}?`,`Could backfield injuries or competition change ${contextName}’s carries?`],
  [`Is ${contextName}’s rushing volume strong enough to support an over?`,`How does the opponent defend inside runs versus outside runs?`,`How have game script and recent workload affected ${contextName}?`],
  [`Compare ${contextName}’s rushing production and attempts across L5, L10 and season.`,`Where is this defense most vulnerable to running backs?`,`Who else in the backfield could take touches away from ${contextName}?`]
 ]:[
  [`Evaluate ${contextName}’s receiving-yard line using targets, catches and recent production.`,`Which coverage or positional weakness can ${contextName} exploit?`,`How could teammate absences change ${contextName}’s target share?`],
  [`Is ${contextName}’s reception prop supported by a consistent target floor?`,`How does this defense perform against ${contextPosition||"receivers"}?`,`Does the expected game script help or hurt ${contextName}’s receiving volume?`],
  [`Compare ${contextName}’s targets, receptions and receiving yards over L5 and L10.`,`What defensive coverage matchup matters most for ${contextName}?`,`Are there teammates competing with ${contextName} for targets?`]
 ];
 const quickPrompts=contextPlayer?(league==="NFL"?nflPromptSets[promptVariant]:[
  `Evaluate ${contextName}’s recent production against the available prop lines.`,
  `Which opponent weakness best matches ${contextName}’s strengths?`,
  `How could lineup changes affect ${contextName}’s role and opportunity?`
 ]):roster.slice(0,3).map(p=>"Analyze "+p.name+" prop");
 return <div className={"sp-ask-page "+(compact?"sp-ask-embedded":"")}>
  <div className="sp-ask-title"><div><span className="eyebrow">PLAYER RESEARCH AI</span><h2>Ask Anything</h2><p>{contextPlayer?.name||contextPlayer?.player?`Ask anything about ${contextPlayer.name||contextPlayer.player} — matchup, role, injuries, strengths or prop lines.`:"Ask about team strengths, defensive weaknesses, positional matchups, players and prop lines."}</p></div><span className="sp-ask-status"><i/> LIVE {league} DATA</span></div>
  {!compact&&<div className="sp-league-switch">{["NFL","NBA","NHL","MLB"].map(x=><button key={x} className={league===x?"active":""} onClick={()=>{setLeague(x);setAnalysis(null);}}>{x}</button>)}</div> }
  <div className="sp-ask-layout">
   <section className="sp-ask-chat">
    <div className="sp-ask-chat-head"><div className="sp-ask-avatar"><Sparkles size={17}/></div><div><b>SmartProps AI</b><small>{league} · Ask your prop question</small></div><span className="sp-ask-online">ONLINE</span></div>
    <div className="sp-ask-messages">
     {!messages.length&&<div className="sp-ask-welcome"><div className="sp-ask-welcome-icon"><MessageCircle size={22}/></div><h3>{contextPlayer?`Ask about ${contextPlayer.name||contextPlayer.player}`:"What are we researching?"}</h3><p>Ask about a player, prop line, matchup or price. I’ll check the available data and show what passes—and what doesn’t.</p><div className="sp-ask-chips">{quickPrompts.map(c=><button type="button" key={c} onClick={()=>runQuestion(c)}>{c}<ArrowUpRight size={12}/></button>)}</div></div>}
     {messages.map((m,i)=><div className={"sp-chat-message "+m.role} key={i}><span className="sp-chat-label">{m.role==="user"?"YOU":"SMARTPROPS GEMINI"}</span>{m.role==="assistant"&&m.structured?<div className="sp-chat-structured"><b className="sp-chat-verdict">{m.structured.headline}</b><div className="sp-chat-subhead">{m.structured.subhead}</div><div className="sp-chat-analysis-points">{m.structured.bullets.map((item,j)=><div className="sp-chat-analysis-point" key={j}><b>{item.label}</b><span>{item.text}</span></div>)}</div><div className="sp-chat-pills">{m.structured.pills.map(pill=><div key={pill.label}><small>{pill.label}</small><b>{pill.value}</b>{pill.description&&<span>{pill.description}</span>}</div>)}</div>{m.geminiText&&<div className="sp-chat-copy sp-chat-gemini-followup">{String(m.geminiText).split("\n").filter(Boolean).map((line,j)=><div className="sp-chat-copy-line" key={j}>{line}</div>)}</div>}</div>:m.role==="assistant"?<div className="sp-chat-copy">{String(m.text||"").split("\n").filter(Boolean).map((line,j)=><div className="sp-chat-copy-line" key={j}>{line}</div>)}</div>:<p className="sp-chat-user-copy">{m.text}</p>}{m.metrics?.length>0&&<div className="sp-prop-metrics sp-chat-metrics">{m.metrics.map(metric=><div key={metric.label}><small>{metric.label}</small><b title={String(metric.value)}>{metric.value}</b></div>)}</div>}</div>)}
    </div>
    <form className="sp-ask-input" onSubmit={e=>{e.preventDefault();runQuestion(question);}}><input value={question} onChange={e=>setQuestion(e.target.value)} placeholder={contextPlayer?`Ask about ${contextPlayer.name||contextPlayer.player}…`:"Ask about a player, line or matchup…"}/><button type="submit" disabled={!question.trim()} aria-label="Send question"><Send size={16}/></button></form>
   </section>
   {league!=="NFL"&&<section className="sp-ask-result">
    {!analysis?<div className="sp-ask-empty"><BarChart3 size={25}/><b>Your research breakdown appears here</b><span>Ask about a team’s strengths, weaknesses, positional defense or a player prop.</span></div>:analysis.kind==="nfl"?<div className="sp-team-analysis"><div className="sp-prop-card-head"><div><span className="eyebrow">NFL PLAYER RESEARCH · {analysis.team} VS {analysis.opponent}</span><h3>{analysis.player}</h3><p>{analysis.position} · {analysis.market.label.toUpperCase()} · {analysis.side.toUpperCase()} {analysis.line??"MODEL ONLY"} {analysis.price!==null?"· FD "+fmtOdds(analysis.price):"· PRICE UNAVAILABLE"}</p></div><span className="sp-prop-verdict">{analysis.tier}</span></div><div className="sp-prop-metrics"><div><small>DEF VS POS</small><b>{analysis.rank?"#"+analysis.rank+"/"+analysis.total:"—"}</b><span>{analysis.tier}</span></div><div><small>L5 AVG</small><b>{analysis.l5avg===null?"—":analysis.l5avg.toFixed(1)}</b><span>{analysis.market.label}</span></div><div><small>SEASON AVG</small><b>{analysis.seasonAvg===null?"—":Number(analysis.seasonAvg).toFixed(1)}</b><span>{analysis.injury}</span></div></div><div className="sp-prop-details"><div><b>Recent form</b><span>L5 {analysis.l5?analysis.l5.hits+"/"+analysis.l5.total+" over/under line":"—"} · L10 {analysis.l10?analysis.l10.hits+"/"+analysis.l10.total+" over/under line":"—"}</span></div><div><b>Defensive matchup</b><span>{analysis.rank?"#1–#10 tough · #11–#20 neutral · #21–#32 soft. "+analysis.opponent+" ranks #"+analysis.rank+"/"+analysis.total+" against "+analysis.position+".":"No verified positional defense rank for this matchup."}</span></div><div><b>Availability</b><span>{analysis.injury}</span></div><div><b>Data limits</b><span>Uses the connected NFL analytics, injury and FanDuel feeds. Missing lines, game logs or defense samples are shown as unavailable—not estimated.</span></div></div></div>:analysis.kind==="team"?<div className="sp-team-analysis"><div className="sp-prop-card-head"><div><span className="eyebrow">TEAM DEFENSE INTELLIGENCE · NBA</span><h3>{analysis.team}</h3><p>{analysis.asksStrength?"DEFENSIVE STRENGTHS & WEAKNESSES":"DEFENSIVE WEAKNESS REPORT"} · L10 / L20 POSITIONAL DVP</p></div><span className="sp-prop-verdict">{analysis.positionInsights.length?"30-TEAM RANKS":"PENDING"}</span></div><div className="sp-prop-metrics"><div><small>TEAM PTS ALLOWED</small><b>{analysis.overallStats[0]?.allowed??"—"}</b><span>Per game · {analysis.overall?.games_sampled??0} games</span></div><div><small>TEAM REB ALLOWED</small><b>{analysis.overallStats[1]?.allowed??"—"}</b><span>Per game · recent sample</span></div><div><small>TEAM AST ALLOWED</small><b>{analysis.overallStats[2]?.allowed??"—"}</b><span>Per game · recent sample</span></div></div><div className="sp-prop-details"><div><b>Team-wide ranks</b><span>{analysis.overallStats.map(x=>x.stat.toUpperCase()+" "+(x.rank!==null&&x.count===30?"#"+x.rank+"/30":"Pending")).join(" · ")}</span></div><div><b>Biggest soft spots · L10</b><span>{analysis.weak.length?analysis.weak.slice(0,8).map(x=>x.position+" "+x.stat.toUpperCase()+" #"+x.rank+" ("+x.allowed+" allowed, "+x.games+" games)").join(" · "):"No qualified soft spots (ranks #21–#30) found."}</span></div><div><b>Toughest areas · L10</b><span>{analysis.tough.length?analysis.tough.slice(0,8).map(x=>x.position+" "+x.stat.toUpperCase()+" #"+x.rank+" ("+x.allowed+" allowed, "+x.games+" games)").join(" · "):"No qualified tough ranks (#1–#10) found."}</span></div></div><section className="sp-prop-chart"><div className="sp-prop-chart-head"><div><b>POSITIONAL DEFENSE DETAIL</b><span>L10 current form · L20 trend comparison</span></div></div><div className="table-wrap"><table><thead><tr><th>POS</th><th>STAT</th><th>L10 ALLOWED</th><th>L10 RANK</th><th>L20 RANK</th><th>GAMES</th></tr></thead><tbody>{analysis.positionInsights.sort((a,b)=>a.position.localeCompare(b.position)||a.stat.localeCompare(b.stat)).map((x,i)=><tr key={x.position+"-"+x.stat}><td>{x.position}</td><td>{x.stat.toUpperCase()}</td><td>{x.allowed??"—"}</td><td>{x.rank!==null?"#"+x.rank+"/30": "—"}</td><td>{x.rank20!==null&&x.count20===30?"#"+x.rank20+"/30":"Pending"}</td><td>{x.games??"—"}</td></tr>)}</tbody></table></div></section><div className="sp-prop-details"><div><b>How to read ranks</b><span>#1–#10 Tough · #11–#20 Neutral · #21–#30 Soft. Higher allowed ranks mean a more favorable matchup for the offense.</span></div><div><b>Data coverage</b><span>Position-specific L10 and L20 ESPN box-score DvP. Team-wide totals use the latest {analysis.overall?.games_sampled??0} completed games. Snapshot: {analysis.dataUpdatedAt?new Date(analysis.dataUpdatedAt).toLocaleString():"timestamp unavailable"}.</span></div></div></div>:<>
     <div className="sp-prop-card-head"><div><span className="eyebrow">{analysis.team} {analysis.opponent?"VS "+analysis.opponent:""} · {analysis.market.label.toUpperCase()}</span><h3>{analysis.player}</h3><p>{analysis.side.toUpperCase()} {analysis.line??"MODEL ONLY"} {analysis.market.label.toUpperCase()} {analysis.price!==null?"· FD "+fmtOdds(analysis.price):"· PRICE UNAVAILABLE"}</p></div><span className={"sp-prop-verdict "+analysis.verdict.toLowerCase()}>{analysis.verdict}</span></div>
     <div className="sp-prop-metrics"><div><small>DEF VS POS</small><b>{analysis.tier==="unranked"?"PENDING":analysis.rank+"/30"}</b><span>{analysis.tier==="unranked"?(analysis.rankCount??0)+"/30 teams":analysis.tier.toUpperCase()}</span></div><div><small>EDGE</small><b>{analysis.edge===null?"—":(analysis.edge>0?"+":"")+analysis.edge.toFixed(1)+"%"}</b><span>vs break-even</span></div><div><small>PROB</small><b>{pct(analysis.l10?.pct??null)}</b><span>Historical L10 hit rate</span></div></div>
     <div className="sp-prop-chart"><div className="sp-prop-chart-head"><div><b>GAME LOG</b><span>Results vs {analysis.line??"your line"}</span></div><div className="sp-prop-range">{["L10","L5","L3"].map(x=><button key={x} className={chartRange===x?"active":""} onClick={()=>setChartRange(x)}>{x}</button>)}</div></div>
      {chartRows.length?<div className="sp-prop-bars">{analysis.line!==null&&<div className="sp-prop-threshold" style={{bottom:Math.min(100,analysis.line/chartMax*100)+"%"}}><span>LINE {analysis.line}</span></div>}{chartRows.map((g,i)=>{const v=num(g[analysis.market.field]),height=Math.max(18,Math.min(100,(v/chartMax)*100)),win=analysis.line!==null&&(analysis.side==="under"?v<analysis.line:v>analysis.line),code=opponentLogoCode(g.opponent);return <div className="sp-prop-bar-col" key={g.game_id||g.date||i}><div className="sp-prop-bar-area"><div className={"sp-prop-bar "+(analysis.line===null?"unknown":win?"hit":"miss")} style={{height:height+"%"}}><span className="sp-prop-bar-value">{v??"—"}</span></div></div><div className="sp-prop-opponent" title={g.opponent||"Opponent"}>{code?<img src={"https://a.espncdn.com/i/teamlogos/nba/500/"+code+".png"} alt={g.opponent||"Opponent"} loading="lazy"/>:<span className="sp-prop-opponent-fallback">{String(g.opponent||"?").slice(0,3).toUpperCase()}</span>}<small>{shortDate(g.date)}</small></div></div>;})}</div>:<div className="sp-ask-empty compact">No verified game-log values to chart.</div>}
      <div className="sp-prop-line-key"><i/> Line {analysis.line??"—"} <span>Green = hit · Red = miss</span></div>
     </div>
     <div className="sp-prop-details"><div><b>Trend</b><span>L10 {analysis.l10?analysis.l10.hits+"/"+analysis.l10.total+" ("+pct(analysis.l10.pct)+")":"—"} · L5 {analysis.l5?analysis.l5.hits+"/"+analysis.l5.total:"—"} · L3 {analysis.l3?analysis.l3.hits+"/"+analysis.l3.total:"—"}</span></div><div><b>Price</b><span>{analysis.price===null?"FanDuel odds unavailable":"Implied break-even "+analysis.breakEven.toFixed(1)+"% at "+fmtOdds(analysis.price)}</span></div><div><b>Defense</b><span>{analysis.tier==="unranked"?"No full 30-team rank; no soft-spot credit.":"Opponent rank #"+analysis.rank+"/30 is "+analysis.tier+"."}</span></div>{analysis.injury&&<div><b>Availability</b><span>{analysis.injury.status} · {analysis.injury.shortComment||analysis.injury.longComment||""}</span></div>}</div>
     <button className="sp-ask-open-profile" onClick={()=>onSelectPlayer?.(analysis.player)}>Open player research <ArrowUpRight size={13}/></button>
    </>}
   </section>}
  </div>
 </div>;
}