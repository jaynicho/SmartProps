import { useCallback, useEffect, useState } from "react";
const BASE=import.meta.env.BASE_URL||"/";
const SHOTCHART_API=(import.meta.env.VITE_SHOTCHART_API_URL||"https://smartprop-shotcharts.jaynicho1994.workers.dev").replace(/\/$/,"");
const urlFor=path=>BASE.replace(/\/$/,"")+"/"+path.replace(/^\//,"");
async function getJson(path,{fresh=false}={}){
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),30000);
 try{
  // NBA lineups are published as a static GitHub Pages snapshot. Always
  // bypass the browser cache and add a cache-busting URL so a prior
  // LINEUP NOT POSTED payload cannot survive a successful data refresh.
  const r=await fetch(urlFor(path)+"?v="+Date.now(),{cache:"no-store",signal:controller.signal});
  if(!r.ok)throw new Error(path+" returned HTTP "+r.status);
  return await r.json();
 }finally{clearTimeout(timer);}
}
export function useLiveProps(){
 const [snapshot,setSnapshot]=useState(null),[odds,setOdds]=useState(null),[shotcharts,setShotcharts]=useState(null),[zoneDefense,setZoneDefense]=useState(null),[playerZoneProfiles,setPlayerZoneProfiles]=useState(null),[reboundAssistEvents,setReboundAssistEvents]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const refresh=useCallback(async({silent=false}={})=>{
  if(!silent)setLoading(true);
  setError("");
  // The main page only needs the NBA snapshot. Optional research feeds
  // must never hold the entire application on the loading screen.
  const optional=[
   ["data/odds.json",setOdds],["data/shotcharts.json",setShotcharts],
   ["data/zone_defense.json",setZoneDefense],["data/player_zone_profiles.json",setPlayerZoneProfiles],["data/rebound_assist_events.json",setReboundAssistEvents]
  ];
  for(const [path,setter] of optional){
   getJson(path,{fresh:silent}).then(setter).catch(()=>{});
  }
  try{
   const nba=await getJson("data/nba.json",{fresh:silent});
   setSnapshot(nba);
  }catch(e){setError(e.name==="AbortError"?"NBA data request timed out. Please refresh to retry.":e.message||"Unable to load NBA snapshot.");}
  finally{if(!silent)setLoading(false);}
 },[]);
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
 return {snapshot,odds,shotcharts,zoneDefense,playerZoneProfiles,reboundAssistEvents,loading,error,refresh,bdlStatus,getBdlStats,getPlayerShotChart,getTeamDefenseChart,getLeagueDefenseZones,shotchartApiConfigured:Boolean(SHOTCHART_API)};
}