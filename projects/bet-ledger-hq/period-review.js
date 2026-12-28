/* Pregame research only. Never match these markets to a full-game quote. */
(function(root){
'use strict';
const V=root.BetValue,C=root.KevDailyTickets;
function markets(sport,g){
 if(!['nfl','ncaaf','nba','ncaab','nhl'].includes(sport))return [];
 const segments=sport==='nhl'?[['P1','1st period']]:[['H1','1st half']];
 if(['nba','nfl','ncaaf'].includes(sport))segments.push(['Q1','1st quarter']);
 return segments.flatMap(([key,title])=>[
  [key+'_TOTAL',title+' · Both teams total'],
  [key+'_AWAY',title+' · '+(g?.away||'Away')+' total'],
  [key+'_HOME',title+' · '+(g?.home||'Home')+' total'],
  [key+'_ATS',title+(sport==='nhl'?' · Puck line':' · Spread')],
  [key+'_RESULT',title+' · Winner (3-way)']
 ]);
}
const period=m=>/^(P1|H1|Q1)_/.test(m);
const total=m=>/(TOTAL|_HOME|_AWAY)$/.test(m);
const noLine=m=>m==='ML'||m.endsWith('_RESULT');
const error=message=>({error:message,amount:0});
function sample(g,days,segment,now){
 const today=Date.parse(C.day(now)),seen=new Set(),league=[],away=[],home=[];
 const window={nba:20,nhl:20,ncaab:26,nfl:56,ncaaf:77}[g.sport];
 const length=segment==='H1'&&g.sport!=='ncaab'?2:1;
 const points=x=>x.slice(0,length).reduce((a,b)=>a+b,0);
 const valid=x=>Array.isArray(x)&&x.length===(g.sport==='nhl'?3:g.sport==='ncaab'?2:4)&&x.every(v=>Number.isInteger(v)&&v>=0&&v<=100);
 const recent=g.sport==='ncaaf'?42:g.sport==='nfl'?16:10;
 let awayAge=Infinity,homeAge=Infinity;
 for(const [day,rows] of Object.entries(days||{})){
  const age=(today-Date.parse(day))/86400000;
  if(!(age>=1&&age<=window)||!Array.isArray(rows))continue;
  for(const row of rows){
   if(!Array.isArray(row))continue;
   const [id,a,as,h,hs]=row;
   if(!id||seen.has(id)||String(id)===String(g.event_id)||!a||!h||a===h||!valid(as)||!valid(hs))continue;
   seen.add(id);
   const pair=[points(as),points(hs)],reverse=[pair[1],pair[0]];
   league.push(pair);
   if(g.away===a||g.away===h){away.push(g.away===a?pair:reverse);awayAge=Math.min(awayAge,age)}
   if(g.home===a||g.home===h){home.push(g.home===h?pair:reverse);homeAge=Math.min(homeAge,age)}
  }
 }
 if(league.length<30||Math.max(awayAge,homeAge)>recent||Math.min(away.length,home.length)<3)return null;
 // Reorient each team's games to this matchup. Give each team equal weight,
 // shrinking its sample toward four league games to limit small-sample extremes.
 const outcomes=[];
 for(const team of [away,home]){
  const weight=.5/(team.length+4);
  for(const [a,h] of team)outcomes.push([a,h,weight]);
  for(const [a,h] of league)outcomes.push([a,h,4*weight/league.length]);
 }
 const mean=i=>outcomes.reduce((s,row)=>s+row[i]*row[2],0);
 return {outcomes,away:mean(0),home:mean(1),counts:[away.length,home.length],league:league.length};
}
function goals(mean){
 const p=[Math.exp(-mean)];
 for(let i=1;i<=20;i++)p.push(p[i-1]*mean/i);
 return p;
}
function assess(g,history,{market,side,line,price},now){
 if(!g||!(Date.parse(g.start)>now)||!V.fresh(g.publication_at,now,['ncaaf','ncaab'].includes(g.sport)?4:6))
  return error('Select an upcoming game with a current schedule.');
 const [segment,kind]=market.split('_'),d=V.decimal(price);
 const sides=total(market)?['over','under']:kind==='RESULT'?['away','home','tie']:['away','home'];
 if(!markets(g.sport,g).some(([m])=>m===market)||!sides.includes(side)||!Number.isSafeInteger(price)||!d||
  (!noLine(market)&&(!Number.isFinite(line)||!Number.isInteger(line*2)||(total(market)&&line<=0))))
  return error('Check the selection, whole or half-point line and American odds (±100 or longer).');
 const s=sample(g,history?.periods?.[g.sport],segment,now);
 if(!s)return error('Not enough recent period scores. Requires 3 games per team and 30 league games.');
 const hockey=g.sport==='nhl';
 let win=0,loss=0,push=0;
 function count(a,h,w){
  let delta;
  if(kind==='RESULT')delta=(a===h?'tie':a>h?'away':'home')===side?1:-1;
  else if(kind==='ATS')delta=(side==='away'?a-h:h-a)+line;
  else delta=((kind==='HOME'?h:kind==='AWAY'?a:a+h)-line)*(side==='over'?1:-1);
  if(delta>0)win+=w;else if(delta<0)loss+=w;else push+=w;
 }
 if(hockey){
  const home=goals(s.home);
  goals(s.away).forEach((p,a)=>home.forEach((q,h)=>count(a,h,p*q)));
 }else for(const row of s.outcomes)count(...row);
 if(!(win>0&&loss>0)||Math.abs(win+loss+push-1)>1e-6)return error('Line outside the supported scoring range.');
 const title={P1:'1st period',H1:'1st half',Q1:'1st quarter'}[segment];
 return {win,loss,push,breakEven:1/d,ev:win*(d-1)-loss,amount:0,
  projection:{title,home:s.home,away:s.away},
  basis:title+(hockey?' · Poisson estimate':' · Weighted score history')+' · '+g.away+' '+s.counts[0]+', '+g.home+' '+s.counts[1]+' and '+s.league+' league games',
  reason:'Research only. Your period price is unverified and this market has no qualified stake.'};
}
root.PeriodReview={markets,period,total,noLine,assess};
})(globalThis);
