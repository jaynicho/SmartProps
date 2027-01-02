import { writeFile, mkdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';

function csv(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i=0;i<text.length;i++) {
    const c=text[i];
    if (quoted) {
      if (c === '"' && text[i+1] === '"') { cell+='"'; i++; }
      else if (c === '"') quoted=false;
      else cell+=c;
    } else if (c === '"') quoted=true;
    else if (c === ',') { row.push(cell); cell=''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/,'')); rows.push(row); row=[]; cell=''; }
    else cell+=c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/,'')); rows.push(row); }
  const header=rows.shift() || [];
  return {header, rows: rows.map(r=>Object.fromEntries(header.map((k,i)=>[k,r[i]??''])))};
}

export function aggregate(rows, espnIdLookup = new Map()) {
  const players = {};
  const num = v => v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : null;
  for (const r of rows) {
    if (r.season_type !== 'REG' && r.season_type !== 'POST') continue;
    if (r.play_type === 'no_play' || r.two_point_attempt === '1') continue;
    const add = (id,name,kind,zone) => {
      if (!id || !zone) return;
      const p=players[id] ??= {name, espnId:espnIdLookup.get(String(id))||null, games:{}}; 
      const g=p.games[r.game_id] ??= {date:r.game_date, team:r.posteam, receiving:{}, rushing:{}, passing:{}};
      g[kind][zone]=(g[kind][zone]||0)+1;
    };
    const loc = v => ['left','middle','right'].includes(v) ? v : null;
    const passLoc=loc(r.pass_location), depth=num(r.air_yards);
    const depthBand=depth===null?null:depth<0?'behind':depth<10?'short':depth<20?'intermediate':'deep';
    if (r.pass_attempt==='1' && r.sack!=='1' && r.qb_spike!=='1' && passLoc && depthBand) {
      const zone=depthBand+'_'+passLoc;
      add(r.receiver_player_id,r.receiver_player_name,'receiving',zone);
      add(r.passer_player_id,r.passer_player_name,'passing',zone);
    }
    const runLoc=loc(r.run_location);
    if (r.rush_attempt==='1' && r.qb_kneel!=='1') {
      if(runLoc){
        const gap=['end','guard','tackle'].includes(r.run_gap)?r.run_gap:'unknown';
        add(r.rusher_player_id,r.rusher_player_name,'rushing',runLoc+'_'+gap);
      } else {
        add(r.rusher_player_id,r.rusher_player_name,'rushing','unlocated');
      }
    }
  }
  return players;
}

// Defensive receiving zones: targets and receiving yards allowed, not inferred coverage assignments.
export function aggregateDefense(rows) {
  const teams = {}, league = {};
  const num = v => v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : null;
  for (const r of rows) {
    if (!['REG','POST'].includes(r.season_type) || r.play_type === 'no_play' || r.two_point_attempt === '1' ||
        r.pass_attempt !== '1' || r.sack === '1' || r.qb_spike === '1' || !r.receiver_player_id || !r.defteam) continue;
    const depth = num(r.air_yards), lane = r.pass_location;
    if (depth === null || !['left','middle','right'].includes(lane)) continue;
    const zone = (depth < 0 ? 'behind' : depth < 10 ? 'short' : depth < 20 ? 'intermediate' : 'deep') + '_' + lane;
    const yards = r.complete_pass === '1' ? num(r.receiving_yards ?? r.passing_yards) : r.incomplete_pass === '1' || r.interception === '1' ? 0 : null;
    if (yards === null) continue;
    const add = obj => { const v = obj[zone] ??= {targets:0,yards:0}; v.targets++; v.yards += yards; };
    add(teams[r.defteam] ??= {}); add(league);
  }
  return {teams,league};
}


export function buildEspnIdLookup(playerRows) {
  const lookup = new Map();
  for (const row of playerRows) {
    const gsis = String(row.gsis_id || '').trim();
    const espn = String(row.espn_id || '').trim();
    if (gsis && espn) lookup.set(gsis, espn);
  }
  return lookup;
}

