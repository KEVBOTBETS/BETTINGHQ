// Public scoreboards supply reference prices only, never model qualifications.
(function(root){
'use strict';
const paths={mlb:'baseball/mlb',wnba:'basketball/wnba',nfl:'football/nfl',ncaaf:'football/college-football',nhl:'hockey/nhl',nba:'basketball/nba',ncaab:'basketball/mens-college-basketball'};
function parse(g,body,at,now){
 if(!root.BetValue.fresh(at,now,.25)||!(Date.parse(g.start)>now))return [];
 const events=(Array.isArray(body?.events)?body.events:[]).filter(e=>{
  const c=e.competitions?.[0];
  return (String(e.id)===String(g.event_id)||(g.sport==='nhl'&&String(g.event_id).startsWith('nhl:'))||g.sport==='mlb')&&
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
   const item=book[key]?.[side],val=item?.current||item?.close;
   if(!/^[+-]\d+$/.test(val?.odds)||Math.abs(+val.odds)<100||Math.abs(+val.odds)>100000)return null;
   const line=market==='ML'?null:market==='TOTAL'?new RegExp('^'+side[0]+'[0-9]+(?:[.]5)?$','i').test(val.line)?Number(val.line.slice(1)):NaN:/^[+-]?\d+(\.5)?$/.test(val.line)?Number(val.line):NaN;
   if(market!=='ML'&&(!Number.isInteger(line*2)||market==='TOTAL'&&line<=0))return null;
   return {market,side,line,price:Number(val.odds),observed_at:at,book:'DraftKings via ESPN',reference_only:true,qualified:false,
    pick:market==='TOTAL'?side+' '+line:g[side]+(market==='ML'?' ML':' '+(line>0?'+':'')+line)};
  });
  if(pair.every(Boolean)&&(market==='ML'||pair[0].line===(market==='TOTAL'?pair[1].line:-pair[1].line)))rows.push(...pair);
 }
 return rows;
}
const pending=new Map();
async function scoreboard(sport,date){
 if(!Object.hasOwn(paths,sport)||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Unsupported schedule');
 const key=sport+date,old=pending.get(key),requested=Date.now();
 if(old&&requested-old.time<120000)return old.promise;
 const promise=(async()=>{
  const query='?dates='+date.replaceAll('-','')+'&limit=1000'+(sport==='ncaab'?'&groups=50':sport==='ncaaf'?'&groups=80':'')+'&_='+requested;
  const res=await fetch('https://site.api.espn.com/apis/site/v2/sports/'+paths[sport]+'/scoreboard'+query,{cache:'no-store',signal:AbortSignal.timeout(7000)});
  if(!res.ok)throw Error('No scoreboard');
  const body=await res.json(),now=Date.now(),at=Date.parse(res.headers.get('date')||new Date(requested).toISOString());
  if(!Array.isArray(body?.events)||!Number.isFinite(at)||at>now||now-at>900000||Number(res.headers.get('age')||0)>900)throw Error('Unverified scoreboard');
  return {body,stamp:new Date(at).toISOString()};
 })();
 pending.set(key,{time:requested,promise});
 try{return await promise}catch(e){pending.delete(key);throw e}
}
async function load(sport,date,games){
 const {body,stamp}=await scoreboard(sport,date);
 return new Map(games.map(g=>[g.id,parse(g,body,stamp,Date.now())]));
}
// Replace a full DraftKings pair atomically. A different handicap cannot inherit
// a forecast, a timestamp, a source approval or a stake from the former line.
const dk=q=>/^draft\s*kings(?: via espn)?$/i.test(q.book||'');
function merge(g,rows,now=Date.now()){
 const V=root.BetValue;
 if(!rows?.length||Date.parse(g.start)<=now)return 0;
 const original=g.selections||[],next=[...original];let added=0;
 for(const market of ['ML','ATS','TOTAL']){
  const pair=rows.filter(r=>r.market===market);
  if(pair.length!==2||!pair.every(r=>dk(r)&&r.observed_at===pair[0].observed_at&&V.fresh(r.observed_at,now,.25)))continue;
  const prev=original.filter(q=>q.market===market&&dk(q));
  if(prev.some(q=>Date.parse(q.observed_at)>=Date.parse(pair[0].observed_at)))continue;
  for(const old of prev)next.splice(next.indexOf(old),1);
  for(const r of pair){
   const same=original.filter(q=>q.market===market&&q.side===r.side&&(market==='ML'||q.line===r.line)&&q.odds_verified!==false&&!q.reference_only&&!q.filtered&&!q.validation_policy?.paused&&q.price_source!=='model'&&q.probability>0&&q.probability<1);
   const prior=same.find(dk)||same[0];
   const model=g.forecast_available&&V.fresh(g.publication_at,now,['ncaab','ncaaf'].includes(g.sport)?4:6);
   if(!model||!prior||(!same.some(dk)&&same.some(q=>Math.abs(q.probability-prior.probability)>1e-6))){
    next.push({...r,held:true,fresh:true,refresh_only:true});continue;
   }
   if(dk(prior)&&prior.price===r.price&&prior.fresh&&V.fresh(prior.observed_at,now,['nba','nhl','ncaab'].includes(g.sport)?1.5:g.sport==='ncaaf'?3:4)&&!prior.refresh_only){
    next.push(prior);continue;
   }
   next.push({...r,reference_only:false,model_version:prior.model_version,probability:prior.probability,
    push_prob:prior.push_prob??0,held:true,qualified:false,fresh:true,refresh_only:true,tier:'RESEARCH',
    quote_status:'observed',odds_verified:true,reasons:['Updated book price matched to the same forecast line. Research only.']});
   added++;
  }
 }
 g.selections=next;
 return added;
}
async function refresh(system,sport='all',date=root.KevDailyTickets.day(Date.now())){
 const C=root.KevDailyTickets,now=Date.now(),groups=new Map();
 for(const g of system?.games||[]){
  if((sport!=='all'&&sport!==g.sport)||!C.sports.includes(g.sport)||!(Date.parse(g.start)>now)||C.day(g.start)!==date)continue;
  if(!groups.has(g.sport))groups.set(g.sport,[]);
  groups.get(g.sport).push(g);
 }
 let updated=0;
 const runs=await Promise.allSettled([...groups].map(async([s,games])=>{
  const m=await load(s,date,games);
  for(const g of games)updated+=merge(g,m.get(g.id));
 }));
 return {updated,unavailable:runs.filter(r=>r.status==='rejected').length};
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
root.PublicLines={load,parse,merge,refresh,injuries,injuryScreen};
})(globalThis);
