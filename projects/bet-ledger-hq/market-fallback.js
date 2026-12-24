// Public scoreboards supply reference prices only, never model qualifications.
(function(root){
'use strict';
const paths={nfl:'football/nfl',ncaaf:'football/college-football',nhl:'hockey/nhl',nba:'basketball/nba',ncaab:'basketball/mens-college-basketball'};
function parse(g,body,at,now){
 if(!root.BetValue.fresh(at,now,.25)||!(Date.parse(g.start)>now))return [];
 const events=body.events.filter(e=>{
  const c=e.competitions?.[0];
  return (String(e.id)===String(g.event_id)||g.sport==='nhl'&&String(g.event_id).startsWith('nhl:'))&&
    c?.status?.type?.state==='pre'&&c.timeValid!==false&&
    !/cancel|postpon|delay|suspend/i.test(c.status.type.description||'')&&Date.parse(e.date)===Date.parse(g.start)&&
    ['home','away'].every(s=>c.competitors?.find(t=>t.homeAway===s)?.team?.abbreviation===g[s]);
 });
 if(events.length!==1)return [];
 const book=events[0].competitions[0].odds?.find(o=>/^draft\s*kings$/i.test(o.provider?.name));
 if(!book)return [];
 const rows=[];
 for(const [market,key] of [['ML','moneyline'],['ATS','pointSpread'],['TOTAL','total']]){
  const sides=market==='TOTAL'?['over','under']:['away','home'];
  const pair=sides.map(side=>{
   const val=book[key]?.[side]?.close;
   if(!/^[+-]\d+$/.test(val?.odds)||Math.abs(+val.odds)<100)return null;
   const line=market==='ML'?null:market==='TOTAL'?String(val.line).startsWith(side[0])?Number(val.line.slice(1)):NaN:/^[+-]?\d+(\.5)?$/.test(val.line)?Number(val.line):NaN;
   if(market!=='ML'&&(!Number.isInteger(line*2)||market==='TOTAL'&&line<=0))return null;
   return {market,side,line,price:Number(val.odds),observed_at:at,book:'DraftKings via ESPN',reference_only:true,qualified:false,
    pick:market==='TOTAL'?side+' '+line:g[side]+(market==='ML'?' ML':' '+(line>0?'+':'')+line)};
  });
  if(pair.every(Boolean)&&(market==='ML'||pair[0].line===(market==='TOTAL'?pair[1].line:-pair[1].line)))rows.push(...pair);
 }
 return rows;
}
async function load(sport,date,games){
 const query='?dates='+date.replaceAll('-','')+'&limit=1000'+(sport==='ncaab'?'&groups=50':sport==='ncaaf'?'&groups=80':'');
 const res=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+paths[sport]+'/scoreboard'+query,{cache:'no-store',signal:AbortSignal.timeout(8000)});
 if(!res.ok)throw Error('No scoreboard');
 const body=await res.json(),now=Date.now(),at=res.headers.get('date')||new Date(now).toISOString();
 const stamp=new Date(at).toISOString();
 return new Map(games.map(g=>[g.id,parse(g,body,stamp,now)]));
}
function normalize(name){
 return String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'').replace(/(jr|sr|iii|ii|iv)$/,'');
}
function injuryScreen(report,now){
 if(!report.injuries?.length||!root.BetValue.fresh(report.timestamp,now,2))throw Error('Injury report unavailable');
 const blocked=new Set();
 for(const team of report.injuries)for(const entry of team.injuries||[]){
  if(entry.status==='Active')continue;
  const key=normalize(entry.athlete?.displayName);
  if(key)blocked.add(key);
 }
 return player=>!!player.player&&!blocked.has(normalize(player.player));
}
async function injuries(sport){
 const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+paths[sport]+'/injuries?limit=1000',{cache:'no-store',signal:AbortSignal.timeout(9000)});
 if(!r.ok)throw Error('Injury report unavailable');
 return r.json();
}
root.PublicLines={load,parse,injuries,injuryScreen};
})(globalThis);