export function buildWeeklyRosterPositionLookup(rosterRows) {
  const lookup = new Map();
  for (const r of rosterRows) {
    if (!r.season || !r.week || !r.gsis_id || !r.position) continue;
    lookup.set(String(r.season)+'_'+String(r.week)+'_'+r.gsis_id, String(r.position).trim().toUpperCase());
  }
  return lookup;
}

export function aggregateWrDefense(rows, rosterPositionLookup, minimumGames = 8) {
  const zones = [];
  for (const depth of ['behind','short','intermediate','deep']) for (const lane of ['left','middle','right']) zones.push(depth+'_'+lane);
  const teamGames = {}, wrTeams = {};
  let passTargets = 0, matchedTargets = 0;
  const num = v => v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : null;
  for (const r of rows) {
    if (!['REG','POST'].includes(r.season_type) || r.play_type === 'no_play' || r.two_point_attempt === '1' ||
        r.pass_attempt !== '1' || r.sack === '1' || r.qb_spike === '1' || !r.receiver_player_id || !r.defteam) continue;
    passTargets++;
    const position = rosterPositionLookup.get(String(r.season)+'_'+String(r.week)+'_'+r.receiver_player_id);
    if (position) matchedTargets++;
    (teamGames[r.defteam] ??= new Set()).add(r.game_id);
    if (position !== 'WR') continue;
    const depth = num(r.air_yards), lane = r.pass_location;
    if (depth === null || !['left','middle','right'].includes(lane)) continue;
    const zone = (depth < 0 ? 'behind' : depth < 10 ? 'short' : depth < 20 ? 'intermediate' : 'deep') + '_' + lane;
    const yards = r.complete_pass === '1' ? (num(r.receiving_yards ?? r.passing_yards) ?? 0) : 0;
    const bucket = ((wrTeams[r.defteam] ??= {})[zone] ??= {targets:0,yards:0});
    bucket.targets++;
    bucket.yards += yards;
  }
  for (const [team, gamesSet] of Object.entries(teamGames)) {
    const games = gamesSet.size, teamZones = wrTeams[team] ??= {};
    for (const zone of zones) {
      const bucket = teamZones[zone] ??= {targets:0,yards:0};
      bucket.games = games;
      bucket.targetsPerGame = games ? Number((bucket.targets / games).toFixed(4)) : null;
      bucket.rank = null;
    }
  }
  for (const zone of zones) {
    const ranked = Object.entries(wrTeams)
      .filter(([,teamZones]) => teamZones[zone].games >= minimumGames)
      .sort(([teamA,a],[teamB,b]) => (a[zone].targets / a[zone].games) - (b[zone].targets / b[zone].games) || teamA.localeCompare(teamB));
    let previous = null, previousRank = null;
    ranked.forEach(([team,teamZones], index) => {
      const bucket = teamZones[zone];
      const tied = previous && bucket.targets * previous.games === previous.targets * bucket.games;
      bucket.rank = tied ? previousRank : index + 1;
      previous = bucket;
      previousRank = bucket.rank;
    });
  }
  const teamAudit = {};
  for (const r of rows) {
    if (!['REG','POST'].includes(r.season_type) || r.play_type === 'no_play' || r.two_point_attempt === '1' ||
        r.pass_attempt !== '1' || r.sack === '1' || r.qb_spike === '1' || !r.receiver_player_id || !r.defteam) continue;
    const audit = teamAudit[r.defteam] ??= {matchedTargets:0,unmatchedTargets:0};
    const position = rosterPositionLookup.get(String(r.season)+'_'+String(r.week)+'_'+r.receiver_player_id);
    if (position) audit.matchedTargets++; else audit.unmatchedTargets++;
  }
  const eligibleTeams = Object.entries(wrTeams).filter(([, teamZones]) =>
    zones.every(zone => Number(teamZones[zone]?.games) >= minimumGames));
  return {teams:wrTeams,matchRate:passTargets?matchedTargets/passTargets:0,matchedTargets,passTargets,minimumGames,
    teamAudit,eligibleAllZones:eligibleTeams.map(([team])=>team),zones};
}

