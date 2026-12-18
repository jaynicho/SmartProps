const num=v=>v===null||v===undefined||v===""?null:Number.isFinite(Number(v))?Number(v):null;
const norm=s=>String(s||"").normalize("NFKD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
const metricNames={player_points:"points",player_rebounds:"rebounds",player_assists:"assists",player_points_alternate:"points",player_rebounds_alternate:"rebounds",player_assists_alternate:"assists"};
const stat=(g,m)=>num(g?.[m]??g?.stats?.[m]);
const avg=a=>a.length?Number((a.reduce((x,y)=>x+y,0)/a.length).toFixed(2)):null;
const americanProbability=o=>o>0?100/(o+100):(-o)/((-o)+100);
function injuryFor(items,id,name){for(const group of items||[])for(const injury of group.injuries||[]){if(String(injury.athlete?.id||injury.id)===String(id)||norm(injury.athlete?.displayName)===norm(name))return injury;}return null;}
function statusBlocked(injury){if(!injury)return false;const s=String(injury.status||"").toLowerCase(),f=String(injury.details?.fantasyStatus?.abbreviation||"").toLowerCase();return /out|doubtful|questionable|day.to.day|game.time|suspend|inactive/.test(s)||["gtd","out","d","q","o"].includes(f);}
function buildDailySlate(nba,odds,options={}){
 const minOdds=num(options.minOdds)??-180,maxOdds=num(options.maxOdds)??150,minMinutes=num(options.minMinutes)??22,now=num(options.now)??Date.now(),maxAgeMs=num(options.maxAgeMs)??2*60*60*1000;
 const feeds=nba?.feeds||{},roster=feeds.rosters?.players||[],logs=feeds.season_gamelogs?.players||[],teams=feeds.teams?.teams||[],dvpRows=feeds.position_defense?.teams||[],injuries=feeds.injuries?.items||[],events=feeds.scoreboard?.events||[];
 const teamAlias=new Map();for(const t of teams){for(const x of [t.displayName,t.name,t.location,t.nickname,t.shortDisplayName,t.abbreviation])if(x)teamAlias.set(norm(x),t.abbreviation);}
 const rosterByName=new Map(roster.map(p=>[norm(p.name),p])),logsById=new Map(logs.map(p=>[String(p.player_id),p])),dvpByTeamPos=new Map(dvpRows.map(r=>[norm(r.team)+"|"+String(r.position||"").toUpperCase(),r]));
 const fresh=odds?.ok===true&&Number.isFinite(Date.parse(odds.updated_at))&&now-Date.parse(odds.updated_at)>=0&&now-Date.parse(odds.updated_at)<=maxAgeMs;
 const schedule=events.filter(e=>{const d=Date.parse(e.date||e.competitions?.[0]?.date||"");const status=String(e.status?.type?.name||e.status?.type||e.status||"").toLowerCase();return d>=now&&(!status||/scheduled|pre|upcoming/.test(status));});
 const slateTeams=new Set(schedule.flatMap(e=>(e.competitions?.[0]?.competitors||[]).map(c=>norm(c.team?.displayName||c.team?.name||""))));
 const softSpots=[];for(const row of dvpRows){for(const metric of ["points","rebounds","assists"]){const rank=num(row[metric+"_allowed_rank_l10"]),sample=num(row[metric+"_games_l10"]);if(rank!==null&&sample>=10)softSpots.push({team:row.team,position:row.position,metric,rank,sampleGames:sample,allowedPerGame:num(row[metric+"_allowed_l10"])});}}
 softSpots.sort((a,b)=>b.rank-a.rank);
 const candidates=[];
 if(fresh){for(const event of odds.events||[]){const eventDate=Date.parse(event.commence_time||"");if(!eventDate||eventDate<now)continue;const home=norm(event.home_team),away=norm(event.away_team);if(!slateTeams.has(home)&&!slateTeams.has(away))continue;
  for(const outcome of event.outcomes||[]){const market=String(outcome.provider_market||outcome.market||"").toLowerCase(),metric=metricNames[market];if(!metric||String(outcome.side||"").toLowerCase()!=="over"||String(outcome.line_type||"main").toLowerCase()!=="main")continue;
   const player=rosterByName.get(norm(outcome.player));if(!player)continue;const team=player.team_abbreviation||teamAlias.get(norm(player.team));if(!team)continue;
   const homeAbbr=teamAlias.get(home)||teamAlias.get(norm(event.home_team)),awayAbbr=teamAlias.get(away)||teamAlias.get(norm(event.away_team));const opponent=team===homeAbbr?awayAbbr:team===awayAbbr?homeAbbr:null;if(!opponent)continue;
   const log=logsById.get(String(player.id));if(!log)continue;const games=(log.games||[]).slice().sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));const vals=games.map(g=>stat(g,metric));const l5=vals.slice(0,5),l10=vals.slice(0,10),mins=games.slice(0,5).map(g=>num(g.minutes)).filter(v=>v!==null);const line=num(outcome.line),price=num(outcome.odds);if(line===null||price===null||price<minOdds||price>maxOdds)continue;
   const injury=injuryFor(injuries,player.id,player.name);if(statusBlocked(injury))continue;
   const valid5=l5.filter(v=>v!==null),valid10=l10.filter(v=>v!==null);if(num(log.games_played)<10||valid5.length!==5||valid10.length!==10||mins.length!==5||avg(mins)<minMinutes||mins.filter(m=>m<18).length>1)continue;
   const decided=valid10.filter(v=>v!==line),hits=decided.filter(v=>v>line).length,hitRate=decided.length?hits/decided.length*100:null;if(hitRate===null)continue;
   const season=games.map(g=>stat(g,metric)).filter(v=>v!==null),dvp=dvpByTeamPos.get(norm(event.home_team===player.team?event.away_team:event.home_team)+"|"+String(player.position||"").toUpperCase())||dvpRows.find(r=>norm(r.team)===norm(opponent)&&String(r.position||"").toUpperCase()===String(player.position||"").toUpperCase());
   const dvpRank=num(dvp?.[metric+"_allowed_rank_l10"]),l5Score=Math.max(0,Math.min(100,50+(avg(valid5)-line)*5)),l10Score=Math.max(0,Math.min(100,50+(avg(valid10)-line)*5+(hitRate-50)*0.5)),formScore=(l5Score*35+l10Score*25)/60,minutesScore=Math.max(0,Math.min(100,avg(mins)*2.5-(mins.filter(m=>m<20).length*8))),dvpScore=dvpRank===null?50:Math.max(0,Math.min(100,50+(dvpRank-15)*3)),oddsScore=Math.max(0,Math.min(100,100-(Math.abs(price+100)/4)));
   const score=Number((formScore*.60+minutesScore*.20+dvpScore*.12+oddsScore*.08).toFixed(1));
   candidates.push({id:[player.id,metric,line].join("-"),playerId:String(player.id),playerName:player.name,team:player.team,opponent,position:player.position,metric,line,odds:price,side:"over",sportsbook:"FanDuel",lastUpdate:outcome.last_update,availability:injury?"Injury report listed; status reviewed":"No adverse ESPN injury listing",l5:avg(valid5),l10:avg(valid10),l10HitRate:Number(hitRate.toFixed(1)),seasonAverage:avg(season),seasonGames:num(log.games_played),minutesL5:avg(mins),lowMinuteGames:mins.filter(m=>m<18).length,dvpRank,score,scoreBreakdown:{l5Form:Number(l5Score.toFixed(1)),l10Form:Number(l10Score.toFixed(1)),recentForm:Number(formScore.toFixed(1)),minutesStability:Number(minutesScore.toFixed(1)),dvp:Number(dvpScore.toFixed(1)),oddsValue:Number(oddsScore.toFixed(1))}});
  }
 }}
 candidates.sort((a,b)=>b.score-a.score);const seen=new Set(),qualifyingProps=candidates.filter(p=>{if(seen.has(p.playerId))return false;seen.add(p.playerId);return true;});
 const playerAdvantages=qualifyingProps.map(p=>({playerId:p.playerId,playerName:p.playerName,team:p.team,position:p.position,opponent:p.opponent,advantages:[{metric:p.metric,dvpRank:p.dvpRank,l5:p.l5,l10:p.l10,l20:null,seasonAverage:p.seasonAverage}]}));
 return {softSpots,playerAdvantages,qualifyingProps,status:!fresh?"live_lines_stale_or_unavailable":qualifyingProps.length?"ready":"no_qualifying_play_today",updatedAt:odds?.updated_at||null,rules:{oversOnly:true,markets:["points","rebounds","assists"],minOdds,maxOdds,minSeasonGames:10,minL5Minutes:minMinutes,minL5Games:5,minL10Games:10,maxLowMinuteGames:1,maxAgeHours:maxAgeMs/3600000,weights:{recentForm:.6,minutesStability:.2,dvp:.12,oddsValue:.08}}};
}
export {buildDailySlate};
