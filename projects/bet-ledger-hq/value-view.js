/* Compact details inside existing cards/tables; no new navigation or desk. */
(() => {
  const V=window.BetValue;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const odds=v=>v===null?'unavailable':(v>0?'+':'')+v;
  window.betValueDetails=(row,sport)=>{
    const v=V.evaluate(row,{sport}),line=V.selectionLine(row,sport);
    const price=V.decimal(row.price_american??row.price);
    const gap=price&&v.conditional!=null?v.conditional-1/price:null;
    const fresh=V.fresh(row.odds_observed_at||row.odds_fetched_at||row.updated_at,Date.now(),['nhl','nba','ncaab'].includes(sport)?1.5:sport==='ncaaf'?3:4);
    const show=gap!=null&&fresh&&Date.parse(row.game_date||row.start_time||row.tipoff||row.start)>Date.now()&&row.book&&row.price_source!=='model'&&row.odds_verified!==false&&!row.reference_only&&(!row.quote_status||row.quote_status==='observed');
    const edge=show?(gap>=.05-1e-12?'5+ point model edge':'Model vs break-even')+': '+(gap>=0?'+':'')+(gap*100).toFixed(2)+' pp. ':'';
    return `<small class="bet-value-details">${edge}Minimum acceptable odds: <b>${esc(odds(v.worst))}</b> at this exact line${line==null?'':' '+esc(line)}. Stress return: ${v.stressEV===null?'unavailable':(100*v.stressEV).toFixed(1)+'%'}. ${v.passes?'Price stress test passed; source qualification still applies.':'Not qualified · '+esc(v.reasons.join('; '))}<br>3 percentage-point probability stress test + 2% return buffer; policy settings, not a confidence interval.</small>`;
  };
})();
