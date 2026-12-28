const assert=require('node:assert/strict');
global.BetValue=require('../value-core.js');
global.KevDailyTickets=require('../daily-tickets-core.js');
require('../review-core.js');
require('../market-fallback.js');
const n=Date.parse('2026-12-24T18:00:00Z'),at=new Date(n).toISOString(),start=new Date(n+3600000).toISOString();
const g={sport:'nfl',event_id:'42',id:'nfl|42',season:2026,home:'B',away:'A',start,publication_at:at,p_home:.65,forecast_available:true,
 selections:[{market:'ML',side:'home',pick:'B ML',qualified:true,book:'Book',observed_at:at,price:-110,probability:.65,push_prob:.02,fresh:true,model_version:'v'}]};
const h={generated_at:at,cohorts:[{sport:'nfl',season:2026,market:'ML',version:'v',preferred:{n:50,priced:50,dates:20,roi:.07}}]};
const b={market:'ML',side:'home',price:-110,bank:9000,cap:50};
const a=Review.assess(g,h,b,n);
assert.equal(a.amount,50);
assert.equal(a.win+a.loss+a.push,1);
assert.equal(a.win,.65*.98);
for(const cap of [15,20,25])assert.equal(Review.assess(g,h,{...b,cap},n).amount,cap);
for(const change of [{bank:100},{price:-115},{side:'away'},{market:'ATS',line:-3}])assert.equal(Review.assess(g,h,{...b,...change},n).amount,0);
assert.equal(Review.assess(g,h,b,n+3600000).amount,0);
assert.equal(Review.assess({...g,publication_at:'2020-01-01T00:00Z'},h,b,n).amount,0);
const r={team:'A',opponent:'B',player:'Test',player_id:'1',start,event_id:'42',samples:8,role_checked_at:at,last_played_at:at,availability:'Active',role_eligible:true,role:'Expected starter'};
const leg={player:'Test',team:'A',sport:'NFL',event_id:'42',start_time:start,price_source:'book',price_american:-110,updated_at:at,model_prob:.60,samples:6,book:'Book',pick:'Test over'};
assert.equal(Review.players(g,[r],[leg],n).length,1);
for(const change of [{role_eligible:false},{availability:'Questionable'},{team:'C'},{event_id:'41'},{unavailable:true}])assert.equal(Review.players(g,[{...r,...change}],[leg],n).length,0);
const c={status:{type:{state:'pre'}},competitors:[{homeAway:'home',team:{abbreviation:'B'}},{homeAway:'away',team:{abbreviation:'A'}}],odds:[{provider:{name:'DraftKings'},moneyline:{home:{close:{odds:'-120'}},away:{close:{odds:'+100'}}}}]};
const body={events:[{id:'42',date:start,competitions:[c]}]};
assert.equal(PublicLines.parse(g,body,at,n).length,2);
assert.equal(PublicLines.parse({...g,home:'C'},body,at,n).length,0);
assert.equal(PublicLines.parse(g,body,at,n+1000000).length,0);
c.status.type.state='in';assert.equal(PublicLines.parse(g,body,at,n).length,0);
const report={timestamp:at,injuries:[{injuries:[{athlete:{displayName:'D. Smith Jr.'},status:'Questionable'},{athlete:{displayName:'B. Smith'},status:'Active'}]}]};
assert.equal(PublicLines.injuryScreen(report,n)({player:'D Smith'}),false);
assert.equal(PublicLines.injuryScreen(report,n)({player:'B Smith'}),true);
assert.throws(()=>PublicLines.injuryScreen(report,n+7200001));

