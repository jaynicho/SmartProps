import { useCallback, useEffect, useState } from "react";
const BASE = import.meta.env.BASE_URL || "/";
const urlFor = (path) => BASE.replace(/\/$/, "") + "/" + path.replace(/^\//, "");
async function getJson(path, signal) {
  const response = await fetch(urlFor(path) + "?v=" + Date.now(), { cache: "no-store", signal });
  if (!response.ok) throw new Error(path + " returned HTTP " + response.status);
  return response.json();
}
export function useLiveProps() {
  const [snapshot, setSnapshot] = useState(null);
  const [odds, setOdds] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [nba, oddsResult] = await Promise.allSettled([getJson("data/nba.json"), getJson("data/odds.json")]);
      if (nba.status !== "fulfilled") throw nba.reason;
      setSnapshot(nba.value);
      setOdds(oddsResult.status === "fulfilled" ? oddsResult.value : null);
    } catch (err) { setError(err.message || "Unable to load NBA snapshot."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const bdlProxy = import.meta.env.VITE_BDL_PROXY_URL;
  const [bdlStatus, setBdlStatus] = useState(bdlProxy ? "checking proxy" : "not configured; ESPN fallback active");
  useEffect(() => {
    if (!bdlProxy) return;
    let active = true;
    fetch(bdlProxy, { headers: { Accept: "application/json" } })
      .then(r => { if (!r.ok) throw new Error("Proxy HTTP " + r.status); return r.json(); })
      .then(() => { if (active) setBdlStatus("connected"); })
      .catch(() => { if (active) setBdlStatus("proxy unavailable; ESPN fallback active"); });
    return () => { active = false; };
  }, [bdlProxy]);
  return { snapshot, odds, loading, error, refresh, bdlStatus };
}