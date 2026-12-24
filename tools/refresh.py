"""Refresh public forecasts; each board keeps its last good files on outage."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
from model_refresh import refresh_project
from refresh_policy import recovery_projects

ROOT=Path(__file__).resolve().parents[1]
parser=argparse.ArgumentParser()
parser.add_argument('--sport',choices=['all','nba','evening','football','mlb','wnba','nhl','props','ladder','archive'],default='all')
args=parser.parse_args()
selected={'nba':['nba-edge-lab'],'evening':['nhl-edge-lab','nba-edge-lab','ncaab-edge-lab'],'all':['ncaab-edge-lab','nba-edge-lab','nfl-edge-lab','ncaaf-edge-lab','mlb-edge','props-edge','wnba-edge-lab','nhl-edge-lab','ladderbet'],'football':['nfl-edge-lab','ncaaf-edge-lab','props-edge'],'mlb':['mlb-edge'],'nhl':['nhl-edge-lab'],'wnba':['wnba-edge-lab'],'props':['props-edge'],'ladder':['ladderbet'],'archive':[]}[args.sport]
if args.sport != 'archive':
    recovery = recovery_projects(ROOT, selected)
    if recovery:print('Recovering stale or missing publications: '+', '.join(recovery), flush=True)
    # Schedule delivery can be late or a waiting run can be replaced. Every run
    # checks all publication ages instead of depending on a particular cron firing.
    selected = recovery + selected
for repo in selected:
    if repo=='nhl-edge-lab':
        try:refresh_project(ROOT/'projects'/repo,[sys.executable,'-m','pipeline.public_research'],timeout=600)
        except (subprocess.CalledProcessError,subprocess.TimeoutExpired):print('::warning::Public NHL research import failed; original timestamps retained.')
    command=['bash','scripts/run_build.sh'] if repo=='mlb-edge' else [sys.executable,'-m','ladder','render','--public','--out','docs/index.html'] if repo=='ladderbet' else [sys.executable,'-m','pipeline.build']
    try:
        refresh_project(ROOT/'projects'/repo,command,timeout=1800)
    except (subprocess.CalledProcessError,subprocess.TimeoutExpired) as exc:
        # Stale feeds retain their original timestamps and cannot qualify as new picks.
        print(f'::warning::{repo} refresh failed ({type(exc).__name__}); inspect freshness before using its board.')
if any(repo in selected for repo in ['props-edge','nhl-edge-lab','nba-edge-lab']):
    try:
        subprocess.run([sys.executable,'-m','pipeline.multisport'],cwd=ROOT/'projects/props-edge',check=True,timeout=600)
    except (subprocess.CalledProcessError,subprocess.TimeoutExpired):
        print('::warning::Multisport props refresh failed; prior quote timestamps retained.')
if 'nhl-edge-lab' in selected:
    subprocess.run([sys.executable,'tools/nhl_tracking.py','--capture'],cwd=ROOT,check=True,timeout=90)
subprocess.run([sys.executable,'tools/spread_tracking.py'],cwd=ROOT,check=True,timeout=90)
subprocess.run([sys.executable,'tools/newsletters.py'],cwd=ROOT,check=True,timeout=90)
if any(repo in selected for repo in ['nfl-edge-lab','ncaaf-edge-lab','props-edge']):
    subprocess.run([sys.executable,'tools/night_news.py'],cwd=ROOT,timeout=60,check=False)
    subprocess.run([sys.executable,'-m','tools.research.ingest'],cwd=ROOT,timeout=180,check=False)
    try:subprocess.run([sys.executable,'-m','tools.research.cfb_ingest'],cwd=ROOT,timeout=240,check=False)
    except subprocess.TimeoutExpired:print('::warning::College play import timed out; original input timestamps retained.')
subprocess.run([sys.executable,'-m','tools.research.build','--capture'],cwd=ROOT,check=True,timeout=180)
subprocess.run([sys.executable,'tools/build_site.py'],cwd=ROOT,check=True)
subprocess.run([sys.executable,'tools/college_research.py','--capture'],cwd=ROOT,check=True,timeout=180)
subprocess.run([sys.executable,'tools/moneyline_tracking.py','--capture'],cwd=ROOT,check=True,timeout=90)
subprocess.run([sys.executable,'-m','tools.research.insights','--capture'],cwd=ROOT,check=True,timeout=90)

# Preserve actual pregame observations for comparing intraday decisions.
from datetime import datetime as _dt, timezone as _tz
from zoneinfo import ZoneInfo
_snapshot_now=_dt.now(_tz.utc)
_snapshot_dir=ROOT/'projects/bet-ledger-hq/data/research/intraday'
_snapshot_dir.mkdir(parents=True,exist_ok=True)
_day=_snapshot_now.astimezone(ZoneInfo('America/Toronto')).date().isoformat()
_path=_snapshot_dir/(_day+'.json')
_archive=json.loads(_path.read_text()) if _path.exists() else {}
for game in json.loads((ROOT/'_site/bet-ledger-hq/data/system.json').read_text())['games']:
    if game['sport'] not in ('nfl','ncaaf','ncaab') or not game.get('start'):continue
    minutes=(_dt.fromisoformat(game['start'].replace('Z','+00:00'))-_snapshot_now).total_seconds()/60
    if not 0<minutes<=1440:continue
    slot='final-hour' if minutes<=60 else 'two-hours' if minutes<=120 else 'early'
    key=game['id']+'|'+slot
    if key in _archive and slot!='final-hour':continue
    quotes=[{k:q.get(k) for k in ('market','side','line','price','book','observed_at','probability','model_version')} for q in game.get('selections',[]) if q.get('fresh') and q.get('book') and q.get('price')]
    if not quotes:continue
    _archive[key]=dict(event=game['id'],start=game['start'],captured=_snapshot_now.isoformat(),minutes=round(minutes,1),slot=slot,forecast=game.get('p_home'),margin=game.get('margin'),version=game.get('model_version'),news=game.get('news',[])[:3],quotes=quotes)
_path.write_text(json.dumps(_archive,separators=(',',':'))+'\n')

env={**os.environ,'LOCAL_SITE_ROOT':str(ROOT/'_site')}
subprocess.run(['node','scripts/refresh-tickets.mjs'],cwd=ROOT/'projects/bet-ledger-hq',env=env,check=True,timeout=600)
health=json.loads((ROOT/'projects/bet-ledger-hq/data/tickets/health.json').read_text())
summary=['## Public feed health','', '| Feed | Freshness | Coverage | Notes |','| --- | --- | --- | --- |']
for sport, feed in health.get('feeds',{}).items():
    notes='; '.join([*feed.get('warnings',[]),*feed.get('notes',[])]) or 'No reported gaps'
    summary.append(f"| {sport.upper()} | {feed.get('freshness','unknown')} | {feed.get('coverage','unknown')} | {notes.replace('|','/')} |")
    if feed.get('warnings'):print(f'::warning::{sport.upper()}: '+ '; '.join(feed['warnings']))
if os.environ.get('GITHUB_STEP_SUMMARY'):
    with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as report:report.write('\n'.join(summary)+'\n')
try:
    subprocess.run([sys.executable,'tools/period_history.py'],cwd=ROOT,check=True,timeout=210)
except (subprocess.CalledProcessError,subprocess.TimeoutExpired):
    print('::warning::Bet Review period scores unavailable; retaining previous dated samples.')
subprocess.run([sys.executable,'tools/build_site.py'],cwd=ROOT,check=True)
