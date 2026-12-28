(()=>{
'use strict';
const $=id=>document.getElementById(id), C=KevDailyTickets,V=BetValue,R=Review,P=PeriodReview;
const esc=v=>String(v??'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]);
const pct=p=>(100*p).toFixed(1)+'%', odds=x=>x>0?'+'+x:String(x);
const time=x=>new Date(x).toLocaleTimeString('en-CA',{hour:'numeric',minute:'2-digit',timeZone:'America/Toronto'});
const menu=(id,rows,keep)=>{const el=$(id);el.replaceChildren(...rows.map(([v,t])=>new Option(t,v)));if(rows.some(([v])=>v===keep))el.value=keep;};
const get=async path=>{const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Source unavailable');return r.json()};
let data={},history={},mode='review',extra={},token=0,loading=false,checked=false,buttons=[],failed=false;
const sport=()=>$('sport').value,day=()=>$('day').value;
const upcoming=()=> (data.games||[]).filter(g=>g.sport===sport()&&Date.parse(g.start)>Date.now()).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start));
const slate=()=>upcoming().filter(g=>C.day(g.start)===day());
let publicLines=new Map(),fallbackKey='';
function fill(g,rows,n){
 const ref=(publicLines.get(g.id)||[]).filter(r=>V.fresh(r.observed_at,n,.25)&&!rows.some(x=>x.market===r.market&&x.side===r.side&&x.line===r.line));
 return rows.concat(ref);
}
function fallback(){
 const key=sport()+day();if(key===fallbackKey)return;
 publicLines=new Map();fallbackKey=key;
 const games=slate(),source=data;
 if(games.length)PublicLines.load(sport(),day(),games).then(m=>{if(key===fallbackKey&&source===data){for(const g of games)PublicLines.merge(g,m.get(g.id));publicLines=m;render()}}).catch(()=>{});
}
const game=()=>slate().find(g=>g.id===$('game').value);
const inbound=new URLSearchParams(location.search);
menu('sport',R.leagues.map(s=>[s,s.toUpperCase()]),inbound.get('sport'));
const fullMarkets=[...$('market').options].map(o=>[o.value,o.text]);
function assess(g,h,v,n){
 const a=P.period(v.market)?P.assess(g,h,v,n):R.assess(g,h,v,n);
 if(!a.error&&P.period(v.market))Object.assign(a,C.signal(a.win/(1-a.push),v.price));
 return a;
}
function reset(){
 const g=game();
 menu('market',[...fullMarkets,...P.markets(sport(),g)],$('market').value);
 const m=$('market').value;
 const sides=g?[['away',g.away],['home',g.home]]:[];
 if(m.endsWith('_RESULT'))sides.push(['tie','Tie']);
 menu('side',P.total(m)?[['over','Over'],['under','Under']]:sides);
 $('lineBox').hidden=P.noLine(m);
 $('line').placeholder=P.total(m)?(sport()==='nhl'?'e.g. 1.5':'Enter total'):(sport()==='nhl'?'e.g. +0.5':'e.g. -3.5');
 $('hint').textContent=(P.total(m)?'Use the total for the teams shown in the market.':m.endsWith('_RESULT')?'Tie is a separate selection. A tie loses for either team.':m==='ML'?'Choose the team to win.':'Enter the signed line for the selected team. A push returns your stake.')+(P.period(m)?' Enter your sportsbook price. Research only.':' Changing the market clears the old price.');
 $('line').value='';$('price').value='';checked=false;
}
function match(keep){
 const id=$('game').value;
 menu('game',slate().map(g=>[g.id,time(g.start)+' · '+g.matchup]),keep?id:null);
 if(!keep||id!==$('game').value)reset();
}
function dates(keep){
 const today=C.day(Date.now()),old=day(),ds=[...new Set([today,...upcoming().map(g=>C.day(g.start))])];
 menu('day',ds.map(d=>[d,d===today?'Today':d]),keep?old:upcoming().length?C.day(upcoming()[0].start):today);
 match(keep);
}
function projection(g,a,m){
 if(!P.period(m))return R.live(g,Date.now())?score(g):'';
 if(!a.projection)return '';
 const {away,home,title}=a.projection,margin=home-away;
 const spread=Math.abs(margin)<.05?'Even':esc(margin>0?g.home:g.away)+' −'+Math.abs(margin).toFixed(1);
 return '<div class="grid"><div><small>'+title+' projection</small><strong class="num">'+esc(g.away)+' '+away.toFixed(1)+' · '+esc(g.home)+' '+home.toFixed(1)+'</strong></div><div><small>Combined total</small><strong class="num">'+(away+home).toFixed(1)+'</strong></div><div><small>Model spread</small><strong class="num">'+spread+'</strong></div></div>';
}
function score(g){
 const s=g.score_projection;
 const result=s&&Number.isFinite(s.home)&&Number.isFinite(s.away)?esc(g.away)+' '+s.away.toFixed(1)+' · '+esc(g.home)+' '+s.home.toFixed(1):'Unavailable';
 const spread=Number.isFinite(g.margin)?(Math.abs(g.margin)<.05?'Even':esc(g.margin>0?g.home:g.away)+' −'+Math.abs(g.margin).toFixed(1)):'Unavailable';
 return '<div class="grid"><div><small>Projected score</small><strong class="num">'+result+'</strong></div><div><small>Model spread</small><strong class="num">'+spread+'</strong></div><div><small>Likely winner</small><strong class="num">'+(g.p_home===.5?'Even':esc(g.p_home>.5?g.home:g.away)+' '+pct(Math.max(g.p_home,1-g.p_home)))+'</strong></div></div>';
}
let picks=[];
const values=()=>({market:$('market').value,side:$('side').value,line:$('line').valueAsNumber,price:$('price').valueAsNumber,bank:$('bank').valueAsNumber,cap:Number($('cap').value)});
const verdict=a=>a.amount?'go':a.gap>0?'idea':'pass';
const gapText=a=>(a.gap>=0?'+':'')+(a.gap*100).toFixed(2)+' pp';
const badge=a=>'<span class="verdict">'+(a.amount?'✓ GO':a.error?'NO ESTIMATE':a.meets?'MODEL EDGE':a.gap>0?'SMALL EDGE':'× PASS')+'</span>';
function edgeInfo(a){
 if(a.error)return '';
 return '<p class="edge">'+gapText(a)+' vs break-even (pushes excluded)'+(a.target5?' · 5-point target: '+odds(a.target5)+' or better':'')+'</p>';
}
function name(g,v){
 const team=g[v.side];
 if(P.period(v.market)){
  const label=P.markets(g.sport,g).find(([m])=>m===v.market)[1];
  const side=P.total(v.market)?v.side:v.side==='tie'?'Tie':team;
  return label+' · '+side+(P.noLine(v.market)?'':' '+(P.total(v.market)?v.line:odds(v.line)))+' at '+odds(v.price);
 }
 return (v.market==='TOTAL'?v.side+' '+v.line:team+(v.market==='ML'?' ML':' '+odds(v.line)))+' at '+odds(v.price);
}
function compare(n){
 $('compare').hidden=!picks.length;
 $('saved').innerHTML=picks.map(({id,start,label,matchup,selection},i)=>{
  const g=data.games?.find(x=>x.id===id&&x.start===start);
  const a=assess(g,history,{...selection,bank:values().bank,cap:values().cap},n);
  return '<article class="'+verdict(a)+'"><div class="line">'+badge(a)+'<b>Max $'+a.amount+'</b></div><small>'+esc(matchup)+'</small><h2>'+esc(label)+'</h2>'+
   (a.error?'':'<p>Win '+pct(a.win)+' · Loss '+pct(a.loss)+' · Push '+pct(a.push)+'</p>')+
   edgeInfo(a)+'<p>'+esc(a.error||a.reason)+'</p>'+projection(g,a,selection.market)+'<button data-drop="'+i+'">Remove</button></article>';
 }).join('');
}
function result(g,n){
 $('result').className=checked?'pass':'';
 const partial=P.period($('market').value);
 if(!g||(!partial&&!R.live(g,n)))return '<h2 class="verdict">NO FORECAST · $0 maximum</h2><p>'+(!g?'No upcoming matchup selected.':esc(g.forecast_available?'The model has expired.':g.decision?.why||'Forecast unavailable.'))+'</p>';
 if(partial&&!checked)return '<p>Enter the selection above and choose Review &amp; compare for a period estimate. Full-game prices below switch markets.</p>';
 let out=partial?'':score(g);
 if(!checked)return out+'<p>Choose a line below or enter your own odds.</p>';
 const a=assess(g,history,values(),n);
 if(partial)out=projection(g,a,values().market);
 $('result').className=verdict(a);
 if(a.error)return badge(a)+out+'<p class="warn">'+esc(a.error)+' · $0 maximum</p>';
 const title=a.win>a.loss?'Leans win':a.loss>a.win?'Leans loss':'Even';
 return '<div class="line">'+badge(a)+'<strong>'+esc(name(g,values()))+'</strong></div><div class="line"><h2>'+title+' · '+pct(a.win)+' win</h2><b>Max $'+a.amount+'</b></div><div class="bar"><i style="width:'+a.win*100+'%"></i><em style="width:'+a.push*100+'%"></em></div><div class="line"><span>Loss '+pct(a.loss)+' · Push '+pct(a.push)+'</span><span>Break-even '+pct(a.breakEven)+'</span></div>'+edgeInfo(a)+'<p>'+esc(a.basis)+' · Model return per $1: '+(a.ev>=0?'+':'')+a.ev.toFixed(3)+'</p><p class="warn">'+esc(a.reason)+'</p>'+(a.q?'<small>Reference: '+esc(a.q.book)+' '+odds(a.q.price)+' · '+time(a.q.observed_at)+' ET</small>':'')+out;
}
function lines(g,rows){
 return rows.map(q=>'<button class="offer" data-row="'+(buttons.push([g,q])-1)+'"><span>'+esc(q.pick)+'<br><small>'+esc(q.book)+' · '+time(q.observed_at)+' ET · '+(q.reference_only?'Reference only':q.qualified?'Qualified':q.held?'Research · source hold':'Research')+'</small></span><strong>'+odds(q.price)+'<br><small>'+(q.reference_only?'Check at book':pct(q.probability*(1-q.push))+' win · '+gapText(q))+'</small></strong></button>').join('')||'<p class="muted">No current quoted selections.</p>';
}
function draft(g,rows,n){
 if(!R.live(g,n))return '<p>Waiting for a fresh forecast.</p>';
 const picks=R.players(g,V.fresh(extra.reportAt,n,2)?extra.roles:[],extra.props||[],n),pair=R.pair(rows.filter(x=>!x.reference_only&&!x.held),picks);
 const note=extra.pending?'Checking roles…':extra.error?'Player or injury feed unavailable. Team lines only.':!picks.length?'No eligible player with a recent role check.':'';
 return (pair.length?'<p class="tag">'+(pair.some(x=>x.id)?'Projected roles':'Team markets only')+'</p>'+pair.map(x=>'<p>'+esc(x.pick)+' · <b>'+pct(x.p)+'</b><br><small>'+esc(x.role||x.book)+'</small></p>').join(''):'<p>No compatible pair yet.</p>')+'<small>'+note+'</small>';
}
function render(){
 const games=slate(),n=Date.now(),rows=games.map(g=>fill(g,R.offers(g,history,n),n));buttons=[];
 const current=games.filter(g=>R.live(g,n)).length;
 $('status').textContent=failed?'Unable to load model data. All reviews paused.':!data.generated_at?'Loading current games…':
 games.length+' upcoming · '+current+' current forecasts · '+rows.flat().filter(q=>!q.reference_only).length+' model lines · '+rows.flat().filter(q=>q.reference_only).length+' reference prices · '+rows.flat().filter(q=>q.qualified).length+' qualified · '+rows.flat().filter(r=>r.meets).length+' at 5+ points · Updated '+new Date(data.generated_at).toLocaleString('en-CA',{timeZone:'America/Toronto'})+' ET'+(!V.fresh(data.generated_at,n,6)?' · Stale schedule — some games may be missing.':'');
 $('single').hidden=$('match').hidden=mode!=='review';$('multi').hidden=mode==='review';
 for(const id of ['review','edges','find','sgp'])$(id).setAttribute('aria-pressed',String(id===mode));
 $('sgp').hidden=!['nba','nhl','nfl'].includes(sport());
 if(mode==='review'){
  compare(n);
  const g=game();$('title').textContent=g?g.away_name+' at '+g.home_name:'No upcoming game';
  $('check').disabled=!g;$('result').innerHTML=result(g,n);
  $('quotes').innerHTML=g?lines(g,rows[games.indexOf(g)]):'Choose another date or league.';return;
 }
 if(mode==='edges'){
  const ideas=rows.flat().filter(r=>r.meets&&!r.reference_only).sort(C.rank);
  $('heading').textContent=ideas.length+' prices with a 5+ point model edge';
  $('explain').textContent='Model chance minus break-even, excluding pushes. Tap a line to see the risk limit and any source hold. Research prices are not qualified bets.';
  $('list').innerHTML=ideas.map(r=>{
   const g=games.find(x=>x.id===r.game_id);
   return '<article><small>'+time(g.start)+' ET</small><h2>'+esc(g.matchup)+'</h2>'+lines(g,[r])+'</article>';
  }).join('')||'<p>No current prices clear five points. Check All lines or enter your own price.</p>';
  return;
 }
 const sg=mode==='sgp';
 $('heading').textContent=sg?'Two-leg drafts by matchup':'All current prices';
 $('explain').textContent=sg?'Research only. ESPN injury flags and roster roles screen players. Player chances assume participation; projected roles are not confirmed lineups. Verify active lists and exact markets before kickoff. The book sets the combined price. No combined probability or stake is inferred.':'Includes prices outside the Daily Tickets range. Tap a line to review the bet. Research does not qualify for a stake.';
 $('list').innerHTML=games.map((g,i)=>'<article><div class="line"><h2>'+esc(g.matchup)+'</h2><small>'+time(g.start)+' ET</small></div>'+(sg?draft(g,rows[i],n):lines(g,rows[i]))+'</article>').join('')||'<p>No upcoming games on this date.</p>';
}
async function loadExtra(){
 const id=++token,s=sport(),d=day(),base='../props-edge/data/',now=Date.now();
 extra={pending:true};fallback();render();
 if(!slate().some(g=>R.live(g,now)))return;
 
 if(mode!=='sgp'||id!==token)return;
 try{
  const report=await PublicLines.injuries(s);
  if(id!==token)return;
  const available=PublicLines.injuryScreen(report,Date.now());
  let roles=[],props=[];
  if(s==='nfl'){
   const [meta,legs,source]=await Promise.all([get(base+'nfl-weekly/manifest.json'),get(base+'legs.json'),get(base+'meta.json')]);
   if(!V.fresh(meta.generated_at,now,6))throw Error();
   const weeks=meta.weeks.filter(w=>/^week-\d+\.json$/.test(w.file)&&Date.parse(w.last_kickoff)>now&&C.day(w.last_kickoff)>=d).sort((a,b)=>Date.parse(a.last_kickoff)-Date.parse(b.last_kickoff)).slice(0,2);
   const files=await Promise.all(weeks.map(w=>get(base+'nfl-weekly/'+w.file)));
   roles=files.filter(x=>x.generated_at===meta.generated_at).flatMap(x=>x.rows);props=legs.map(a=>({...a,source_stamp:source.generated_at}));
  }else{
   const [stats,manifest]=await Promise.all([get(base+'player-stats/'+s+'/'+d+'.json'),get(base+'labs/'+s+'/manifest.json')]);
   const file=manifest.chunks.find(x=>x.day===d)?.file;
   if(!/^day-\d+\.json$/.test(file)||!V.fresh(stats.generated_at,now,6)||stats.day!==d||stats.sport!==s.toUpperCase())throw Error();
   const chunk=await get(base+'labs/'+s+'/'+file);
   if(chunk.day!==d||chunk.generated_at!==manifest.generated_at||!V.fresh(chunk.generated_at,now,6)||!V.fresh(chunk.source_model_at,now,6))throw Error();
   roles=stats.rows;props=s==='nba'?chunk.milestone_forecasts:chunk.goal_scorers;
  }
  if(id===token)extra={roles:roles.filter(available),props,reportAt:report.timestamp};
 }catch{if(id===token)extra={error:true};}
 if(id===token)render();
}
async function refresh(){
 if(loading)return;loading=true;$('refresh').disabled=true;
 const keep=!!data.generated_at;
 try{
  const [sys,h,periods]=await Promise.all([get('data/system.json'),get('data/daily-performance.json').catch(()=>({})),get('data/spreads/periods.json').catch(()=>({}))]);
  if(!Array.isArray(sys.games)||!Number.isFinite(Date.parse(sys.generated_at)))throw Error();
  data=sys;history={...h,periods};failed=false;
 }catch{data={};history={};failed=true;}
 fallbackKey='';dates(keep);
 if(!keep&&inbound.get('game')){
  const g=upcoming().find(g=>g.id===inbound.get('game'));
  if(g){$('day').value=C.day(g.start);match(false);$('game').value=g.id;reset();}
 }
 loading=false;$('refresh').disabled=false;loadExtra();
}
function view(v){mode=v;loadExtra();}
for(const id of ['review','edges','find','sgp'])$(id).onclick=()=>view(id);
$('sport').onchange=()=>{if(mode==='sgp'&&!['nba','nhl','nfl'].includes(sport()))mode='find';dates(false);loadExtra()};
$('day').onchange=()=>{match(false);loadExtra()};
$('game').onchange=$('market').onchange=()=>{reset();render()};
$('side').onchange=()=>{$('price').value='';$('line').value='';checked=false;render()};
for(const id of ['line','price','cap','bank'])$(id).oninput=()=>{checked=false;render()};
$('check').onclick=()=>{
 const g=game(),v=values();checked=true;
 if(g&&Number.isSafeInteger(v.price)&&V.decimal(v.price)&&(P.noLine(v.market)||Number.isInteger(v.line*2)&&(!P.total(v.market)||v.line>0))){
  picks=picks.filter(x=>x.id!==g.id||x.selection.market!==v.market||x.selection.side!==v.side||!P.noLine(v.market)&&x.selection.line!==v.line);
  picks.unshift({id:g.id,start:g.start,label:name(g,v),matchup:g.sport.toUpperCase()+' · '+g.matchup+' · '+day(),selection:{market:v.market,side:v.side,price:v.price,line:v.line}});
 }
 render();$('result').scrollIntoView({block:'nearest'});
};
$('clear').onclick=()=>{picks=[];render()};
$('saved').onclick=ev=>{const b=ev.target.closest('[data-drop]');if(b){picks.splice(+b.dataset.drop,1);render()}};
document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-row]');if(!b)return;
 const [g,q]=buttons[Number(b.dataset.row)];$('game').value=g.id;$('market').value=q.market;reset();
 $('side').value=q.side;$('line').value=q.line??'';$('price').value=q.price;checked=true;mode='review';render();$('result').scrollIntoView({block:'nearest'});
});
$('refresh').onclick=refresh;setInterval(()=>{if(!document.hidden)refresh()},180000);
setInterval(()=>{if(!document.hidden){match(true);render()}},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.type==='kevbotbets:activate')refresh()});
refresh();
})();
