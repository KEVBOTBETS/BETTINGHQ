"""Cache completed ESPN line scores for the optional Bet Review period model."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
import json
from pathlib import Path
from urllib.request import urlopen
from zoneinfo import ZoneInfo

OUT = Path(__file__).resolve().parents[1] / 'projects/bet-ledger-hq/data/spreads/periods.json'
LEAGUES = {
    'nba': ('basketball/nba', 4, 20),
    'nhl': ('hockey/nhl', 3, 20),
    'ncaab': ('basketball/mens-college-basketball', 2, 26),
    'nfl': ('football/nfl', 4, 56),
    'ncaaf': ('football/college-football', 4, 77),
}
ET = ZoneInfo('America/Toronto')


def extract(event, count, day):
    contest = event['competitions'][0]
    if contest['status']['type']['completed'] is not True:
        return
    if datetime.fromisoformat(event['date'].replace('Z', '+00:00')).astimezone(ET).date() != day:
        return
    teams = {t['homeAway']: t for t in contest['competitors']}
    row = [str(event['id'])]
    for side in ('away', 'home'):
        team = teams[side]
        scores = team['linescores'][:count]
        if [s['period'] for s in scores] != list(range(1, count + 1)):
            return
        points = [s['value'] for s in scores]
        if any(type(p) not in (int, float) or not 0 <= p <= 100 or int(p) != p for p in points):
            return
        row.extend([team['team']['abbreviation'], list(map(int, points))])
    if row[1] and row[3] and row[1] != row[3]:
        return row


def fetch(job):
    sport, day = job
    path, count, _ = LEAGUES[sport]
    group = {'ncaab': '&groups=50', 'ncaaf': '&groups=80'}.get(sport, '')
    # College football silently truncates a limit of 1000 to 25 on busy Saturdays.
    limit = 200 if sport == 'ncaaf' else 1000
    url = f'https://site.api.espn.com/apis/site/v2/sports/{path}/scoreboard?dates={day:%Y%m%d}&limit={limit}{group}'
    try:
        with urlopen(url, timeout=8) as r:
            events = json.load(r)['events']
        rows = []
        for event in events:
            try:
                row = extract(event, count, day)
                if row:
                    rows.append(row)
            except (ValueError, KeyError, IndexError, TypeError, AttributeError):
                continue
        return rows if rows or events == [] else None
    except (ValueError, OSError, KeyError, TypeError):
        return None


def refresh(path=OUT):
    now = datetime.now(ET)
    today = now.date()
    old = json.loads(path.read_text()) if path.exists() else {}
    data, jobs = {}, []
    for sport, (_, _, window) in LEAGUES.items():
        data[sport] = {}
        for age in range(1, window + 1):
            day = today - timedelta(days=age)
            if age > 14 and sport == 'nfl' and day.weekday() not in (0, 3, 5, 6):
                continue
            if age > 21 and sport == 'ncaaf' and day.weekday() in (0, 6):
                continue
            key = day.isoformat()
            if key in old.get(sport, {}):
                data[sport][key] = old[sport][key]
                if age > 2 or (age == 1 and now.hour < 5):
                    continue
            jobs.append((sport, day))
    missing = 0
    with ThreadPoolExecutor(max_workers=5) as worker:
        for (sport, day), rows in zip(jobs, worker.map(fetch, jobs)):
            if rows is None:
                missing += 1
            else:
                data[sport][day.isoformat()] = rows
    for sport, days in data.items():
        print(sport, sum(map(len, days.values())), 'completed period samples')
    if missing:
        print(f'Bet Review: {missing} daily scoreboards unavailable; coverage may be limited.')
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, sort_keys=True, separators=(',', ':')) + '\n')
    tmp.replace(path)


if __name__ == '__main__':
    refresh()
