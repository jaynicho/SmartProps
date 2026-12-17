const normalize = value => String(value || "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const phraseIn = (text, phrase) => (" " + text + " ").includes(" " + phrase + " ");

const TEAM_ALIASES = {
  "Atlanta Hawks":["atlanta","hawks","atl"],"Boston Celtics":["boston","celtics","bos"],
  "Brooklyn Nets":["brooklyn","nets","bkn"],"Charlotte Hornets":["charlotte","hornets","cha"],
  "Chicago Bulls":["chicago","bulls","chi"],"Cleveland Cavaliers":["cleveland","cavs","cavaliers","cle"],
  "Dallas Mavericks":["dallas","mavs","mavericks","dal"],"Denver Nuggets":["denver","nuggets","den"],
  "Detroit Pistons":["detroit","pistons","det"],"Golden State Warriors":["golden state","warriors","gsw","dubs"],
  "Houston Rockets":["houston","rockets","hou"],"Indiana Pacers":["indiana","pacers","ind"],
  "LA Clippers":["la clippers","los angeles clippers","clippers","lac"],
  "Los Angeles Clippers":["la clippers","los angeles clippers","clippers","lac"],
  "Los Angeles Lakers":["la lakers","los angeles lakers","lakers","lal"],
  "Memphis Grizzlies":["memphis","grizzlies","grizz","mem"],"Miami Heat":["miami","heat","mia"],
  "Milwaukee Bucks":["milwaukee","bucks","mil"],"Minnesota Timberwolves":["minnesota","timberwolves","wolves","min"],
  "New Orleans Pelicans":["new orleans","pelicans","nop"],"New York Knicks":["new york","knicks","nyk"],
  "Oklahoma City Thunder":["oklahoma city","okc","thunder"],"Orlando Magic":["orlando","magic","orl"],
  "Philadelphia 76ers":["philadelphia","sixers","76ers","phi"],"Phoenix Suns":["phoenix","suns","phx"],
  "Portland Trail Blazers":["portland","trail blazers","blazers","por"],"Sacramento Kings":["sacramento","kings","sac"],
  "San Antonio Spurs":["san antonio","spurs","sas"],"Toronto Raptors":["toronto","raptors","tor"],
  "Utah Jazz":["utah","jazz","uta"],"Washington Wizards":["washington","wizards","was"]
};

const PLAYER_ALIASES = {
  "Anthony Edwards":["ant","ant man","ant-man"],"Nikola Jokic":["joker","the joker","jokic"],
  "Stephen Curry":["steph","chef curry","steph curry"],"Kevin Durant":["kd"],
  "LeBron James":["bron","king james","lebron"],"Luka Doncic":["luka magic","luka"],
  "Giannis Antetokounmpo":["giannis","greek freak"],"Shai Gilgeous-Alexander":["sga","shai"],
  "Victor Wembanyama":["wemby","alien"],"Jayson Tatum":["jt","tatum"],
  "Jaylen Brown":["jb","jaylen"],"Devin Booker":["book","d book","dbook","booker"],
  "Damian Lillard":["dame","dame time"],"Ja Morant":["ja"],"Trae Young":["trae"],
  "Donovan Mitchell":["spida","spida mitchell"],"Karl-Anthony Towns":["kat","k a t"],
  "Kyrie Irving":["uncle drew","kyrie"],"James Harden":["the beard","harden"],
  "Joel Embiid":["joel","embiid"],"Tyrese Maxey":["maxey"],"Jalen Brunson":["brunson"],
  "De'Aaron Fox":["fox"],"Domantas Sabonis":["sabonis"],"Zion Williamson":["zion"],
  "LaMelo Ball":["lamelo"],"Chet Holmgren":["chet"],"Paolo Banchero":["paolo"],
  "Kawhi Leonard":["kawhi"],"Paul George":["pg","paul george"],"D'Angelo Russell":["dlo"],
  "DeMar DeRozan":["demar"],"Jrue Holiday":["jrue"],"Cade Cunningham":["cade"],
  "Tyrese Haliburton":["hali","haliburton"],"Jamal Murray":["jamal"],"Jaren Jackson Jr.":["jjj"],
  "Brandon Ingram":["bi"],"CJ McCollum":["cj"],"Rudy Gobert":["gobert"]
};

function buildPlayerAliases(roster) {
  const byName = new Map(roster.filter(p => p?.name).map(p => [normalize(p.name), p]));
  const aliases = [];
  for (const p of byName.values()) {
    const full = normalize(p.name);
    aliases.push({ alias:full, player:p, source:"roster" });
    const first = full.split(" ")[0], last = full.split(" ").at(-1);
    if (last.length >= 5) aliases.push({ alias:last, player:p, source:"surname" });
    for (const alias of PLAYER_ALIASES[p.name] || PLAYER_ALIASES[Object.keys(PLAYER_ALIASES).find(k => normalize(k) === full)] || []) {
      aliases.push({ alias:normalize(alias), player:p, source:"nickname" });
    }
  }
  return aliases.filter(x => x.alias.length >= 2);
}

/** Resolve every confidently mentioned NBA player/team against the current roster. Never guess on collisions. */
export function resolveAskEntities(question, { roster = [], contextPlayer = null } = {}) {
  const q = normalize(question);
  const candidates = buildPlayerAliases(roster)
    .filter(x => phraseIn(q, x.alias))
    .sort((a,b) => b.alias.length - a.alias.length || (a.source === "roster" ? -1 : 1));
  const players = [];
  const occupied = [];
  for (const item of candidates) {
    if (occupied.some(alias => alias.includes(item.alias) || item.alias.includes(alias))) continue;
    const sameAlias = candidates.filter(x => x.alias === item.alias);
    const unique = [...new Map(sameAlias.map(x => [String(x.player.player_id ?? x.player.id ?? x.player.name), x.player])).values()];
    if (unique.length !== 1) continue;
    if (!players.some(p => String(p.player_id ?? p.id ?? p.name) === String(item.player.player_id ?? item.player.id ?? item.player.name))) {
      players.push(item.player); occupied.push(item.alias);
    }
  }
  const teamMatches = [];
  for (const team of [...new Set(roster.map(p => p?.team).filter(Boolean))]) {
    const aliases = [...new Set([normalize(team), ...(TEAM_ALIASES[team] || [])].map(normalize).filter(Boolean))];
    if (aliases.some(alias => phraseIn(q, alias))) teamMatches.push(team);
  }
  const teams = [...new Set(teamMatches)].filter(team => {
    const aliases = TEAM_ALIASES[team] || [];
    return !teamMatches.some(other => other !== team &&
      (aliases.includes(normalize(other)) || (TEAM_ALIASES[other] || []).some(a => aliases.includes(a))));
  });
  const ambiguousTeams = teamMatches.length > teams.length ? teamMatches : [];
  const primaryPlayer = players[0] || (contextPlayer && !players.length ? contextPlayer : null);
  return { players, primaryPlayer, teams, ambiguousTeams, hasMultiplePlayers:players.length > 1, hasMultipleTeams:teams.length > 1 };
}
