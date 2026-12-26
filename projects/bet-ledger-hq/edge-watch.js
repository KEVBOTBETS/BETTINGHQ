// Today uses the exact same conditional price comparison as Daily Tickets.
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),C=window.KevDailyTickets;
 let system,loading=false;
 function render(){
  const date=$('date').value||C.day(Date.now()),sport=$('sport').value||'all';
  const seen=new Set(),cards=[];
  for(const r of C.board(system,null,{date,sport}).ideas){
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
   const res=await fetch('data/system.json',{cache:'no-store',signal:AbortSignal.timeout(15000)});
   if(!res.ok)throw Error();
   const data=await res.json();system=Array.isArray(data.games)?data:null;
  }catch{system=null;}
  loading=false;render();
 }
 for(const id of ['date','sport'])$(id).addEventListener('change',render);
 setInterval(()=>{if(!document.hidden)render()},30000);
 setInterval(()=>{if(!document.hidden)load()},180000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();load()}});
 load();
})();