require('../period-review.js');
const P=PeriodReview;
function samples(sport){
 const rows=Array.from({length:36},(_,i)=>{
  const scores=x=>sport==='nhl'?[x,2,0]:sport==='ncaab'?[x,44]:[x,7,28,21];
  return [String(i),'A',scores(i%3),'B',scores(1)];
 });
 return {periods:{[sport]:{'2026-12-22':rows,'2026-12-25':[['new','A',[50,50],'B',[60,60]]]}}};
}
const checkPeriod=(sport,market,side,line,change={})=>P.assess({...g,sport,forecast_available:false,...change},samples(sport),{...b,market,side,line},n);
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y);
const tie=checkPeriod('nhl','P1_RESULT','tie');
const zero=checkPeriod('nhl','P1_ATS','home',0);
near(tie.win,zero.push);
near(tie.push,0);
near(zero.win+zero.loss+zero.push,1);
near(checkPeriod('nhl','P1_ATS','home',.5).win,zero.win+tie.win);
near(checkPeriod('nhl','P1_ATS','home',-.5).win,zero.win);
near(checkPeriod('nhl','P1_HOME','under',.5).win,Math.exp(-1));
near(checkPeriod('nhl','P1_TOTAL','under',.5).win,Math.exp(-2));
assert.equal(zero.amount,0);
for(const sport of ['nba','nfl','ncaaf','ncaab']){
 const extra=sport==='ncaab'?0:7;
 const over=checkPeriod(sport,'H1_TOTAL','over',2+2*extra);
 near(over.projection.away,1+extra);
 near(over.win,1/3);near(over.loss,1/3);near(over.push,1/3);
 near(checkPeriod(sport,'H1_AWAY','under',1.5+extra).win,2/3);
 near(checkPeriod(sport,'H1_ATS','away',-.5).win,1/3);
 assert.equal(over.amount,0);
 if(extra)near(checkPeriod(sport,'Q1_TOTAL','over',2.5).win,1/3);
}
for(const args of [['nhl','H1_TOTAL','over',1],['ncaab','Q1_TOTAL','over',1],['nba','H1_TOTAL','over',-1],['nhl','P1_ATS','home',-.25],['nhl','P1_ATS','home',0,{start:at}],['nhl','P1_ATS','home',0,{publication_at:'2026-12-22T00:00Z'}],['nhl','P1_ATS','home',0,{home:'Unknown'}]]){
 assert.ok(checkPeriod(...args).error);
}

const defaultPick=Review.assess(g,h,{...b,bank:1500},n);
assert.equal(defaultPick.amount,15);
assert.equal(defaultPick.meets,true);
assert.equal(Review.assess(g,h,{...b,bank:1499},n).amount,0);
const held=Review.assess({...g,selections:[{...g.selections[0],held:true,reasons:['Not calibrated']}]},h,b,n);
assert.equal(held.meets,true);assert.equal(held.amount,0);assert.match(held.reason,/Not calibrated/);
near(held.gap,.65-110/210);
const entered=Review.assess(g,h,{...b,price:110},n);
assert.equal(entered.meets,true);assert.equal(entered.amount,0);

c.status.type.state='pre';
for(const sport of ['nfl','ncaaf','nba','nhl','ncaab','mlb','wnba']){
 const game={...g,sport,id:sport+'|42',selections:[{...g.selections[0],book:'DraftKings',price:-113,observed_at:new Date(n-600000).toISOString()}]};
 const rows=PublicLines.parse(game,body,at,n);
 assert.equal(rows.length,2);
 PublicLines.merge(game,rows,n);
 const quotes=KevDailyTickets.board({games:[game]},h,{now:n}).prices;
 assert.equal(quotes.length,1);
 assert.equal(quotes[0].price,-120);
 assert.ok(!quotes[0].qualified&&quotes[0].held);
 assert.equal(Review.offers(game,h,n+16*60000).length,0);
 assert.equal(game.publication_at,at);
}
{
 const g2={...g,selections:[{...g.selections[0],market:'ATS',book:'DraftKings',line:-3,observed_at:new Date(n-600000).toISOString()}]};
 const lines=PublicLines.parse(g2,body,at,n).map(q=>({...q,market:'ATS',line:q.side==='home'?-4:4}));
 PublicLines.merge(g2,lines,n);
 assert.ok(g2.selections.every(q=>q.reference_only&&!q.qualified));
 assert.equal(Review.offers(g2,h,n).length,0);
}

// Scoreboards send HTTP timestamps (not ISO). Reject stale cached responses.
(async()=>{
 const old=global.fetch;
 try{
  const now=Date.now(),date=KevDailyTickets.day(now);
  for(const [sport,age] of [['nfl',0],['ncaab',901]]){
   const testGame={...g,sport,start:new Date(now+3600000).toISOString()};
   global.fetch=async()=>({ok:true,headers:{get:k=>k==='date'?new Date(now).toUTCString():String(age)},
    json:async()=>({events:[{...body.events[0],date:testGame.start}]})});
   const quotes=PublicLines.load(sport,date,[testGame]);
   if(age)await assert.rejects(quotes,/Unverified scoreboard/);
   else assert.equal((await quotes).get(g.id).length,2);
  }
 }finally{global.fetch=old}
})().catch(e=>{console.error(e);process.exitCode=1});
