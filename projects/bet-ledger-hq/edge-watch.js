// Today uses the exact same conditional price comparison as Daily Tickets.
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),C=window.KevDailyTickets;
 let system,history,loading=false;
 function summary(){
  const box=$('slate-summary');if(!box)return;
  const now=Date.now(),date=C.day(now);
  const games=(system?.games||[]).filter(g=>Date.parse(g.start)>now&&C.day(g.start)===date);
  const items=[];
  for(const sport of C.sports){
   const count=games.filter(g=>g.sport===sport).length;if(!count)continue;
   const board=C.board(system,history,{date,sport,now});
   const link=document.createElement('a'),title=document.createElement('b'),text=document.createElement('small');
   link.href='./#daily-'+sport;link.target='_top';
   title.textContent=sport.toUpperCase()+' →';
   text.textContent=new Set(board.prices.map(q=>q.game_id)).size+'/'+count+' games priced · '+board.prices.filter(q=>q.qualified).length+' qualified bets';
   link.append(title,text);items.push(link);
  }
  box.replaceChildren(...items);box.hidden=!items.length;
 }
 function render(){
  summary();
  const date=$('date').value||C.day(Date.now()),sport=$('sport').value||'all';
  const seen=new Set(),cards=[];
  for(const r of C.board(system,history,{date,sport}).ideas){
   if(seen.has(r.game_id))continue;
   seen.add(r.game_id);
   const card=document.createElement('article'),a=document.createElement('a'),p=document.createElement('p');
   a.target='_top';a.href='./#daily-'+r.sport;
   a.textContent=r.sport.toUpperCase()+' · '+r.matchup+' · '+r.pick+' '+(r.price>0?'+':'')+r.price;
   p.textContent='+'+(r.gap*100).toFixed(2)+' pp · '+r.book+' · '+Math.floor(r.minutes)+' min ago'+(r.held?' · Source hold':'');
   card.append(a,p);cards.push(card);
   if(cards.length===10)break;
  }
  $('edge-list').replaceChildren(...cards);
  $('edge-watch').hidden=!cards.length;
 }
 async function load(){
  if(loading)return;
  loading=true;
  try{
   const options={cache:'no-store',signal:AbortSignal.timeout(15000)};
   const [res,stats]=await Promise.all([fetch('data/system.json',options),fetch('data/daily-performance.json',options).then(r=>r.ok?r.json():null).catch(()=>null)]);
   history=stats;
   if(!res.ok)throw Error();
   const data=await res.json();system=Array.isArray(data.games)?data:null;
   render();
   if(system&&window.PublicLines)await window.PublicLines.refresh(system);
  }catch{system=null;}
  loading=false;render();
 }
 $('refresh')?.addEventListener('click',load);
 for(const id of ['date','sport'])$(id).addEventListener('change',render);
 setInterval(()=>{if(!document.hidden)render()},30000);
 setInterval(()=>{if(!document.hidden)load()},180000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();load()}});
 load();
})();
