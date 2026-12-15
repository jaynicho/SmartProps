import { useCallback, useEffect, useState } from "react";
const BASE=import.meta.env.BASE_URL||"/";
const urlFor=path=>BASE.replace(/\/$/,"")+"/"+path.replace(/^\//,"");
async function getJson(path){const r=await fetch(urlFor(path)+"?v="+Date.now(),{cache:"no-store"});if(!r.ok)throw new Error(path+" returned HTTP "+r.status);return r.json();}
export function useLiveProps(){
 const [snapshot,setSnapshot]=useState(null),[odds,setOdds]=useState(null),[shotcharts,setShotcharts]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const refresh=useCallback(async()=>{setLoading(true);setError("");try{const [nba,oddsResult,shotResult]=await Promise.allSettled([getJson("data/nba.json"),getJson("data/odds.json"),getJson("data/shotcharts.json")]);if(nba.status!=="fulfilled")throw nba.reason;setSnapshot(nba.value);setOdds(oddsResult.status==="fulfilled"?oddsResult.value:null);setShotcharts(shotResult.status==="fulfilled"?shotResult.value:null);}catch(e){setError(e.message||"Unable to load NBA snapshot.");}finally{setLoading(false);}},[]);
 useEffect(()=>{refresh();},[refresh]);
 const bdlProxy=import.meta.env.VITE_BDL_PROXY_URL||"/api/balldontlie";
 const getBdlStats=useCallback(async(playerName,season="2026")=>{const u=new URL(bdlProxy,window.location.origin);u.searchParams.set("player_name",playerName);u.searchParams.set("season",season);const r=await fetch(u,{headers:{Accept:"application/json"}});const body=await r.json();if(!r.ok)throw new Error(body.error||"BallDontLie request failed.");return body;},[bdlProxy]);
 const bdlStatus=import.meta.env.VITE_BDL_PROXY_URL?"Custom server proxy configured":"Vercel serverless proxy available; ESPN fallback on GitHub Pages";
 return {snapshot,odds,shotcharts,loading,error,refresh,bdlStatus,getBdlStats};
}