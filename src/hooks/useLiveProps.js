import { useCallback, useEffect, useState } from "react";
const BASE=import.meta.env.BASE_URL||"/";
const SHOTCHART_API=(import.meta.env.VITE_SHOTCHART_API_URL||"https://smartprop-shotcharts.jaynicho1994.workers.dev").replace(/\/$/,"");
const urlFor=path=>BASE.replace(/\/$/,"")+"/"+path.replace(/^\//,"");
async function getJson(path){const r=await fetch(urlFor(path)+"?v="+Date.now(),{cache:"no-store"});if(!r.ok)throw new Error(path+" returned HTTP "+r.status);return r.json();}
export function useLiveProps(){
 const [snapshot,setSnapshot]=useState(null),[odds,setOdds]=useState(null),[shotcharts,setShotcharts]=useState(null),[zoneDefense,setZoneDefense]=useState(null),[playerZoneProfiles,setPlayerZoneProfiles]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const refresh=useCallback(async({silent=false}={})=>{if(!silent)setLoading(true);setError("");try{const [nba,oddsResult,shotResult,zoneResult,playerZoneResult]=await Promise.allSettled([getJson("data/nba.json"),getJson("data/odds.json"),getJson("data/shotcharts.json"),getJson("data/zone_defense.json"),getJson("data/player_zone_profiles.json")]);if(nba.status!=="fulfilled")throw nba.reason;setSnapshot(nba.value);setOdds(oddsResult.status==="fulfilled"?oddsResult.value:null);setShotcharts(shotResult.status==="fulfilled"?shotResult.value:null);setZoneDefense(zoneResult.status==="fulfilled"?zoneResult.value:null);setPlayerZoneProfiles(playerZoneResult.status==="fulfilled"?playerZoneResult.value:null);}catch(e){setError(e.message||"Unable to load NBA snapshot.");}finally{if(!silent)setLoading(false);}},[]);
 useEffect(()=>{
  refresh();
  // The GitHub Actions collectors refresh the underlying NBA snapshot hourly
  // and FanDuel props every 30 minutes. Poll static snapshots without a full
  // loading screen so the Best Bets board recalculates automatically.
  const interval=window.setInterval(()=>refresh({silent:true}),5*60*1000);
  const onVisibility=()=>{if(document.visibilityState==="visible")refresh({silent:true});};
  document.addEventListener("visibilitychange",onVisibility);
  return ()=>{window.clearInterval(interval);document.removeEventListener("visibilitychange",onVisibility);};
 },[refresh]);
 const bdlProxy=import.meta.env.VITE_BDL_PROXY_URL||"/api/balldontlie";
 const getBdlStats=useCallback(async(playerName,season="2026")=>{const u=new URL(bdlProxy,window.location.origin);u.searchParams.set("player_name",playerName);u.searchParams.set("season",season);const r=await fetch(u,{headers:{Accept:"application/json"}});const body=await r.json();if(!r.ok)throw new Error(body.error||"BallDontLie request failed.");return body;},[bdlProxy]);
 const getPlayerShotChart=useCallback(async(playerName,season=2027)=>{if(!SHOTCHART_API)throw new Error("On-demand shot charts are not connected yet. Finish the Cloudflare Worker setup.");const u=new URL(SHOTCHART_API+"/api/player-chart");u.searchParams.set("name",playerName);u.searchParams.set("season",String(season));const r=await fetch(u,{headers:{Accept:"application/json"}});const body=await r.json();if(!r.ok)throw new Error(body.error||"Player shot chart request failed.");return body;},[]);
 const getTeamDefenseChart=useCallback(async(team,season=2027)=>{if(!SHOTCHART_API)throw new Error("On-demand shot charts are not connected yet. Finish the Cloudflare Worker setup.");const u=new URL(SHOTCHART_API+"/api/team-defense-chart");u.searchParams.set("team",team);u.searchParams.set("season",String(season));const r=await fetch(u,{headers:{Accept:"application/json"}});const body=await r.json();if(!r.ok)throw new Error(body.error||"Opponent defense chart request failed.");return body;},[]);
 const getLeagueDefenseZones=useCallback(async(season=2027)=>{if(!SHOTCHART_API)throw new Error("League defense rankings are not connected.");const u=new URL(SHOTCHART_API+"/api/league-defense-zones");u.searchParams.set("season",String(season));const r=await fetch(u,{headers:{Accept:"application/json"}});const body=await r.json();if(!r.ok)throw new Error(body.error||"League defense ranking request failed.");return body;},[]);
 const bdlStatus=import.meta.env.VITE_BDL_PROXY_URL?"Custom server proxy configured":"ESPN fallback on GitHub Pages";
 return {snapshot,odds,shotcharts,zoneDefense,playerZoneProfiles,loading,error,refresh,bdlStatus,getBdlStats,getPlayerShotChart,getTeamDefenseChart,getLeagueDefenseZones,shotchartApiConfigured:Boolean(SHOTCHART_API)};
}