export function aggregateRushDefense(rows, minimumGames = 8) {
  const teams={},league={},teamGames={};
  for(const r of rows) {
    if(!['REG','POST'].includes(r.season_type)||r.play_type==='no_play'||r.two_point_attempt==='1'||r.rush_attempt!=='1'||r.qb_kneel==='1'||!r.rusher_player_id||!r.defteam) continue;
    if(!['left','middle','right'].includes(r.run_location)||!['end','tackle','guard'].includes(r.run_gap)||r.rushing_yards===''||r.rushing_yards==null||!Number.isFinite(Number(r.rushing_yards)))continue;
    const zone=r.run_location+'_'+r.run_gap;
    (teamGames[r.defteam]??=new Set()).add(r.game_id);
    const add=obj=>{const v=obj[zone]??={targets:0,yards:0};v.targets++;v.yards+=Number(r.rushing_yards)};
    add(teams[r.defteam]??={});add(league);
  }
  const zones=['left','middle','right'].flatMap(l=>['end','tackle','guard'].map(g=>l+'_'+g));
  for(const [team,teamZones] of Object.entries(teams)) for(const zone of zones) {
    const bucket=teamZones[zone]??={targets:0,yards:0};
    bucket.games=teamGames[team]?.size||0;
    bucket.yardsPerCarry=bucket.targets?Number((bucket.yards/bucket.targets).toFixed(4)):null;
    bucket.rank=null;
  }
  for(const zone of zones) {
    const ranked=Object.entries(teams).filter(([,teamZones])=>teamZones[zone]?.games>=minimumGames&&teamZones[zone]?.targets>0)
      .sort(([teamA,a],[teamB,b])=>a[zone].yardsPerCarry-b[zone].yardsPerCarry||teamA.localeCompare(teamB));
    let previous=null,previousRank=null;
    ranked.forEach(([team,teamZones],index)=>{
      const bucket=teamZones[zone],tied=previous&&bucket.yards*previous.targets===previous.yards*bucket.targets;
      bucket.rank=tied?previousRank:index+1;previous=bucket;previousRank=bucket.rank;
    });
  }
  return {teams,league,minimumGames,zones};
}

export function resolveNflSeason(now = new Date(), override = process.env.NFL_SEASON) {
  if (override != null && String(override).trim() !== '') return Number(override);
  const currentYear = now.getUTCFullYear();
  return now.getUTCMonth() < 8 ? currentYear - 1 : currentYear;
}

