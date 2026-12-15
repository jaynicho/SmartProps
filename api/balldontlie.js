export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  const key = process.env.BALLDONTLIE_API_KEY;
  if (!key) return res.status(503).json({ error: "BALLDONTLIE_API_KEY is not configured on the server." });
  const playerId = String(req.query.player_id || "");
  const season = String(req.query.season || "2026");
  if (!/^\d+$/.test(playerId)) return res.status(400).json({ error: "A numeric player_id query parameter is required." });
  const url = new URL("https://api.balldontlie.io/v1/stats");
  url.searchParams.append("player_ids[]", playerId);
  url.searchParams.append("seasons[]", season);
  url.searchParams.set("per_page", "25");
  try {
    const response = await fetch(url, { headers: { Authorization: key, Accept: "application/json" } });
    const body = await response.json();
    if (!response.ok) return res.status(response.status).json({ error: body?.message || "BallDontLie request failed." });
    return res.status(200).json(body);
  } catch (error) {
    return res.status(502).json({ error: error.message || "BallDontLie upstream unavailable." });
  }
}