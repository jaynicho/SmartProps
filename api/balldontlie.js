export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  const key=process.env.BALLDONTLIE_API_KEY;
  if(!key)return res.status(503).json({error:"BALLDONTLIE_API_KEY is not configured in Vercel environment variables."});
  const name=String(req.query.player_name||"").trim(),season=String(req.query.season||"2026");
  if(!name)return res.status(400).json({error:"player_name is required."});
  try{
    const lookup=new URL("https://api.balldontlie.io/v1/players");lookup.searchParams.set("search",name);
    const lookupRes=await fetch(lookup,{headers:{Authorization:key,Accept:"application/json"}}),lookupBody=await lookupRes.json();
    if(!lookupRes.ok)return res.status(lookupRes.status).json({error:lookupBody?.message||"Player lookup failed."});
    const rows=lookupBody.data||[],player=rows.find(p=>(p.first_name+" "+p.last_name).toLowerCase()===name.toLowerCase())||rows[0];
    if(!player)return res.status(404).json({error:"Player not found in BallDontLie."});
    const stats=new URL("https://api.balldontlie.io/v1/stats");stats.searchParams.append("player_ids[]",String(player.id));stats.searchParams.append("seasons[]",season);stats.searchParams.set("per_page","25");
    const statsRes=await fetch(stats,{headers:{Authorization:key,Accept:"application/json"}}),body=await statsRes.json();
    if(!statsRes.ok)return res.status(statsRes.status).json({error:body?.message||"BallDontLie stats endpoint unavailable on this plan."});
    return res.status(200).json({player,data:body.data||[],meta:body.meta||{}});
  }catch(e){return res.status(502).json({error:e.message||"BallDontLie upstream unavailable."});}
}