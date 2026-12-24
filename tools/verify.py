"""Offline release checks, isolated per project to avoid pipeline import collisions."""
from pathlib import Path
import argparse
import json
import subprocess
import sys
import time

ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser();parser.add_argument('--browser',action='store_true');args=parser.parse_args()
checks=[]
def run(project,command):
    start=time.monotonic();cwd=ROOT/'projects'/project if project else ROOT
    print(f'CHECK {project or "portable"}: {" ".join(command)}',flush=True)
    result=subprocess.run(command,cwd=cwd)
    checks.append(dict(project=project,command=command,passed=result.returncode==0,seconds=round(time.monotonic()-start,2)))
    (ROOT/'validation.json').write_text(json.dumps(checks,indent=2)+'\n')
    if result.returncode: raise SystemExit(result.returncode)

run('nfl-edge-lab',[sys.executable,'-m','unittest','discover','-s','tests'])
run('ncaaf-edge-lab',[sys.executable,'-m','tests.test_offline'])
run('ncaaf-edge-lab',[sys.executable,'-m','unittest','tests.test_accuracy','tests.test_schedule','tests.test_context','tests.test_privacy','tests.test_early','tests.test_calibration','tests.test_conference_availability'])
run('props-edge',[sys.executable,'-m','unittest','discover','-s','tests'])
run('nhl-edge-lab',[sys.executable,'-m','unittest','discover','-s','tests'])
run('wnba-edge-lab',[sys.executable,'-m','unittest','discover','-s','tests'])
run('nba-edge-lab',[sys.executable,'-m','unittest','discover','-s','tests'])
run('ncaab-edge-lab',[sys.executable,'-m','unittest','discover','-s','tests'])
run('nba-edge-lab',['node','tests/test_bands.mjs'])
run('bet-ledger-hq',['node','tests/test_review.cjs'])
run('ladderbet',[sys.executable,'-m','pytest','-q','tests'])
for repo in ['props-edge','wnba-edge-lab','nhl-edge-lab','ladderbet']:
    for test in sorted((ROOT/'projects'/repo/'tests').glob('test_*.mjs')):
        run(repo,['node','tests/'+test.name])
run('mlb-edge',[sys.executable,'-m','tests.test_pipeline'])
run('mlb-edge',[sys.executable,'-m','unittest','tests.test_prediction_freeze'])
run('mlb-edge',[sys.executable,'-m','tests.test_config'])
run('mlb-edge',['bash','tests/test_build_runner.sh'])
for repo in ['nfl-edge-lab','ncaaf-edge-lab','mlb-edge']:
    for file in ['test_ledger.mjs','test_sync.mjs','test_staking.mjs','test_matchups.js','test_simulator.js','test_schedule.mjs','test_sim_gate.mjs']:
        if (ROOT/'projects'/repo/'tests'/file).exists():run(repo,['node','tests/'+file])
run('mlb-edge',['node','tests/test_sim.mjs','docs/data'])
for file in ['test_top_picks_dom.mjs','test_daily_tickets_dom.mjs','test_daily_tickets.mjs','test_player_stats.mjs','test_nfl_stats.mjs','test_parlay_removals.mjs','test_game_parlays.mjs','test_elite_desk.mjs','test_today_desk.mjs','test_site_tools.mjs','test_opportunities.mjs','test_professional.mjs','test_value_execution.mjs','test_all_spreads.mjs','test_spread_core.mjs','test_performance.mjs','test_betsync.mjs','test_server.mjs','test_alerts_app.mjs','test_recovery_history.mjs','test_tickets.mjs','test_today.mjs','test_nhl.mjs','test_moneyline.mjs','test_football.mjs','test_props_dom.mjs','test_night_football.mjs']:
    run('bet-ledger-hq',['node','tests/'+file])
run('',[sys.executable,'tools/build_site.py'])
run('',[sys.executable,'-m','unittest','discover','-s','tests'])
if args.browser:
    run('bet-ledger-hq',['node','tests/test_daily_tickets_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_player_stats_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_nfl_stats_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_nba_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_ncaab_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_ten_upgrades_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_readable_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_game_parlays_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_elite_desk_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_today_desk_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_site_tools_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_system_research_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_validation_options_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_tonight_extras_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_league_parlays_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_nba_bands_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_prop_recovery_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_professional_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_value_execution_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_night_football_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_refresh_recovery_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_football_repairs_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_model_lab_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_new_sections_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_broadcast_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_sports_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_nhl_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_nhl_goals_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_moneyline_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_today_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_weekly_browser.mjs'])
    run('bet-ledger-hq',['node','tests/test_props_browser.mjs'])
print(f'PASS: {len(checks)} release checks')
