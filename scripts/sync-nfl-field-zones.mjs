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

export function aggregate(rows) {
  const players = {};
  const num = v => v !== '' && v != null && Number.isFinite(Number(v)) ? Number(v) : null;
  for (const r of rows) {
    if (r.season_type !== 'REG' && r.season_type !== 'POST') continue;
    if (r.play_type === 'no_play' || r.two_point_attempt === '1') continue;
    const add = (id,name,kind,zone) => {
      if (!id || !zone) return;
      const p=players[id] ??= {name, games:{}}; 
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
    if (r.rush_attempt==='1' && r.qb_kneel!=='1' && runLoc) {
      const gap=['end','guard','tackle'].includes(r.run_gap)?r.run_gap:'unknown';
      add(r.rusher_player_id,r.rusher_player_name,'rushing',runLoc+'_'+gap);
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

export function aggregateRushDefense(rows) {
  const teams={},league={};
  for(const r of rows) {
    if(!['REG','POST'].includes(r.season_type)||r.play_type==='no_play'||r.two_point_attempt==='1'||r.rush_attempt!=='1'||r.qb_kneel==='1'||!r.rusher_player_id||!r.defteam) continue;
    if(!['left','middle','right'].includes(r.run_location)||!['end','tackle','guard'].includes(r.run_gap)||r.rushing_yards===''||r.rushing_yards==null||!Number.isFinite(Number(r.rushing_yards)))continue;
    const zone=r.run_location+'_'+r.run_gap;
    const add=obj=>{const v=obj[zone]??={targets:0,yards:0};v.targets++;v.yards+=Number(r.rushing_yards)};
    add(teams[r.defteam]??={});add(league);
  }
  return {teams,league};
}

async function main() {
  const year=Number(process.env.NFL_SEASON || new Date().getUTCFullYear());
  if (!Number.isInteger(year) || year<2000 || year>2100) throw Error('Invalid season');
  const url='https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_'+year+'.csv.gz';
  const res=await fetch(url,{signal:AbortSignal.timeout(120000)});
  if (!res.ok) throw Error('nflverse download failed: '+res.status);
  const bytes=Buffer.from(await res.arrayBuffer());
  const {header,rows}=csv(gunzipSync(bytes).toString('utf8'));
  for (const field of ['game_id','game_date','play_type','receiver_player_id','passer_player_id','rusher_player_id','pass_location','air_yards','run_location','run_gap','pass_attempt','rush_attempt','season_type']) {
    if (!header.includes(field)) throw Error('Missing column: '+field);
  }
  const players=aggregate(rows);
  if (!Object.keys(players).length) throw Error('No field-zone data; retaining previous snapshot');
  await mkdir('public/data',{recursive:true});
  await writeFile('public/data/nfl-field-zones.json',JSON.stringify({meta:{season:year,source:'nflverse',updatedAt:new Date().toISOString()},players,defense:aggregateDefense(rows),rushDefense:aggregateRushDefense(rows)}));
}
if (process.argv[1] && import.meta.url === new URL('file://'+process.argv[1]).href) await main();
