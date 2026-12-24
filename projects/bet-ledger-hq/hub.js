/* Each board keeps its URL, relative data paths and storage. Frames are created
   on first use, then retained so switching never discards form state or scroll. */
(() => {
  "use strict";
  const configs = {
    "bet-review":{title:"Bet Review",description:"Compare your line, projected score and risk limit. Browse same-game drafts.",url:"bet-review.html"},
    "daily-tickets":{title:"Daily ticket builder",description:"Performance-led singles, $5–$20 planning stakes, clear prices and a daily risk budget.",url:"daily-tickets.html"},
    "nba-stats":{title:"NBA player stats",description:"Daily starter and rotation stat outlooks, team and position filters, sortable predictions.",url:"nba-stats.html"},
    "nhl-stats":{title:"NHL player stats",description:"Daily skater and starting-goalie stat outlooks, with availability and saved pregame history.",url:"nhl-stats.html"},
    "nfl-stats":{title:"NFL weekly player stats",description:"Weekly passing, rushing, receiving, defensive and specialist projections. All positions, team filters and sortable statistics.",url:"nfl-stats.html"},
    "moneyline-records":{title:"Moneyline results",description:"Every frozen winner prediction, including games with no recommended bet.",url:"moneyline-records.html"},
    "ncaaf-parlays":{title:"NCAAF Game Parlays",description:"Spread, total and moneyline targets: +500, +1000, +2000 and +10000.",url:"game-parlays.html"},
    opportunities:{title:"Opportunity Finder",description:"Every upcoming game, public source health, your watchlist and accepted-receipt exposure.",url:"opportunity-finder.html"},
    "thursday-night":{title:"Thursday Night Football",description:"This night’s NFL matchups, news, lines, bets, props and parlays.",url:"night-football.html?night=thursday"},
    "sunday-night":{title:"Sunday Night Football",description:"This night’s NFL matchups, news, lines, bets, props and parlays.",url:"night-football.html?night=sunday"},
    "monday-night":{title:"Monday Night Football",description:"This night’s NFL matchups, news, lines, bets, props and parlays.",url:"night-football.html?night=monday"},

    "all-spreads":{title:"All football spreads",description:"Every NFL and college game, model spread and your manual bet selections.",url:"all-spreads.html"},
    "model-lab":{title:"Model Lab",description:"Compare forecasts, inspect availability and explore shared-game prop simulations.",url:"model-lab.html"},
    "ncaaf-newsletter":{title:"NCAAF newsletter",description:"Weekly college football stories, matchups and playoff context.",url:"newsletter.html?sport=ncaaf"},
    "nfl-newsletter":{title:"NFL newsletter",description:"Weekly NFL stories, matchups and playoff context.",url:"newsletter.html?sport=nfl"},
    desk:{title:"Sports Desk",description:"Seven leagues. Scores, standings, headlines and matchup research.",url:"sports-desk.html"},
    nba:{title:"NBA Courtside",description:"NBA schedules, standings, statistics and observed odds. Research forecasts.",url:"../nba-edge-lab/"},
    ncaab:{title:"NCAAB Courtside",description:"College hoops schedules, standings, model winners, spread and total research.",url:"../ncaab-edge-lab/"},
    "spread-accuracy":{title:"Spread accuracy",description:"Whole-sheet spread forecasts, cover records and quoted-price returns.",url:"spread-accuracy.html"},
    "nhl-props":{title:"NHL Props & Parlay Lab",description:"Hockey player research, goal scorers, payout targets and your parlay ledger.",url:"../props-edge/league-parlays.html?sport=NHL"},
    "ncaab-bands":{title:"NCAAB Winning Bands",description:"College basketball winners, estimated margins and ranked nightly band parlays. No minimum win-percentage cutoff.",url:"../ncaab-edge-lab/bands.html"},
    "nba-bands":{title:"NBA Bands Parlay Lab",description:"Predicted winners, winning-margin bands and ranked nightly research tickets without a minimum win-percentage cutoff.",url:"../nba-edge-lab/bands.html"},
    "nba-props":{title:"NBA Props & Parlay Lab",description:"Basketball player history, observed lines, payout targets and your parlay ledger.",url:"../props-edge/league-parlays.html?sport=NBA"},
    "ncaaf-props":{title:"NCAAF Props",description:"College football player statistics and observed prop prices.",url:"../props-edge/multisport.html?sport=NCAAF"},
    accuracy:{title:"Performance Center",description:"Frozen forecasts, calibration and like-for-like market benchmarks.",url:"accuracy.html"},
    nhl:{title:"NHL Ice Lab",description:"Hockey matchups, goalie watch, team stats and qualified picks.",url:"../nhl-edge-lab/"},
    wnba:{title:"WNBA Edge Lab",description:"WNBA matchups, best bets and forecast accuracy.",url:"../wnba-edge-lab/"},
    ladder:{title:"Ladder",description:"Ladder options, simulation and your shared ledger.",url:"../ladderbet/"},
    today:{title:"Today",description:"Your daily board, data health and shared exposure.",url:"today.html"},
    football:{title:"Weekly football",description:"NFL and college football forecasts, qualified plays and research leans.",url:"football.html"},
    moneyline:{title:"Moneyline",description:"NHL, NFL, college football and MLB. Pick the winners, then make your ticket.",url:"moneyline.html"},
    archive:{title:"Ticket archive",description:"Published picks, original prices and verified results.",url:"archive.html"},
    ledger:{title:"Shared ledger",description:"Your bets, bankroll and results across every board.",url:"ledger.html"},
    mlb:{title:"MLB Edge",description:"Baseball matchups, best bets and your game simulator.",url:"../mlb-edge/"},
    nfl:{title:"NFL Edge Lab",description:"NFL matchups, predictions and your season record.",url:"../nfl-edge-lab/"},
    ncaaf:{title:"NCAAF Edge Lab",description:"College football schedules, edges and simulations.",url:"../ncaaf-edge-lab/"},
    props:{title:"NFL Props",description:"NFL player props, the parlay lab and your props ledger.",url:"../props-edge/"},
  };
  for(const sport of ["nfl","ncaaf","nba","ncaab","nhl","mlb","wnba"])configs["daily-"+sport]={title:sport.toUpperCase()+" daily tickets",description:"Compare performance and prices, then plan separate singles within your $5–$20 limit.",url:"daily-tickets.html?sport="+sport};
  const links=[...document.querySelectorAll(".board-link")];
  const navGroups=[...document.querySelectorAll('.nav-group')],navEntries=navGroups.map(group=>({group,links:[...group.querySelectorAll('.board-link')]})),narrowNav=matchMedia('(max-width:760px)');function arrangeNav(){for(const entry of navEntries){const {group,links}=entry;if(narrowNav.matches){for(const link of links)group.before(link);group.open=false;}else{for(const link of links)group.append(link);group.hidden=false;group.open=!!group.querySelector('[aria-current=page]');}}}arrangeNav();narrowNav.addEventListener('change',arrangeNav);for(const group of navGroups)group.addEventListener('toggle',()=>{if(!narrowNav.matches&&group.open&&!document.querySelector('#kb-nav-search')?.value)for(const other of navGroups)if(other!==group)other.open=false;});
  const workspace=document.querySelector("#workspace"), frames=new Map();
  let active="";
  function activate(key){
    const record=frames.get(key);
    if(!record)return;
    const target=new URL(configs[key].url,location.href);
    record.frame.contentWindow.postMessage({type:"kevbotbets:activate"},target.origin);
    // The boards already expose this operation. Reuse it on tab selection,
    // just as their normal focus/online handlers do; never copy credentials.
    if(key!=="ledger"&&key!=="today")try{
      const sync=record.frame.contentWindow.BetSync;
      if(sync?.loadConfig())sync.sync().catch(()=>{});
    }catch(_){/* Normal board timers remain available on a different origin. */}

  }
  function requested(){let key=location.hash.slice(1).toLowerCase();if(!key)try{key=JSON.parse(localStorage.getItem('kevbot-last-page-v1')||'""').replace(/^#/,'');}catch(_){}if(key==="moneyling")key="moneyline";return Object.prototype.hasOwnProperty.call(configs,key)?key:"today";}
  function create(key){
    const config=configs[key], panel=document.createElement("section"), frame=document.createElement("iframe");
    panel.className="board-panel";panel.setAttribute("aria-label",config.title);panel.hidden=true;
    frame.className="board-frame";frame.title=config.title;frame.id="frame-"+key;
    const loading=document.createElement("div");loading.className="load-state";loading.setAttribute("role","status");
    const spinner=document.createElement("span");spinner.className="spinner";spinner.setAttribute("aria-hidden","true");
    const message=document.createElement("strong"), hint=document.createElement("p"), actions=document.createElement("div");
    actions.className="actions";actions.hidden=true;
    const retry=document.createElement("button");retry.className="tool";retry.textContent="Try again";
    const direct=document.createElement("a");direct.href=config.url;direct.target="_blank";direct.rel="noopener";direct.textContent="Open directly";
    actions.append(retry,direct);loading.append(spinner,message,hint,actions);panel.append(frame,loading);
    const record={panel,frame,loading,timer:null};
    function slow(){spinner.hidden=true;message.textContent="Taking longer than expected";hint.textContent="Check your connection, then try loading this board again.";actions.hidden=false;}
    record.reload=()=>{
      clearTimeout(record.timer);loading.hidden=false;spinner.hidden=false;actions.hidden=true;
      message.textContent="Opening "+config.title;hint.textContent="Getting your board ready…";
      record.timer=setTimeout(slow,20000);frame.src=config.url;
    };
    retry.addEventListener("click",record.reload);
    frame.addEventListener("load",()=>{
      try{
        if(frame.contentWindow.location.href==="about:blank")return;
        if(/site not found|page not found|404/i.test(frame.contentDocument?.title||"")){clearTimeout(record.timer);slow();return;}
      }catch(_){/* A board moved to a custom domain can still display normally. */}
      clearTimeout(record.timer);loading.hidden=true;
      if(active===key)activate(key);
    });
    frame.addEventListener("error",()=>{clearTimeout(record.timer);slow();});
    workspace.append(panel);record.reload();return record;
  }
  function select(){
    const key=requested(),changed=key!==active;
    if(changed&&active==="today")frames.get("today")?.frame.contentWindow.postMessage({type:"kevbotbets:deactivate"},location.origin);
    active=key;
    if(!frames.has(key))frames.set(key,create(key));
    frames.forEach((r,k)=>{r.panel.hidden=k!==key;});
    const navKey=key.startsWith("daily-")?"daily-tickets":key;
    links.find(link=>link.hash==='#'+navKey)?.closest('details.nav-group')?.setAttribute('open','');
    links.forEach(link=>{if(link.hash==="#"+navKey)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current");});
    if(matchMedia('(max-width:760px)').matches){
      const nav=document.querySelector('.boards'),selected=links.find(link=>link.hash==='#'+navKey);
      if(selected&&nav.contains(selected)){const a=selected.getBoundingClientRect(),b=nav.getBoundingClientRect();if(a.left<b.left)nav.scrollLeft-=b.left-a.left;else if(a.right>b.right)nav.scrollLeft+=a.right-b.right;}
    }
    document.querySelector("#board-title").textContent=configs[key].title;
    document.querySelector("#board-description").textContent=configs[key].description;
    document.title=configs[key].title+" · KEVBOTBETS";
    if(changed){
      document.querySelector("#announcement").textContent=configs[key].title+" selected";
      if(frames.get(key).loading.hidden)activate(key);
    }
  }
  window.addEventListener("hashchange",select);
  document.querySelector("#reload-board").addEventListener("click",()=>frames.get(active).reload());
  document.querySelector("#top-ten-ticket").addEventListener("click",()=>{
    const current=requested(),sport=["nfl","ncaaf","nba","ncaab","nhl","mlb","wnba"].find(s=>current===s||current.startsWith(s+"-")||current==="daily-"+s);
    const key=sport?"daily-"+sport:"daily-tickets";if(requested()!==key)location.hash=key;else activate(key);
  });
  const help=document.querySelector("#help-dialog");
  document.querySelector("#help").addEventListener("click",()=>help.showModal());
  document.querySelector("#close-help").addEventListener("click",()=>help.close());
  document.querySelector(".skip").addEventListener("click",event=>{event.preventDefault();frames.get(active).frame.focus();});
  select();
})();
