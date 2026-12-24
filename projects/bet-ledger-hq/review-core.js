/* Read-only companion to the daily ticket policy. All times are absolute. */
(function(root){
'use strict';
const V=root.BetValue, C=root.KevDailyTickets;
const leagues=['nfl','ncaaf','nba','ncaab','nhl'];
const live=(g,n)=>!!g&&leagues.includes(g.sport)&&Date.parse(g.start)>n&&g.forecast_available===true&&
 Number.isFinite(g.p_home)&&g.p_home>0&&g.p_home<1&&V.fresh(g.publication_at,n,['ncaaf','ncaab'].includes(g.sport)?4:6);
const same=(q,m,s,l)=>q.market===m&&q.side===s&&(m==='ML'||V.number(q.line)===l);
const valid=p=>Number.isFinite(p)&&p>0&&p<1;
function offers(g,h,n){
 if(!live(g,n))return [];
 const cfg={date:C.day(g.start),sport:g.sport,now:n,allMarkets:true};
 const system={games:[g]},eligible=new Set(C.options(system,h,cfg).filter(q=>q.qualified).map(q=>q.id));
 return C.options(system,h,{...cfg,quoted:true,minDecimal:1,maxDecimal:Infinity}).filter(q=>
  !q.held&&!q.filtered&&!q.validation_policy?.paused&&q.odds_verified!==false&&
  (g.sport!=='ncaaf'||V.fresh(q.observed_at,n,3))).map(q=>({...q,qualified:eligible.has(q.id)}));
}
// Normal approximation only where the publisher provides an explicit dispersion.
function cdf(x){
 const t=1/(1+.2316419*Math.abs(x)),tail=.39894228*Math.exp(-x*x/2)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
 return x<0?tail:1-tail;
}
function assess(g,h,{market,side,line,price,bank,cap},now=Date.now()){
 if(!live(g,now))return {amount:0,error:'No current pregame model. Wait for a new forecast.'};
 const d=V.decimal(price);
 if(!d||!Number.isSafeInteger(price)||!['ML','ATS','TOTAL'].includes(market)||
 !(market==='TOTAL'?['over','under']:['away','home']).includes(side)||
 (market!=='ML'&&(!Number.isFinite(line)||!Number.isInteger(line*2)||(market==='TOTAL'&&line<=0))))
 return {amount:0,error:'Check the side, whole or half-point line and American odds (±100 or longer).'};
 const q=offers(g,h,now).find(x=>same(x,market,side,line));
 let p=q?.probability,push=q?.push||0,basis='Published market';
 if(!q){
  if(market==='ML'){
   const other=(g.selections||[]).find(x=>x.market==='ML'&&valid(x.probability)&&x.push_prob>=0&&x.push_prob<1);
   if(g.sport==='nfl'&&!other)return {amount:0,error:'No current moneyline tie estimate.'};
   p=other?(side===other.side?other.probability:1-other.probability):(side==='home'?g.p_home:1-g.p_home);
   push=other?.push_prob||0;basis='Winner forecast only';
  }
  else {
   const total=market==='TOTAL',sd=g.context?.comparison?.[total?'total_sd':'margin_sd'];
   const mean=total?g.score_projection?.total:g.margin;
   if(market==='ML'||!(sd>0)||!Number.isFinite(mean)||g.sport==='nhl')
    return {amount:0,error:'No matching line with a current probability. Try a listed market.'};
   const delta=total?(mean-line)*(side==='over'?1:-1):mean*(side==='home'?1:-1)+line;
   const half=Number.isInteger(line)?.5:0,win=cdf((delta-half)/sd);
   push=1-win-cdf((-delta-half)/sd);push=Math.max(0,push);p=win/(1-push);basis='Alternate line estimate · normal approximation';
  }
 }
 if(!valid(p)||push<0||push>=1)return {amount:0,error:'No reliable probability for that selection.'};
 const win=p*(1-push),loss=(1-p)*(1-push),ev=win*(d-1)-loss;
 const exact=q&&price===Number(q.price);
 const reason=!exact?'No independently matched price. Research only.':!q.qualified?'Does not pass Daily Tickets qualification.':
 !V.fresh(h?.generated_at,now,24)?'Performance history is stale.':!Number.isFinite(bank)||bank<=0?'Enter a bankroll to see the risk ceiling.':'';
 // Quarter Kelly on the existing stress probability; additionally limit to 1% per single.
 const fraction=reason?0:Math.max(0,Math.min(.01,(q.stressed*d-1)/(4*(d-1))));
 const limit=reason?0:Math.min(50,[15,20,25,50].includes(cap)?cap:15,bank*fraction);
 const amount=[50,25,20,15].find(v=>v<=limit)||0;
 return {win,loss,push,basis,ev,breakEven:1/d,amount,q,reason:reason||(!amount?'Risk ceiling is below $15. Pass.':'Qualified at the matched price. Check the book before betting.')};
}
function role(g,r,n){
 if(!live(g,n)||!r.player_id||!r.player||String(r.event_id)!==String(g.event_id)||Date.parse(r.start)!==Date.parse(g.start)||
 r.unavailable||r.time_tbd||r.samples<3||!Number.isFinite(r.samples)||!V.fresh(r.role_checked_at||r.captured_at,n,6))return false;
 const t=r.team_abbreviation||r.team;
 if(![g.home,g.away].includes(t)||r.opponent!==(t===g.home?g.away:g.home))return false;
 if(g.sport==='nba')return r.availability==='Active'&&['Expected starter','Regular rotation'].includes(r.role)&&r.stats?.minutes>=20;
 if(g.sport==='nhl')return ['Participation conditional','Active'].includes(r.availability)&&/· (F[12]|D[12])$/.test(r.role)&&r.stats?.ice_minutes>=13;
 return g.sport==='nfl'&&r.availability==='Active'&&r.role_eligible===true&&['Expected starter','Regular contributor'].includes(r.role)&&V.fresh(r.last_played_at,n,24*22);
}
function players(g,rows,props,n){
 const pool=[];
 for(const r of rows.filter(x=>role(g,x,n))){
  for(const a of props){
   if(String(a.event_id)!==String(g.event_id)||Date.parse(a.start_time)!==Date.parse(g.start)||a.sport!==g.sport.toUpperCase()||
    a.held||a.reference_only||a.validation_policy?.paused||a.shadow?.questionable||a.quote_status&&a.quote_status!=='observed'||
    /questionable|injur|out\b|inactive|suspend|doubtful|day.to.day|scratch/i.test([a.status,a.injury_status,a.availability?.status].join(' ')))continue;
   const nfl=g.sport==='nfl';
   if(nfl){
    if(a.player!==r.player||![r.team,r.team_abbreviation].includes(a.team)||a.roster_verified===false||!(a.samples>=3)||
     !a.pick||!(a.price_source==='book'&&V.fresh(a.updated_at,n,4)&&V.decimal(a.price_american)&&a.book||a.price_source==='model'&&a.line_source&&V.fresh(a.source_stamp,n,4)))continue;
   }else if(String(a.athlete_id)!==String(r.player_id)||a.team!==r.team)continue;
   if(g.sport==='nba'&&(!a.roster_verified||!(a.current_samples>=3)||!a.pick||!V.fresh(a.history_latest,n,24*14)))continue;
   if(g.sport==='nhl'&&(!a.shadow?.line||!V.fresh(a.shadow.lineup_updated_at,n,36)||a.market!=='Anytime goal'))continue;
   const p=a.model_prob;
   if(!valid(p)||p<(g.sport==='nhl'?.2:.5))continue;
   pool.push({id:r.player_id,team:r.team_abbreviation||r.team,role:r.role,pick:a.pick||r.player+' anytime goal',p,book:nfl&&a.price_source==='book'?a.book:null});
  }
 }
 return pool.sort((a,b)=>b.p-a.p);
}
function gTeam(side,player){return !player.team||side.pick?.startsWith(player.team+' ');}
function pair(rows,people){
 const sorted=rows.slice().sort((a,b)=>b.probability-a.probability);
 const first=people[0],second=first&&people.find(x=>x.id!==first.id&&x.team!==first.team&&x.book===first.book);
 const leg=x=>({pick:x.pick,p:x.probability*(1-x.push),book:x.book});
 if(second&&first.p>=.5&&second.p>=.5)return [first,second];
 for(const first of people){const side=sorted.find(x=>x.market==='ML'&&(gTeam(x,first))&&(!first.book||x.book===first.book)&&x.probability>=.5);
 if(side)return [first,leg(side)];}
 for(const a of sorted){
  if(a.market==='TOTAL'||a.probability<.5)continue;
  const b=sorted.find(x=>x.market==='TOTAL'&&x.book===a.book&&x.probability>=.5);
  if(b)return [leg(a),leg(b)];
 }
 return [];
}
root.Review={live,offers,assess,players,pair,leagues};
})(globalThis);
