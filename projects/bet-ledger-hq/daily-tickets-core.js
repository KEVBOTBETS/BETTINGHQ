(function(root,factory){const C=factory(typeof module==='object'?require('./value-core.js'):root.BetValue);if(typeof module==='object')module.exports=C;else root.KevDailyTickets=C;})(typeof globalThis==='undefined'?this:globalThis,function(V){
 'use strict';const sports=['nfl','ncaaf','nba','ncaab','nhl','mlb','wnba'];
 const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
 const priceHours=s=>['nba','nhl','ncaab'].includes(s)?1.5:s==='ncaaf'?3:4;
 const isCurrent=(q,g,now)=>q.fresh&&q.odds_verified!==false&&!q.reference_only&&q.price_source!=='model'&&
  (!q.quote_status||q.quote_status==='observed')&&!q.filtered&&!q.validation_policy?.paused&&q.book&&
  !/model|unknown|unavailable|unspecified/i.test(q.book)&&V.decimal(q.price)!==null&&
  V.fresh(q.observed_at,now,q.refresh_only ? .25:priceHours(g.sport))&&Date.parse(q.observed_at)<Date.parse(g.start);
 const bookKey=q=>q.book.toLowerCase().replace(/ via espn$/,'').replace(/[^a-z0-9]/g,'');
 const contract=q=>[q.market,q.side,q.line??''].join('|');
 function shop(g,now){
  const prices=new Map();
  for(const q of g.selections||[]){
   if(!isCurrent(q,g,now))continue;
   const k=contract(q),book=bookKey(q);if(!prices.has(k))prices.set(k,new Map());
   const group=prices.get(k),old=group.get(book);
   if(!old||Date.parse(q.observed_at)>Date.parse(old.observed_at))group.set(book,q);
  }
  const comparisons=new Map();
  for(const [k,books] of prices){
   const fair=[],list=[];
   for(const [b,q] of books){
    const side={home:'away',away:'home',over:'under',under:'over'}[q.side];
    const other=prices.get(contract({...q,side,line:q.market==='ATS'?-q.line:q.line}))?.get(b);
    list.push({book:q.book,price:q.price,observed_at:q.observed_at});
    if(!other||Date.parse(q.observed_at)!==Date.parse(other.observed_at))continue;
    const a=1/V.decimal(q.price),sum=a+1/V.decimal(other.price);
    if(sum>=.98&&sum<=1.25)fair.push(a/sum);
   }
   fair.sort((a,b)=>a-b);const m=Math.floor(fair.length/2);
   comparisons.set(k,{list:list.sort((a,b)=>V.decimal(b.price)-V.decimal(a.price)),paired:fair.length,
    median:fair.length?(fair[m]+fair[Math.floor((fair.length-1)/2)])/2:null});
  }
  return {prices,comparisons};
 }
 const key=r=>[r.game_id,r.market,r.side,r.line??'',r.book,r.price,r.model_version,r.probability,r.push_prob,r.qualified].join('|');
 function history(evidence,g,q){const version=q.model_version||'unversioned';return (evidence?.cohorts||[]).filter(r=>r.sport===g.sport&&r.market===q.market&&r.version===version&&(!g.season||Number(r.season)===Number(g.season))).sort((a,b)=>Number(b.season)-Number(a.season))[0]||null;}
 const evidenceRank=r=>{const h=r.history?.preferred;return h?.n>=30&&h?.dates>=10?(h.roi>0?1:-1):0;};
 // Prices are compared to the probability conditional on the bet settling.
 const defaultBank=1500,minimum=15;
 function signal(probability,price){
  const d=V.decimal(price);
  if(!d||!Number.isFinite(probability)||probability<=0||probability>=1)return null;
  const gap=probability-1/d;
  return {gap,meets:gap>=.05-1e-12,target5:probability>.05?V.american(1/(probability-.05)):null};
 }
 function riskLimit(bank,cap,d,stressed){
  if(!Number.isFinite(bank)||bank<=0||!Number.isFinite(stressed)||!(d>1))return 0;
  const limit=Math.min(cap,50,bank*.01,bank*Math.max(0,(stressed*d-1)/(4*(d-1))));
  return [50,25,20,15].find(x=>x<=limit)||0;
 }
 function rank(a,b){
  return Number(b.qualified)-Number(a.qualified)||Number(b.meets)-Number(a.meets)||
   Number(a.held||false)-Number(b.held||false)||b.gap-a.gap||a.start.localeCompare(b.start);
 }
 function options(system,evidence,{sport='all',now=Date.now(),date=day(now),allMarkets=false,quoted=false,minDecimal=1+100/150,maxDecimal=3}={}){
  const rows=[];for(const g of system?.games||[]){if(g.forecast_available===false||!Number.isFinite(Date.parse(g.start))||sport!=='all'&&g.sport!==sport||!sports.includes(g.sport)||Date.parse(g.start)<=now||day(g.start)!==date||!V.fresh(g.publication_at,now,['ncaaf','ncaab'].includes(g.sport)?4:6))continue;
   const unique=new Map(),market=shop(g,now);for(const q of g.selections||[]){const d=V.decimal(q.price),p=V.number(q.probability),push=V.number(q.push_prob)??0;
    if(!isCurrent(q,g,now)||market.prices.get(contract(q))?.get(bookKey(q))!==q||!['ML','ATS','TOTAL'].includes(q.market)||q.market!=='ML'&&V.number(q.line)===null||!(['ML','ATS'].includes(q.market)?['home','away']:['over','under']).includes(q.side)||d<minDecimal-1e-9||d>maxDecimal||p===null||p<=0||(!quoted&&p<=.5)||p>=1||push<0||push>=1)continue;
    const h=history(evidence,g,q),scale=q.market==='ML'&&V.fresh(evidence?.generated_at,now,24)?h?.confidence?.scale:1,
     reserve=scale>=.7&&scale<1&&p>.5?(p-.5)*(1-scale):0,stressed=Math.max(0,p-.03-reserve),ev=(1-push)*(p*d-1),stressEV=(1-push)*(stressed*d-1),target=stressed>0?V.american((1+.02/(1-push))/stressed):null;
    // The preferred list has model-positive research ideas, never invented offers.
    if(ev<=0&&!quoted)continue;
    const bucket=h?.buckets?.[Math.floor(p*10)+':'+Math.floor(d*4)],stamp=Date.parse(evidence?.generated_at);
    const tracked=!q.refresh_only&&g.sport==='ncaab'&&q.market==='ML'&&q.tier==='RESEARCH'&&q.model_version&&g.season&&g.forecast_available&&Number.isFinite(g.p_home)&&Math.abs(p-(q.side==='home'?g.p_home:1-g.p_home))<.00001&&p>.5&&Number.isFinite(stamp)&&stamp<=now&&now-stamp<=24*3600000&&bucket?.priced>=100&&bucket.n>=100&&bucket.dates>=20&&bucket.roi>0&&bucket.lower*d>=1.02&&stressEV>=.02;
    const priced=h?.preferred,qualified=tracked||!q.held&&!!q.qualified&&stressEV>=.02&&priced?.n>=30&&priced?.priced>=30&&priced?.dates>=10&&priced?.roi>0;
    const priority=['ncaab','ncaaf','nfl'].includes(g.sport),hist=h?.preferred;
    // A ranking sensitivity check only: shrink the estimated edge toward break-even when evidence is thin.
    const n=hist?.priced||0,weight=n/(n+50),minutes=Math.max(0,(now-Date.parse(q.observed_at))/60000),confidenceEV=stressEV*Math.max(.20,weight)-.01*Math.min(1,minutes/90);
    const r={...q,reserve,comparison:market.comparisons.get(contract(q)),...signal(p,q.price),priority,confidenceEV,minutes,game_id:g.id,event_id:g.event_id,sport:g.sport,matchup:g.matchup,start:g.start,publication_at:g.publication_at,decimal:d,push,probability:p,stressed:tracked?Math.min(stressed,bucket.lower):stressed,ev,stressEV,target,history:h,tracked:!!tracked,qualified,source_qualified:!!q.qualified};r.id=key(r);
    const name=contract(q),prior=unique.get(name);if(!prior||d>prior.decimal||d===prior.decimal&&Date.parse(r.observed_at)>Date.parse(prior.observed_at))unique.set(name,r);
   }rows.push(...unique.values());}
  rows.sort((a,b)=>Number(b.qualified)-Number(a.qualified)||evidenceRank(b)-evidenceRank(a)||(b.history?.all?.n>=30?b.history.all.lower:0)-(a.history?.all?.n>=30?a.history.all.lower:0)||(b.priority?b.confidenceEV:b.stressEV)-(a.priority?a.confidenceEV:a.stressEV)||b.stressEV-a.stressEV||a.start.localeCompare(b.start)||a.id.localeCompare(b.id));
  // One option per game prevents opposite sides or duplicate correlated singles.
  if(allMarkets)return rows;const seen=new Set();return rows.filter(r=>{if(seen.has(r.game_id))return false;seen.add(r.game_id);return true;});
 }
 // Wider prices and underdogs can qualify as model ideas, never by themselves as verified plays.
 function board(system,evidence,config={}){
  const base={...config,allMarkets:true},preferred=options(system,evidence,base);
  const qualified=new Set(preferred.filter(r=>r.qualified&&V.fresh(evidence?.generated_at,base.now??Date.now(),24)).map(r=>r.id));
  const prices=options(system,evidence,{...base,quoted:true,minDecimal:1,maxDecimal:Infinity})
   .map(r=>({...r,qualified:qualified.has(r.id),bettable:true})).sort(rank);
  const ideas=prices.filter(r=>r.meets);
  const picks=prices.filter(r=>r.qualified||r.meets||r.ev>0&&r.probability>.5&&r.decimal>=1+100/150-1e-9&&r.decimal<=3);
  const seen=new Set(),best=picks.filter(r=>!seen.has(r.game_id)&&seen.add(r.game_id));
  return {prices,ideas,best,preferred};
 }
 // A shared order for the seven league boards and the daily desk. A negative
 // comparison is still viewable but never suggested by automatic preview.
 function perGame(system,evidence,config={},data=board(system,evidence,config)){
  const seen=new Set(),rows=[];
  const add=r=>{if(!seen.has(r.game_id)){seen.add(r.game_id);rows.push(r)}};
  for(const r of data.best)add(r);
  for(const r of data.prices)add(r);
  for(const r of shortlist(system,evidence,{...config,limit:Infinity}))if(!r.bettable)add(r);
  return rows;

 }
 function shortlist(system,evidence,config={}){
  const now=config.now??Date.now(),date=config.date||day(now),sport=config.sport||'all',limit=config.limit??10;
  const current=options(system,evidence,{...config,now,date,sport}).map(r=>({...r,bettable:true})),seen=new Set(current.map(r=>r.game_id)),forecasts=[];
  for(const g of system?.games||[]){const p=V.number(g.p_home);
   if(seen.has(g.id)||!sports.includes(g.sport)||sport!=='all'&&g.sport!==sport||!Number.isFinite(Date.parse(g.start))||Date.parse(g.start)<=now||day(g.start)!==date||!g.forecast_available||p===null||p<=0||p>=1||!V.fresh(g.publication_at,now,['ncaaf','ncaab'].includes(g.sport)?4:6))continue;
   const side=p>=.5?'home':'away',probability=side==='home'?p:1-p,stressed=Math.max(0,probability-.03),row={game_id:g.id,event_id:g.event_id,sport:g.sport,matchup:g.matchup,start:g.start,publication_at:g.publication_at,market:'ML',side,pick:(g[side+'_name']||g[side]||side)+' to win',probability,stressed,price:null,book:null,decimal:null,qualified:false,bettable:false,model_version:g.model_version,target:V.american(1.02/stressed),reason:'Forecast only — no fresh preferred-price positive-value offer. Confirm a current price before building a ticket.'};
   row.history=history(evidence,g,row);row.id='forecast|'+g.id;forecasts.push(row);
  }
  forecasts.sort((a,b)=>b.probability-a.probability||a.start.localeCompare(b.start)||a.game_id.localeCompare(b.game_id));
  return [...current,...forecasts].slice(0,limit);
 }
 function strong(row){return !!row.qualified&&row.stressed>=.60&&row.history?.preferred?.priced>=100&&row.history?.preferred?.dates>=20&&row.history?.preferred?.roi>0&&(1-(row.push||0))*(row.stressed*row.decimal-1)>=.05;}
 function stake(row,{bankroll=defaultBank,budget=20,remaining=budget}={}){
  if(row.bettable===false||V.decimal(row.price)===null||!Number.isFinite(bankroll)||bankroll*.01<minimum||remaining<minimum||budget<minimum)
   return {amount:0,reason:'A current price, 1% bankroll room and $15 remaining budget are required.'};
  if(row.qualified&&riskLimit(bankroll,minimum,row.decimal,row.stressed)<minimum)
   return {amount:0,reason:'Risk ceiling below $15; no stake.'};
  return {amount:minimum,reason:row.qualified?'$15 qualified single.':'$15 simulation only. No recommended stake.'};
 }
 function ticket(rows,amounts,{bankroll=defaultBank,budget=20,now=Date.now()}={}){
  const seen=new Set(),errors=[];let risk=0,profit=0;
  rows.forEach(r=>{if(r.bettable===false||V.decimal(r.price)===null)errors.push('A forecast without a usable current price cannot enter a ticket.');const amount=Number(amounts[r.id]);if(amount!==minimum)errors.push('Use $15 per single.');else{
   risk+=amount;profit+=amount*(r.decimal-1);
   if(!stake(r,{bankroll,budget:minimum}).amount)errors.push('A single exceeds the bankroll or risk limit.');
  }if(seen.has(r.game_id))errors.push('Only one single per game.');seen.add(r.game_id);if(Date.parse(r.start)<=now||!V.fresh(r.observed_at,now,r.refresh_only ? .25:priceHours(r.sport))||!V.fresh(r.publication_at,now,['ncaaf','ncaab'].includes(r.sport)?4:6))errors.push('A game started or its source/price expired. Refresh before exporting.');});
  if(!rows.length)errors.push('Choose at least one single.');if(!Number.isFinite(Number(budget))||risk>Number(budget))errors.push('The selected stakes exceed the daily budget.');
  return {risk,profit,returnIfAllWin:risk+profit,errors:[...new Set(errors)],kind:'Separate singles, not a parlay'};
 }
 return {sports,day,signal,rank,board,shop,perGame,defaultBank,minimum,riskLimit,options,shortlist,strong,stake,ticket,history};
});
