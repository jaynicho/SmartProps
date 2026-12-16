/**
 * Soft spots first -> player advantages second -> verified over props last.
 * ESPN positional ranks: #1 toughest, #30 softest. Broad G/F/C groups only.
 */
const number = value => value === null || value === undefined || value === "" ? null : Number.isFinite(Number(value)) ? Number(value) : null;
const statValue = (row, metric) => number(row?.[metric] ?? row?.stats?.[metric]);
function windows(games, metric, line = null) {
  const valid = games.map(g => statValue(g, metric)).filter(v => v !== null), result = {};
  for (const n of [5,10,15,20]) {
    const sample=valid.slice(0,n), decided=line===null?[]:sample.filter(v=>v!==line), hits=line===null?[]:decided.filter(v=>v>line);
    result["L"+n]={games:sample.length,average:sample.length?Number((sample.reduce((a,b)=>a+b,0)/sample.length).toFixed(2)):null,hits:line===null?null:hits.length,hitRate:line===null?null:decided.length?Math.round(hits.length/decided.length*100):null};
  }
  return result;
}
export function buildDailySlate(nbaData, options = {}) {
  const maxSoftRank=Math.max(1,Math.min(30,Number(options.maxSoftRank??10))), minGames=Math.max(1,Number(options.minGames??5)), minHitRateL10=Number(options.minHitRateL10??60), minOdds=Number(options.minOdds??-200);
  if(!Array.isArray(nbaData?.players)||!nbaData?.dvp)return{softSpots:[],playerAdvantages:[],qualifyingProps:[],status:"unavailable"};
  const softSpots=[];
  for(const [position,teams] of Object.entries(nbaData.dvp))for(const [team,row] of Object.entries(teams||{}))for(const [metric,value] of Object.entries(row.metrics||{})){
    const rank=number(value.rank),sample=number(value.sampleGames??row.gamesSampled);
    if(rank!==null&&rank>=31-maxSoftRank&&rank<=30&&sample>=minGames)softSpots.push({team,position,metric,rank,allowedPerGame:number(value.allowedPerGame),sampleGames:sample});
  }
  softSpots.sort((a,b)=>b.rank-a.rank||(b.allowedPerGame??-Infinity)-(a.allowedPerGame??-Infinity));
  const playerAdvantages=[];
  for(const player of nbaData.players){
    const opponent=player.nextGame?.opponentName||player.matchup?.opponent;
    if(!opponent||!player.team)continue;
    const defense=player.matchup?.dvp||nbaData.dvp[String(player.position||"").toUpperCase()]?.[opponent];
    if(!defense)continue;
    const advantages=[];
    for(const [metric,value] of Object.entries(defense.metrics||{})){
      const rank=number(value.rank),sample=number(value.sampleGames??defense.gamesSampled);
      if(rank===null||rank<31-maxSoftRank||sample<minGames)continue;
      const recent=windows(player.games||[],metric),season=(player.games||[]).map(g=>statValue(g,metric)).filter(v=>v!==null);
      if(recent.L10.average===null)continue;
      advantages.push({metric,dvpRank:rank,allowedPerGame:number(value.allowedPerGame),opponentSampleGames:sample,l5:recent.L5.average,l10:recent.L10.average,l15:recent.L15.average,l20:recent.L20.average,seasonAverage:season.length?Number((season.reduce((a,b)=>a+b,0)/season.length).toFixed(2)):null});
    }
    if(advantages.length)playerAdvantages.push({playerId:player.playerId,playerName:player.name,team:player.team,position:player.position,opponent,nextGame:player.nextGame||null,advantages:advantages.sort((a,b)=>b.dvpRank-a.dvpRank)});
  }
  playerAdvantages.sort((a,b)=>Math.max(...b.advantages.map(x=>x.dvpRank))-Math.max(...a.advantages.map(x=>x.dvpRank)));
  const qualifyingProps=(Array.isArray(nbaData.props)?nbaData.props:[]).filter(prop=>{
    const market=String(prop.metric||prop.market||"").toLowerCase();
    if(["3pm","threes","player_threes","three_pointers_made"].includes(market)||String(prop.side||"over").toLowerCase()!=="over")return false;
    const odds=number(prop.odds),line=number(prop.line),player=nbaData.players.find(p=>String(p.playerId)===String(prop.playerId));
    if(odds===null||odds<minOdds||line===null||!player)return false;
    const metric=market.replace(/^player_/,"").replace(/s$/,"");
    const hit=windows(player.games||[],metric,line).L10;
    return hit.games>=5&&hit.hitRate!==null&&hit.hitRate>=minHitRateL10;
  }).map(prop=>({...prop,side:"over"}));
  return{softSpots,playerAdvantages,qualifyingProps,status:qualifyingProps.length?"ready":"matchups_only_no_qualifying_verified_lines",rules:{oversOnly:true,noDuplicatePlayers:true,excludedMarkets:["3pm"],minOdds}};
}
