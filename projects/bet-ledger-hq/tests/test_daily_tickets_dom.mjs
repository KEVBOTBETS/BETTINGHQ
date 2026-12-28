import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {JSDOM} from 'jsdom';
const at='2026-11-17T18:00:00Z',now=Date.parse(at),start='2026-11-17T23:00:00Z',sports=['nfl','ncaaf','nba','ncaab','nhl','mlb','wnba'];
const system={schema:1,generated_at:at,games:sports.flatMap(s=>Array.from({length:4},(_,i)=>({id:s+'|'+i,event_id:String(i),sport:s,season:2027,start,matchup:'Away '+i+' @ Home '+i,publication_at:at,selections:[{market:'ML',side:'home',line:null,pick:'Home '+i+' ML',price:-110,book:'Fixture Book',probability:.64,push_prob:0,qualified:false,fresh:true,model_version:'v1',observed_at:at}]})))};
const evidence={schema:1,cohorts:sports.map(s=>({sport:s,season:2027,version:'v1',market:'ML',all:{n:60,wins:40,losses:20,pushes:0,accuracy:2/3,lower:.54},preferred:{n:0,priced:0,roi:null,dates:0}}))};
const html=(await readFile('daily-tickets.html','utf8')).replace(/<script\b[^>]*><\/script>/g,'');const dom=new JSDOM(html,{url:'https://test.invalid/daily-tickets.html?sport=nba',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window;let fail=false,download=null;
const NativeDate=w.Date;w.Date=class extends NativeDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};w.AbortSignal=globalThis.AbortSignal;w.fetch=async url=>({ok:!fail,json:async()=>String(url).includes('daily-performance')?evidence:system});w.URL.createObjectURL=()=> 'blob:fixture';w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){download=this.download;};w.HTMLCanvasElement.prototype.getContext=()=>({fillRect(){},fillText(){},measureText(s){return {width:s.length*11};},font:'',fillStyle:''});w.HTMLCanvasElement.prototype.toBlob=function(cb){cb(new w.Blob(['fixture'],{type:'image/png'}));};
try{for(const file of ['value-core.js','daily-tickets-core.js','betsync.js','daily-tickets.js'])w.eval(await readFile(file,'utf8'));await new Promise(r=>setTimeout(r,20));const $=s=>w.document.querySelector(s),change=(s,value)=>{$(s).value=value;$(s).dispatchEvent(new w.Event('change',{bubbles:true}));};
 assert.equal(w.document.querySelectorAll('.daily-option').length,4);assert.match($('#daily-options').textContent,/Research preview/);assert.match($('#daily-options').textContent,/No original preferred-price record/);
 const dialog=$('#record-pick'),form=$('#record-form');dialog.showModal=()=>dialog.setAttribute('open','');dialog.close=()=>dialog.removeAttribute('open');
 $('[data-record]').click();form.elements.odds.value=120;form.elements.stake.value='7.25';const submit=()=>form.dispatchEvent(new w.Event('submit',{cancelable:true}));submit();submit();
 const log=JSON.parse(w.localStorage.getItem('bhq-manual-wagers-v1'));assert.equal(log.length,1);assert.equal(log[0].price,120);assert.equal(log[0].stake,7.25);assert.equal(log[0].status,'Pending');assert.equal(log[0].sport,'NBA');$('#record-close').click();
 const original=w.BetSync,ids=[];w.BetSync={...original,loadConfig:()=>({}),pushRows:async(_,rows)=>{ids.push(rows[0].id);if(ids.length===1)throw Error('Offline');return {rows};}};
 $('[data-record]').click();submit();await new Promise(r=>setTimeout(r,0));assert.match($('#record-status').textContent,/not confirmed/);submit();await new Promise(r=>setTimeout(r,0));assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);assert.match($('#record-status').textContent,/connected ledger/);w.BetSync=original;$('#record-close').click();
 change('#daily-budget','45');$('#daily-top').click();assert.equal(w.document.querySelectorAll('.daily-slip-row').length,3);assert.match($('#daily-totals').textContent,/\$45.00/);assert.equal($('#daily-image').disabled,false);
 change('[data-daily-amount="0"]','20');assert.equal($('#daily-image').disabled,true);change('[data-daily-amount="0"]','15');$('#daily-save').click();$('#daily-clear').click();assert.equal(w.document.querySelectorAll('.daily-slip-row').length,0);$('#daily-restore').click();assert.equal(w.document.querySelectorAll('.daily-slip-row').length,3);$('#daily-image').click();assert.match(download,/daily-singles.*png/);
 for(const sport of sports){$('#daily-clear').click();change('#daily-sport',sport);assert.equal(w.document.querySelectorAll('.daily-option').length,4);assert.match($('#daily-history').textContent,/40–20–0/);}
 // A price request for the old publication can complete after a failed reload.
 let finishPrices;
 w.PublicLines={refresh:()=>new Promise(resolve=>{finishPrices=resolve})};
 change('#daily-sport','nba');
 fail=true;$('#daily-refresh').click();await new Promise(r=>setTimeout(r,0));
 const failedStatus=$('#daily-status').textContent;
 assert.match(failedStatus,/publication is unavailable/);
 finishPrices({unavailable:1,updated:0});
 await new Promise(r=>setTimeout(r,0));
 assert.equal($('#daily-status').textContent,failedStatus);
 assert.equal(w.document.querySelectorAll('.daily-option').length,0);
 delete w.PublicLines;
 fail=false;$('#daily-refresh').click();await new Promise(r=>setTimeout(r,20));assert.equal(w.document.querySelectorAll('.daily-option').length,4);
 $('#daily-clear').click();for(const g of system.games){g.forecast_available=true;g.p_home=.64;g.home='Home';g.away='Away';for(const q of g.selections)q.fresh=false;}
 $('#daily-refresh').click();await new Promise(r=>setTimeout(r,20));assert.equal(w.document.querySelectorAll('.daily-option').length,4);assert.match($('#daily-options').textContent,/Forecast only/);assert.match($('#daily-options').textContent,/stake \$0/);$('#daily-top').click();assert.equal(w.document.querySelectorAll('.daily-slip-row').length,0);
 console.log('Daily ticket DOM: seven leagues, populated choices, research/ROI labels, capped budget, private save/restore, PNG export and unavailable-feed recovery passed');
}finally{w.close();}