export function formatWrZoneAudit(wrDefense) {
  const pct = (wrDefense.matchRate * 100).toFixed(1);
  const pass = wrDefense.matchRate >= 0.95;
  console.log('\n=== WR ZONE ROSTER JOIN AUDIT ===');
  console.log((pass ? 'PASS' : 'FAIL — WARNING:') + ' roster-position match rate: ' +
    wrDefense.matchedTargets + '/' + wrDefense.passTargets + ' (' + pct + '%); required >=95.0%');
  for (const [team, counts] of Object.entries(wrDefense.teamAudit).sort(([a],[b])=>a.localeCompare(b))) {
    console.log(team + ': matched ' + counts.matchedTargets + ', unmatched ' + counts.unmatchedTargets);
  }
  console.log('Teams meeting 8-game minimum in all 12 WR zones: ' +
    wrDefense.eligibleAllZones.length + '/32 [' + wrDefense.eligibleAllZones.join(', ') + ']');
  const was = wrDefense.teams.WAS;
  console.log('WAS all-12-zone eligibility: ' +
    (was && wrDefense.zones.every(zone => Number(was[zone]?.games) >= wrDefense.minimumGames) ? 'PASS' : 'FAIL'));
  console.log('defense.wrTeams.WAS = ' + JSON.stringify(was ?? null, null, 2));
  console.log('=== END WR ZONE AUDIT ===\n');
  return pass;
}

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const year=resolveNflSeason();
  if (!Number.isInteger(year) || year<2000 || year>2100) throw Error('Invalid season');
  const url='https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_'+year+'.csv.gz';
  const res=await fetch(url,{signal:AbortSignal.timeout(120000)});
  if (!res.ok) throw Error('nflverse download failed: '+res.status);
  const bytes=Buffer.from(await res.arrayBuffer());
  const {header,rows}=csv(gunzipSync(bytes).toString('utf8'));
  for (const field of ['game_id','game_date','season','week','play_type','receiver_player_id','passer_player_id','rusher_player_id','pass_location','air_yards','run_location','run_gap','pass_attempt','rush_attempt','season_type']) {
    if (!header.includes(field)) throw Error('Missing column: '+field);
  }
  const rosterUrl='https://github.com/nflverse/nflverse-data/releases/download/weekly_rosters/roster_weekly_'+year+'.csv';
  const rosterRes=await fetch(rosterUrl,{signal:AbortSignal.timeout(120000)});
  if (!rosterRes.ok) throw Error('nflverse weekly roster download failed: '+rosterRes.status+'; retaining previous snapshot');
  const rosterCsv=csv(await rosterRes.text());
  for (const field of ['season','week','gsis_id','position']) {
    if (!rosterCsv.header.includes(field)) throw Error('Weekly roster missing column: '+field);
  }
  const rosterPositions=buildWeeklyRosterPositionLookup(rosterCsv.rows);
  if (!rosterPositions.size) throw Error('Weekly roster contained no usable player-position records; retaining previous snapshot');
  const playersUrl='https://github.com/nflverse/nflverse-data/releases/download/players/players.csv';
  const playersRes=await fetch(playersUrl,{signal:AbortSignal.timeout(60000)});
  if (!playersRes.ok) throw Error('nflverse player ID crosswalk download failed: '+playersRes.status+'; retaining previous snapshot');
  const playerCsv=csv(await playersRes.text());
  for (const field of ['gsis_id','espn_id']) {
    if (!playerCsv.header.includes(field)) throw Error('Player ID crosswalk missing column: '+field);
  }
  const espnIdLookup=buildEspnIdLookup(playerCsv.rows);
  if (!espnIdLookup.size) throw Error('Player ID crosswalk contained no GSIS/ESPN mappings; retaining previous snapshot');
  const players=aggregate(rows,espnIdLookup);
  if (!Object.keys(players).length) throw Error('No field-zone data; retaining previous snapshot');
  const wrDefense=aggregateWrDefense(rows,rosterPositions,8);
  const auditPassed = formatWrZoneAudit(wrDefense);
  const defense={...aggregateDefense(rows),wrTeams:wrDefense.teams};
  if (dryRun) {
    console.log('DRY RUN: no feed files written.');
    if (!auditPassed) process.exitCode = 2;
    return;
  }
  await mkdir('public/data',{recursive:true});
  await writeFile('public/data/nfl-field-zones.json',JSON.stringify({meta:{season:year,source:'nflverse',updatedAt:new Date().toISOString(),wrRosterMatchRate:wrDefense.matchRate,wrRosterMatchedTargets:wrDefense.matchedTargets,wrRosterPassTargets:wrDefense.passTargets,wrDvpMinimumGames:wrDefense.minimumGames},players,defense,rushDefense:aggregateRushDefense(rows)}));
}
if (process.argv[1] && import.meta.url === new URL('file://'+process.argv[1]).href) {
  main().catch(error => { console.error(error); process.exitCode = 1; });
}
