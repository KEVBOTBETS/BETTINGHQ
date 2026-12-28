(()=>{'use strict';const C=window.KevDailyTickets,$=s=>document.querySelector(s),e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),money=n=>'$'+Number(n).toFixed(2),pct=n=>Number.isFinite(n)?(n*100).toFixed(1)+'%':'Not recorded',odd=n=>n==null?'Unavailable':(n>0?'+':'')+n;
 const markets={ML:'Moneyline',ATS:'Spread / puck line',TOTAL:'Total'},state={system:null,evidence:null,rows:[],displayRows:[],draft:new Map(),amounts:{},busy:false,failed:true,lastLoad:0,followToday:true};
 const query=new URLSearchParams(location.search),sport=query.get('sport');$('#daily-sport').value=C.sports.includes(sport)?sport:'all';$('#daily-date').value=C.day(Date.now());
 document.querySelector('.daily-leagues').innerHTML=['all',...C.sports].map(s=>`<a href="./#${s==='all'?'daily-tickets':'daily-'+s}" target="_top" data-daily-league="${s}" ${s===$('#daily-sport').value?'aria-current="page"':''}>${s==='all'?'All sports':s.toUpperCase()}</a>`).join('');
 const visitKey='bhq-last-markets-v1',priorVisit=(()=>{try{return JSON.parse(localStorage.getItem(visitKey)||'{}')||{}}catch{return {}}})(),seenVisit={...priorVisit};
 function signature(r){return [r.book,r.price,r.qualified,r.probability?.toFixed(3)].join('|');}
 function ident(r){return [r.game_id,r.market,r.side,r.line].join('|');}
 function params(){return {sport:$('#daily-sport').value,date:$('#daily-date').value};}
 const bank=()=>$('#daily-bank').valueAsNumber;
 function validDraft(){const rows=[...state.draft.values()],audit=C.ticket(rows.map(r=>state.rows.find(q=>q.id===r.id)||r),state.amounts,{bankroll:bank(),budget:Number($('#daily-budget').value)});if(state.failed)audit.errors.push('The latest publication could not be verified. Refresh before exporting.');for(const r of rows)if(!state.rows.some(q=>q.id===r.id))audit.errors.push('A draft quote changed, expired, or no longer matches these filters. Remove it and select a current option.');audit.errors=[...new Set(audit.errors)];return audit;}
 function analysisCard(r,g){
  const home=g?.home_name||g?.home||'the home team',away=g?.away_name||g?.away||'the visitors',margin=g?.margin,total=g?.score_projection?.total;
  const team=r.side==='home'?home:away,lead=Number.isFinite(margin)?(margin===0?'The score projection has these teams level.':(margin>0?home:away)+' projects ahead by '+Math.abs(margin).toFixed(1)+'.'):'';
  let angle;
  if(r.market==='TOTAL')angle=Number.isFinite(total)?'The scoring projection is '+total.toFixed(1)+' against a posted '+r.line+'. That puts the forecast '+Math.abs(total-r.line).toFixed(1)+' points '+(total>=r.line?'above':'below')+' the number.':'The question is whether '+home+' and '+away+' combine for '+(r.side==='over'?'more':'fewer')+' than '+r.line+'. No independent projected score is available to confirm the size of that gap.';
  else if(r.market==='ATS')angle=lead+' '+team+(r.line<0?' must win by more than '+Math.abs(r.line):r.line>0?' can lose by fewer than '+r.line+' and still cover':' needs the outright win')+'.'+(Number.isInteger(r.line)?' Landing exactly on the line is a push.':'');
  else angle=(lead||'This is a straight winner selection.')+' For '+team+', the margin of victory does not change the payout.';
  const gap=(r.probability-1/r.decimal)*100,h=r.history?.preferred;
  const price=r.book+' showed '+odd(r.price)+' at '+new Date(r.observed_at).toLocaleTimeString('en-CA',{timeZone:'America/Toronto',hour:'numeric',minute:'2-digit'})+' Toronto time. At that price the break-even rate is '+pct(1/r.decimal)+'. The model puts the pick at '+pct(r.probability)+', '+Math.abs(gap).toFixed(1)+' percentage points '+(gap>=0?'above':'below')+' break-even, excluding pushes.';
  const evidence=h?.priced?'The comparable price range has '+h.priced+' recorded outcomes across '+h.dates+' game dates, with simulated ROI of '+pct(h.roi)+'.':'There is no matching set of priced results here to show that this estimate has made money.';
  const verdict=r.qualified?'This clears the desk’s qualification rules at the recorded price.':'This stays on the research list. A listed price and a model opinion are not enough to qualify it.';
  return '<details class="match-analysis" data-key="'+e(r.id)+'"><summary>Read the matchup and price analysis</summary><p>'+e(angle.trim())+'</p><p>'+e(price)+'</p><p>'+e(evidence+' '+verdict)+'</p><p>'+e('Recheck at the book: the model’s target is '+odd(r.target)+' or better for this exact selection. A different line needs a new projection.')+'</p><label>Your American odds at the same line <input type="number" data-check-price aria-label="Your American odds"></label><output aria-live="polite"></output></details>';
 }
 $('#daily-search').addEventListener('input',render);
 $('#daily-shortcuts').addEventListener('click',ev=>{const b=ev.target.closest('[data-mode]');if(b){$('#daily-view').value=b.dataset.mode;render()}});
 $('#daily-options').addEventListener('input',ev=>{if(!ev.target.matches('[data-check-price]'))return;const box=ev.target.closest('details'),r=state.displayRows.find(x=>x.id===box.dataset.key),a=Number(ev.target.value),d=window.BetValue.decimal(a);box.querySelector('output').textContent=!r||!Number.isInteger(a)||!d?' Enter valid American odds.':(r.stressed*d-1)*(1-r.push)>=.02?' Meets the model price buffer at the unchanged line; qualification is separate.':' Below the model price buffer.';});
 function render(){
  document.querySelectorAll('[data-daily-league]').forEach(a=>{if(a.dataset.dailyLeague===$('#daily-sport').value)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
  if(state.followToday)$('#daily-date').value=C.day(Date.now());const unit=C.minimum,selected=params(),now=Date.now();
  const board=state.failed?{prices:[],best:[],ideas:[],preferred:[]}:C.board(state.system,state.evidence,{...selected,now});
  state.rows=board.prices;
  const games=(state.system?.games||[]).filter(g=>(selected.sport==='all'||g.sport===selected.sport)&&Date.parse(g.start)>now&&C.day(g.start)===selected.date);
  const mode=$('#daily-view').value,offers=board.preferred,marketRows=board.prices,qualified=marketRows.filter(r=>r.qualified);
  const priced=new Set(board.prices.map(r=>r.game_id));
  const forecastRows=state.failed?[]:C.shortlist(state.system,state.evidence,{...selected,now,limit:Infinity}).filter(r=>r.bettable===false&&!priced.has(r.game_id));
  if(mode==='best'){
   state.displayRows=state.failed?[]:C.perGame(state.system,state.evidence,{...selected,now},board);
   const displayed=new Set(state.displayRows.map(r=>r.game_id));
   if(!state.failed&&selected.sport!=='all'){
    for(const g of games)if(!displayed.has(g.id)){
     const lean=window.BetValue.fresh(g.publication_at,now,4)&&g.context?.watch_lean;
     state.displayRows.push({game_id:g.id,watch:true,lean});
    }
   }
  }
  else if(mode==='edges')state.displayRows=board.ideas;
  else if(mode==='qualified')state.displayRows=qualified;
  else if(mode==='forecast')state.displayRows=forecastRows;
  else state.displayRows=marketRows.filter(r=>mode==='quoted'||mode===r.market||
   mode==='all'&&r.ev>0||mode==='research'&&!r.qualified||
   mode==='next'&&Date.parse(r.start)<=now+7200000||
   mode==='changed'&&signature(r)!==priorVisit[ident(r)]?.value);
  if(!state.failed){for(const r of marketRows)seenVisit[ident(r)]={value:signature(r),start:r.start};for(const k in seenVisit)if(Date.parse(seenVisit[k].start)<=now)delete seenVisit[k];try{localStorage.setItem(visitKey,JSON.stringify(seenVisit))}catch{}}
  const pin=$('#qualified-preview');if(pin)pin.textContent=qualified.length?'Qualified shortlist: '+[...new Map(qualified.slice().reverse().map(r=>[r.game_id,r])).values()].sort((a,b)=>qualified.indexOf(a)-qualified.indexOf(b)).slice(0,3).map(r=>r.pick+' '+odd(r.price)+' at '+r.book).join(' / '):'No qualified singles. Research previews use simulated stakes only.';
  if(pin && selected.sport==='ncaab'&&qualified.length){
   const used=new Set(),top=qualified.filter(r=>!used.has(r.game_id)&&used.add(r.game_id)).slice(0,10);
   pin.replaceChildren();
   const heading=document.createElement('strong');heading.textContent='Top 10 NCAAB picks · '+top.length+' qualified';pin.append(heading);
   if(top.length){const list=document.createElement('ol');for(const r of top){const item=document.createElement('li');item.textContent=r.matchup+' · '+r.pick+' · '+odd(r.price)+' at '+r.book;list.append(item);}pin.append(list);}
   else pin.append(document.createTextNode(' — No qualified singles at current verified prices.'));
  }
  if(pin&&board.ideas.length){
   const edgeButton=document.createElement('button');
   edgeButton.type='button';
   edgeButton.textContent='View '+board.ideas.length+' model edges (5+ pp)';
   edgeButton.onclick=()=>{$('#daily-view').value='edges';render()};
   pin.append(' ',edgeButton);
  }
  const byGame=new Map(games.map(g=>[g.id,g]));
  const term=$('#daily-search').value.trim().toLowerCase();
  if(term)state.displayRows=state.displayRows.filter(r=>{
   const g=byGame.get(r.game_id);
   return [g?.matchup,g?.home_name,g?.away_name,r.pick,r.sport].join(' ').toLowerCase().includes(term);
  });
  const shortcuts=[['best','Best per game'],['quoted','All prices',marketRows.length],['edges','5+ pts',board.ideas.length],['qualified','Qualified',qualified.length]];
  $('#daily-shortcuts').innerHTML=shortcuts.map(([k,t,n])=>'<button type="button" data-mode="'+k+'" aria-pressed="'+(mode===k)+'">'+t+(n==null?'':' · '+n)+'</button>').join('');
  const references=state.failed?[]:games.filter(g=>!term||[g.matchup,g.home_name,g.away_name].join(' ').toLowerCase().includes(term)).flatMap(g=>
    (g.selections||[]).filter(q=>q.refresh_only&&q.reference_only&&window.BetValue.fresh(q.observed_at,now,.25))
     .map(q=>'<p><b>'+e(g.matchup)+'</b> · '+e(q.pick)+' '+odd(q.price)+' · '+e(q.book)+'</p>'));
  $('#reference-panel').hidden=!references.length;
  $('#reference-label').textContent=references.length+' reference prices · no matching forecast or stake';
  $('#reference-lines').innerHTML=references.join('');
  const supported=g=>g.forecast_available&&Number.isFinite(g.p_home)&&g.p_home>0&&g.p_home<1&&window.BetValue.fresh(g.publication_at,now,['ncaab','ncaaf'].includes(g.sport)?4:6);
  const gaps=games.filter(g=>!supported(g));
  $('#daily-gaps').innerHTML=state.failed?'Coverage unavailable.':forecastRows.map(r=>'<p>'+e(r.pick)+' · watch for '+e(odd(r.target))+' or better. No current eligible price; $0 recommended.</p>').concat(gaps.map(g=>'<p>'+e(g.matchup)+' · '+e(g.forecast_available?'Published forecast expired or invalid.':g.decision?.why||'No supported probability published.')+'</p>')).join('')||'No missing forecasts or price targets on this slate.';
  $('#daily-coverage').textContent=state.failed?'Coverage unavailable.':`${games.length} upcoming games · ${games.filter(supported).length} supported winner forecasts · ${offers.length} fresh model-positive quoted options · ${qualified.length} qualified bets · ${board.ideas.length} with a 5+ point edge · ${marketRows.length} priced choices. One single per game. Research options carry no recommended stake.`;
  const reading=new Map(Array.from(document.querySelectorAll(".match-analysis[open]"),el=>[el.dataset.key,el.querySelector("input")?.value||""]));
  function gameRead(g){
   if(!g)return '';
   const score=g.score_projection,c=g.context?.college;
   const stats=['away','home'].map(side=>{
    const t=c?.[side];if(!t?.games||!Number.isFinite(t.points_for)||!Number.isFinite(t.points_against))return '';
    const reports=(t.injuries||[]).map(x=>e(x.name+' '+x.status+' ('+x.reported_at+')')).join(', ');
    return '<p>'+e(g[side])+' · '+Number(t.points_for).toFixed(1)+' for / '+Number(t.points_against).toFixed(1)+' against · '+e(t.streak||'')+
     (t.record?' · '+e(t.record)+' '+side:'')+(t.back_to_back?' · back-to-back':'')+(reports?'<br>'+reports:'')+'</p>';
   }).join('');
   return (score?'<p>Projection: '+e(g.away)+' '+score.away.toFixed(1)+' · '+e(g.home)+' '+score.home.toFixed(1)+' · Total '+score.total.toFixed(1)+'</p>':'')+
     (stats?'<details><summary>Form &amp; lineup notes</summary>'+stats+'<small>Missing reports do not confirm availability.</small></details>':'');
  }
  function comparison(r){
   const c=r.comparison;if(!c?.list?.length)return '';
   const shops=c.list.map(q=>'<span>'+e(q.book)+' <b>'+odd(q.price)+'</b></span>').join('');
   const skill=r.history?.confidence;
   const record=skill?'<p>Later '+skill.test+' games: predicted winners averaged '+pct(skill.expected)+' and won '+pct(skill.hit_rate)+'.</p>':'';
   return '<details class="daily-shops"><summary>Compare '+c.list.length+' book'+(c.list.length===1?'':'s')+'</summary><div>'+shops+'</div>'+
    (c.paired?'<p>Market chance after removing the book margin: '+pct(c.median)+' · '+c.paired+' paired books.</p>':'')+record+'</details>';
  }
  function review(g){
   return '<a class="daily-review" href="bet-review.html?sport='+encodeURIComponent(g.sport)+'&amp;game='+encodeURIComponent(g.id)+'" target="_top">Review my line →</a>';
  }
  $('#daily-options').innerHTML=state.displayRows.map((r,i)=>{
   if(r.watch){
    const g=byGame.get(r.game_id),lean=r.lean;
    return `<article class="daily-option"><header><span>${e(g.sport.toUpperCase())} · ${e(g.matchup)}</span><span class="daily-badge">${lean?'Comparison only':'Awaiting data'}</span></header><h3>${lean?'Lean: '+e(g[lean.side+'_name']||g[lean.side]):'No supported pick yet'}</h3><p>${e(lean?.basis||'Waiting for current matchup data.')}</p><p>No model stake · $0</p>${lean?gameRead(g):''}</article>`;
   }
   const h=r.history,all=h?.all,preferred=h?.preferred,s=C.stake(r,{bankroll:bank(),budget:Number($('#daily-budget').value)}),amount=s.amount||unit,g=byGame.get(r.game_id),winner=g?.forecast_available&&Number.isFinite(g.p_home)&&g.p_home!==.5?(g.p_home>.5?g.home:g.away):null;if(!r.bettable)return `<article class="daily-option"><header><span>${r.sport.toUpperCase()} · Winner forecast</span><span class="daily-badge">Forecast only</span></header><h3><button type="button" class="pick-to-ledger" data-record="${i}" title="Add to ledger" aria-label="Add ${e(r.pick)} to ledger">#${i+1} · ${e(r.pick)}</button></h3><p>${e(r.matchup)}</p><p><b>${pct(r.probability)}</b> model estimate · unvalidated</p>${gameRead(g)}<p>${e(r.reason)}</p><p>Model price target ${odd(r.target)} or better · recommended stake $0.</p>${review(g)}</article>`;return `<article class="daily-option"><header><span>${r.sport.toUpperCase()} · ${e(markets[r.market])}</span><span class="daily-badge ${r.qualified?'good':''}">${r.tracked?'Qualified · tracked college winners':r.qualified?'Source + history supported':r.meets?'5+ point edge · Research preview':r.ev<=0?'Book price only · no edge':r.probability<=.5?'Underdog · research only':'Research preview'}</span></header><h3><button type="button" class="pick-to-ledger" data-record="${i}" title="Add to ledger" aria-label="Add ${e(r.pick)} to ledger">#${i+1} · ${e(r.pick)}</button></h3><p>${e(r.matchup)} · ${new Date(r.start).toLocaleTimeString('en-CA',{timeZone:'America/Toronto',hour:'numeric',minute:'2-digit'})} ET</p><p class="daily-margin"><b>${r.gap>=0?'+':''}${(100*r.gap).toFixed(2)} pp</b> vs break-even · ${Math.floor(r.minutes)} min ago</p><dl><div><dt>Observed price · ${e(r.book)}</dt><dd class="daily-price">${odd(r.price)}</dd></div><div><dt>Profit if ${money(amount)} wins</dt><dd>${money(amount*(r.decimal-1))}</dd></div><div><dt>Break-even hit rate</dt><dd>${pct(1/r.decimal)}</dd></div><div><dt>Model estimate · unvalidated</dt><dd>${pct(r.probability)}</dd></div></dl><p><b>${r.qualified?"Suggested single":"Simulation only"}: ${s.amount?money(s.amount):'$0 · research only'}</b> · model price target ${odd(r.target)} or better.</p>${review(g)}${comparison(r)}${analysisCard(r,g)}<details class="daily-price-details"><summary>Projection &amp; stake evidence</summary><p><b>${r.gap>=0?'+':''}${(100*r.gap).toFixed(2)} pp</b> vs break-even${r.target5?' · 5-point target '+odd(r.target5):''}</p>${r.held?'<p class="daily-muted">Source hold: '+e(r.reasons?.[0]||'Research only')+'</p>':''}<p>Model winner: <b>${e(winner||"No call")}</b>${g?.context?.comparison?.fair_home!=null?" · Market home chance (vig removed): "+pct(g.context.comparison.fair_home):""}</p>${gameRead(g)}<p class="daily-muted">Model price target: ${odd(r.target)} or better, assuming at least a 3-point probability reserve and 2% return buffer. This is a sensitivity test, not a profit guarantee.</p><div class="daily-evidence">${all?`${all.wins}–${all.losses}–${all.pushes} · ${pct(all.accuracy)} historical hit rate (${all.n} decisions).`:'No matching-version performance record.'}<br>${preferred?.priced?`Preferred-price sample: ${preferred.priced} priced outcomes · ${pct(preferred.roi)} simulated ROI.`:'No original preferred-price record to establish ROI.'}<br>${e(s.reason)}<small>Quote age: ${Math.floor(r.minutes)} min · Observed ${new Date(r.observed_at).toLocaleTimeString('en-CA',{timeZone:'America/Toronto',hour:'numeric',minute:'2-digit'})} ET</small></div></details><button data-daily-add="${i}" ${!s.amount||state.draft.has(r.id)?'disabled':''}>${state.draft.has(r.id)?'Added':!s.amount?'Below $15 limit':r.qualified?'Add '+money(s.amount)+' plan':'Add '+money(unit)+' research preview'}</button></article>`;}).join('')||`<p class="daily-note">${state.failed?'Published data unavailable. Refresh to recover.':!games.length?'No upcoming games for this sport on this date. Choose another sport or date.':'No matches. Clear your search or choose All prices.'}</p>`;
  document.querySelectorAll('.match-analysis').forEach(el=>{if(reading.has(el.dataset.key)){el.open=true;const input=el.querySelector('input');input.value=reading.get(el.dataset.key);if(input.value)input.dispatchEvent(new Event('input',{bubbles:true}));}});
  const versions=new Set(state.rows.map(r=>r.sport+'|'+r.model_version));const cohorts=(state.evidence?.cohorts||[]).filter(h=>(selected.sport==='all'||h.sport===selected.sport)&&(versions.size===0||versions.has(h.sport+'|'+h.version)));
  $('#daily-history').innerHTML=cohorts.map(h=>`<tr><td>${h.sport.toUpperCase()} · ${e(markets[h.market])}<small>${e(h.version)} · season ${h.season}</small></td><td>${h.all.wins}–${h.all.losses}–${h.all.pushes}</td><td>${pct(h.all.accuracy)}<small>${h.all.n} graded decisions</small></td><td>${h.preferred.priced}<small>at −150 to +200</small></td><td>${pct(h.preferred.roi)}</td></tr>`).join('')||'<tr><td colspan="5">No matching season/version history is available. More data is needed before ranking profitability.</td></tr>';
  $('#daily-more').innerHTML=selected.sport==='nba'||selected.sport==='ncaab'?`<a href="./#${selected.sport}-bands" target="_top">${selected.sport.toUpperCase()} Winning Bands ↗</a><a href="./#${selected.sport}" target="_top">All league games ↗</a>`:selected.sport==='all'?'':`<a href="./#${selected.sport}" target="_top">All ${selected.sport.toUpperCase()} games ↗</a>`;
  renderSlip();
 }
 function renderSlip(){const rows=[...state.draft.values()],audit=validDraft();$('#daily-slip-rows').innerHTML=rows.map((r,i)=>`<div class="daily-slip-row"><strong>${e(r.pick)} · ${odd(r.price)}</strong><small>${e(r.matchup+' · '+r.book)} · ${r.qualified?'Evidence-supported plan':'Research amount, not a recommendation'}</small><div class="daily-row-actions"><label>Stake<select aria-label="Stake for ${e(r.pick)}" data-daily-amount="${i}">${[C.minimum].map(a=>`<option value="${a}" ${state.amounts[r.id]===a?'selected':''}>$${a}</option>`).join('')}</select></label><button data-daily-remove="${i}" aria-label="Remove ${e(r.pick)}">Remove</button></div><small>Win profit ${money(state.amounts[r.id]*(r.decimal-1))}</small></div>`).join('')||'<p class="daily-muted">Choose an option or preview the top three. Each selection is a separate single.</p>';
  $('#daily-totals').innerHTML=`<p>Total at risk <b>${money(audit.risk)}</b> / ${money(Number($('#daily-budget').value))} budget</p><p>If every single wins: ${money(audit.profit)} net profit; ${money(audit.returnIfAllWin)} total return.</p><p class="daily-muted">Maximum loss is the total at risk. Mixed results produce a different return.</p>`+(audit.errors.length?'<p class="daily-error">'+audit.errors.map(e).join(' ')+'</p>':'');
  const bar=$('#mobile-slip');if(bar){bar.hidden=!rows.length;bar.textContent=rows.length+' singles · '+money(audit.risk)+' planned · Review ticket';}
  for(const id of ['daily-image','daily-copy','daily-save'])$('#'+id).disabled=!!audit.errors.length;
 }
 function add(r){if(!r||r.bettable===false||!state.rows.some(q=>q.id===r.id)||state.draft.has(r.id))return;const risk=Object.values(state.amounts).reduce((s,x)=>s+x,0),bankroll=bank(),budget=Number($('#daily-budget').value),suggestion=C.stake(r,{bankroll,budget,remaining:budget-risk}),amount=suggestion.amount;if(!amount||risk+amount>budget){$('#daily-message').textContent='Stopped at the bankroll or daily budget limit. Each preview needs $15 of room.';return;}if([...state.draft.values()].some(q=>q.game_id===r.game_id))return;state.draft.set(r.id,r);state.amounts[r.id]=amount;$('#daily-message').textContent='Research plan updated. No wager placed.';}
 $('#daily-options').addEventListener('click',ev=>{const b=ev.target.closest('[data-daily-add]');if(b){add(state.displayRows[Number(b.dataset.dailyAdd)]);render();}});
 const dialog=$('#record-pick'),form=$('#record-form');let receipt=null,saving=false;
 $('#daily-options').addEventListener('click',ev=>{
  const b=ev.target.closest('[data-record]');if(!b||saving)return;
  const pick=state.displayRows[Number(b.dataset.record)];if(!pick)return;
  receipt={pick,id:'manual:'+crypto.randomUUID(),at:new Date().toISOString()};form.reset();
  form.elements.book.value=pick.book||'';form.elements.odds.value=pick.price??'';form.elements.stake.value=C.minimum;
  $('#record-label').textContent=pick.matchup+' · '+pick.pick+' · '+(pick.bettable===false?'Forecast only · supply your own accepted price':pick.qualified?'Qualified at original quote':'Research pick');
  $('#record-status').textContent='';form.querySelector('[type=submit]').disabled=false;dialog.showModal();
 });
 $('#record-close').onclick=()=>{if(!saving)dialog.close();};
 dialog.addEventListener('cancel',ev=>{if(saving)ev.preventDefault();});
 form.onsubmit=async ev=>{
  ev.preventDefault();if(!receipt||saving)return;const {pick:r,id,at}=receipt,bs=window.BetSync,price=Number(form.elements.odds.value),stake=Number(form.elements.stake.value),book=form.elements.book.value.trim(),status=$('#record-status'),submit=form.querySelector('[type=submit]');
  if(!book||!Number.isSafeInteger(price)||Math.abs(price)<100||!Number.isFinite(stake)||stake<=0||Math.abs(stake*100-Math.round(stake*100))>1e-7){status.textContent='Enter a book, valid American odds and a positive stake in dollars and cents.';return;}
  saving=true;submit.disabled=true;
  try{
   const row=bs.canonical({id,app:'manual',sport:r.sport.toUpperCase(),event:r.matchup,event_date:C.day(r.start),market:r.market,selection:r.pick,side:r.side,line:r.line,price,stake,book,placed_at:at,status:'Pending',tier:'Manual',model_prob:r.probability,notes:r.bettable===false?'Daily Tickets · forecast only; user supplied the accepted price.':'Daily Tickets · '+(r.qualified?'qualified':'research')+' at original quote '+r.price+' ('+r.book+').'});
   const cfg=bs.loadConfig();
   if(cfg){const res=await bs.pushRows(cfg,[row]);if(res.conflicts?.length||!res.rows?.some(x=>x.id===id&&Number(x.price)===price&&Number(x.stake)===stake))throw Error('Ledger did not confirm the entry. Check your ledger before retrying.');}
   else{const key='bhq-manual-wagers-v1',log=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(log))throw Error('Cannot read local ledger.');if(!log.some(x=>x.id===id)){log.push(row);localStorage.setItem(key,JSON.stringify(log));}}
   receipt=null;status.textContent=cfg?'Saved to your connected ledger.':'Saved in this browser’s local ledger.';
  }catch(err){status.textContent='Save not confirmed. '+(err.message||'Check your connection and retry.');submit.disabled=false;}finally{saving=false;}
 };
 $('#daily-top').addEventListener('click',()=>{render();const seen=new Set([...state.draft.values()].map(r=>r.game_id));
  for(const r of state.displayRows){
   if(seen.size>=3)break;
   if(!r.bettable||seen.has(r.game_id)||!(r.ev>0)||!(r.meets||r.probability>.5||r.qualified))continue;
   add(r);if(state.draft.has(r.id))seen.add(r.game_id);
  }
  if(!seen.size)$('#daily-message').textContent='No eligible priced single within the current limits and filters.';
  render();});
 $('#daily-slip-rows').addEventListener('click',ev=>{const b=ev.target.closest('[data-daily-remove]');if(!b)return;const r=[...state.draft.values()][Number(b.dataset.dailyRemove)];state.draft.delete(r.id);delete state.amounts[r.id];render();});
 $('#daily-slip-rows').addEventListener('change',ev=>{if(!ev.target.matches('[data-daily-amount]'))return;const r=[...state.draft.values()][Number(ev.target.dataset.dailyAmount)];state.amounts[r.id]=Number(ev.target.value);renderSlip();});
 function text(){const audit=validDraft();if(audit.errors.length)throw Error(audit.errors.join(' '));return ['KEVBOTBETS DAILY SINGLES · '+$('#daily-date').value+' Toronto date','Research plan · not a placed bet',...[...state.draft.values()].map(r=>`${r.sport.toUpperCase()} · ${r.matchup}: ${r.pick} ${odd(r.price)} at ${r.book} · stake ${money(state.amounts[r.id])} · win profit ${money(state.amounts[r.id]*(r.decimal-1))} · observed ${r.observed_at} · ${r.qualified?'source/history supported':'research only'}`),`Total risk ${money(audit.risk)}. If all win: profit ${money(audit.profit)}, return ${money(audit.returnIfAllWin)}.`, 'Separate singles; confirm every exact line, price and sportsbook rule. No guaranteed profit.'].join('\n');}
 function download(blob,name){const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 $('#daily-copy').addEventListener('click',async()=>{try{const s=text();try{await navigator.clipboard.writeText(s);$('#daily-message').textContent='Ticket selections copied.';}catch{const f=$('#daily-copy-text');f.hidden=false;f.value=s;f.select();$('#daily-message').textContent='Copy the ticket text shown below.';}}catch(err){$('#daily-message').textContent=err.message;renderSlip();}});
 $('#daily-image').addEventListener('click',()=>{try{const content=text().split('\n'),lines=[],canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1;const ctx=canvas.getContext('2d');ctx.font='21px sans-serif';for(const line of content){let row='';for(const char of line){if(ctx.measureText(row+char).width>980){lines.push(row);row=char;}else row+=char;}lines.push(row,'');}canvas.height=220+lines.length*30;ctx.fillStyle='#0d1622';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#f0757c';ctx.fillRect(0,0,1080,10);ctx.font='bold 36px sans-serif';ctx.fillText('KEVBOTBETS / DAILY SINGLES',50,75);ctx.fillStyle='#e7edf5';ctx.font='21px sans-serif';lines.forEach((l,i)=>ctx.fillText(l,50,145+i*30));canvas.toBlob(blob=>{if(blob)download(blob,'KEVBOTBETS-daily-singles-'+$('#daily-date').value+'.png');},'image/png');$('#daily-message').textContent='Ticket image prepared. These are separate singles, not a combined parlay.';}catch(err){$('#daily-message').textContent=err.message;renderSlip();}});
 $('#daily-save').addEventListener('click',()=>{try{text();localStorage.setItem('kevbot-daily-ticket-draft-v1',JSON.stringify({sport:$('#daily-sport').value,date:$('#daily-date').value,rows:[...state.draft.values()],amounts:state.amounts,saved_at:new Date().toISOString()}));$('#daily-message').textContent='Draft saved privately in this browser. It is not a wager record.';}catch(err){$('#daily-message').textContent=err.message;}});
 $('#daily-restore').addEventListener('click',()=>{try{const saved=JSON.parse(localStorage.getItem('kevbot-daily-ticket-draft-v1')||'null');if(!saved||!Array.isArray(saved.rows)||!saved.amounts)throw Error('No saved daily draft in this browser.');if(saved.sport==='all'||C.sports.includes(saved.sport))$('#daily-sport').value=saved.sport;if(/^\d{4}-\d{2}-\d{2}$/.test(saved.date)){$('#daily-date').value=saved.date;state.followToday=saved.date===C.day(Date.now());}state.draft.clear();state.amounts={};render();let omitted=0;for(const old of saved.rows){const row=state.rows.find(r=>r.id===old.id),amount=Number(saved.amounts[old.id]);if(row&&amount===C.minimum){state.draft.set(row.id,row);state.amounts[row.id]=amount;}else omitted++;}$('#daily-message').textContent='Restored '+state.draft.size+' current selections. '+omitted+' expired or changed selections were not restored.';render();}catch(err){$('#daily-message').textContent=err.message;}});
 $('#daily-clear').addEventListener('click',()=>{state.draft.clear();state.amounts={};$('#daily-message').textContent='Ticket cleared.';render();});
 for(const id of ['daily-view','daily-sport','daily-date','daily-budget','daily-bank'])$('#'+id).addEventListener('change',()=>{if(id==='daily-date')state.followToday=$('#daily-date').value===C.day(Date.now());render();if(id==='daily-date'||id==='daily-sport')syncPrices();});
 async function syncPrices(){
  const source=state.system;
  if(!source||state.failed||!window.PublicLines)return;
  const sport=params().sport,date=params().date;
  const stats=await window.PublicLines.refresh(source,sport,date);
  // A slow price check must not replace a newer loading or failure message.
  if(!state.busy&&!state.failed&&source===state.system&&sport===params().sport&&date===params().date){
   $('#daily-status').textContent='Game publication '+new Date(source.generated_at).toLocaleString('en-CA',{timeZone:'America/Toronto'})+' ET'+
    (stats.updated?' · '+stats.updated+' exact prices refreshed':'')+(stats.unavailable?' · Live check incomplete. Original timestamps retained.':'');
   render();
  }
 }
 async function load(){if(state.busy)return;state.busy=true;state.lastLoad=Date.now();$('#daily-refresh').disabled=true;$('#daily-status').textContent='Reading published games and frozen performance…';try{const data=await Promise.all(['system','daily-performance'].map(async n=>{const r=await fetch('data/'+n+'.json',{cache:'no-store',signal:AbortSignal.timeout(20000)});if(!r.ok)throw Error('Publication unavailable');return r.json();}));if(data[0].schema!==1||!Array.isArray(data[0].games)||data[1].schema!==1||!Array.isArray(data[1].cohorts))throw Error('Invalid publication');state.system=data[0];state.evidence=data[1];state.failed=false;$('#daily-status').textContent='Game publication '+new Date(data[0].generated_at).toLocaleString('en-CA',{timeZone:'America/Toronto'})+' ET';syncPrices().catch(()=>{});}catch{state.failed=true;$('#daily-status').textContent='The latest publication is unavailable. Existing draft amounts are retained; new recommendations and exports are paused.';}finally{state.busy=false;$('#daily-refresh').disabled=false;render();}}
 $('#daily-refresh').addEventListener('click',load);setInterval(()=>{if(!document.hidden)load();},300000);setInterval(()=>{if(!document.hidden)render();},30000);const wake=()=>{if(!document.hidden&&Date.now()-state.lastLoad>30000)load();};window.addEventListener('online',wake);document.addEventListener('visibilitychange',wake);window.addEventListener('message',ev=>{if(ev.origin===location.origin&&ev.data?.type==='kevbotbets:activate')wake();});load();
})();
