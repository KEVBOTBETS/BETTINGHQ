"""Optional keyless college inputs. Missing context never implies a healthy lineup."""
from datetime import datetime
from html import unescape
from statistics import median
from zoneinfo import ZoneInfo
import re

from .model import instant, number

ET = ZoneInfo('America/Toronto')
TR = 'https://www.teamrankings.com/ncaa-basketball/stat/'
COVERS = 'https://www.covers.com/sport/basketball/ncaab/injuries'


def clean(s):
    return ' '.join(unescape(re.sub('<[^>]*>', ' ', s)).split())


def splits(page, season):
    # Require a unique team label -> ESPN logo ID on the same season page.
    labels = {}
    for tid, label in re.findall(r'<option\b[^>]*data-logo-url="[^"]*?/(\d+)\.png[^"]*">([^<]+)', page):
        labels.setdefault(clean(label), set()).add(tid)
    result = {}
    for table in re.findall(r'<table\b[^>]*>(.*?)</table>', page, re.S):
        headers = [clean(x) for x in re.findall(r'<th\b[^>]*>(.*?)</th>', table, re.S)]
        if headers[:7] != ['Rank','Team',str(season-1),'Last 3','Last 1','Home','Away']:
            continue
        for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', table, re.S):
            cells = [clean(x) for x in re.findall(r'<td\b[^>]*>(.*?)</td>', row, re.S)]
            if len(cells)<7 or len(labels.get(cells[1], ()))!=1:
                continue
            tid = next(iter(labels[cells[1]]))
            vals = {k:number(cells[i]) for k,i in [('season',2),('last3',3),('home',5),('away',6)]}
            if vals['season'] and all(x is None or 20<=x<=180 for x in vals.values()):
                result[tid] = vals
    return result


def injury_reports(page, now):
    today = now.astimezone(ET).date()
    result = {}
    for section in page.split('<section>')[1:]:
        name = re.search(r'teamNameColumn">(.*?)</td>',section,re.S)
        if not name:
            continue
        team = clean(name[1]).casefold()
        for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', section, re.S):
            if 'player-link' not in row:
                continue
            cells = [clean(x) for x in re.findall(r'<td\b[^>]*>(.*?)</td>',row,re.S)]
            if len(cells)<3:
                continue
            match = re.fullmatch(r'(.+?)\s*\(\s*(\w+), (\w+ \d+)\s*\)',cells[2])
            if not match:
                continue
            for year in (today.year,today.year-1):
                try:
                    date = datetime.strptime(str(year)+' '+match[3],'%Y %b %d').date()
                except ValueError:
                    continue
                age = (today-date).days
                status = match[1].split(' - ')[0]
                if 0<=age<=(30 if status=='Out' else 7) and date.strftime('%a')==match[2]:
                    result.setdefault(team,[]).append(dict(team=clean(name[1]),name=cells[0],
                        position=cells[1],status=status,detail=match[1],reported_at=date.isoformat(),
                        source='Covers',source_url=COVERS))
                    break
    return result


def collect(source, season, now):
    result = {}
    for key, url in [('scored',TR+'points-per-game'),('allowed',TR+'opponent-points-per-game'),('reports',COVERS)]:
        def parse(text):
            rows = injury_reports(text,now) if key=='reports' else splits(text,season)
            if not rows:
                raise ValueError('No matching current rows')
            return rows
        result[key] = source('college-'+key+'-'+str(season),url,ttl=1800,parser=parse)
    return result


def recent(games, teams, now):
    last, margins = {}, []
    for g in games:
        tip = instant(g['tipoff'])
        if not g['completed'] or g['canceled'] or g['postponed'] or not tip or not tip<now:
            continue
        h,a = g['home_score'],g['away_score']
        if not h or not a or h==a:
            continue
        day = tip.astimezone(ET).date()
        for side in ('home','away'):
            tid = g[side]['id']
            last[tid] = max(last.get(tid,day),day)
        if g['home']['id'] in teams and g['away']['id'] not in teams and not g['neutral']:
            margins.append(h-a)
    return last,margins


def profile(g, side, team, feeds, last):
    tid = g[side]['id']
    current = team.get('current',{})
    name = (g[side].get('name') or '').casefold()
    start = instant(g['tipoff']).astimezone(ET).date()
    rest = (start-last[tid]).days if tid in last else None
    streak = current.get('streak') or ''
    form = re.fullmatch(r'([WL])(\d+)',streak)
    run = (1 if form[1]=='W' else -1)*min(4,int(form[2])) if form else 0
    reports = feeds['reports'].get(name,[])
    venue = None if g.get('neutral') else side
    record = current.get(side+'_record') if venue else None
    games = sum(map(int,record.split('-'))) if re.fullmatch(r'\d+-\d+',record or '') else 0
    # Small, bounded deviations: avoid counting home court or last-three form twice at full strength.
    stats = dict(streak=streak,record=record,back_to_back=rest==1,injuries=reports,
                 games=current.get('games'),points_for=current.get('points_for'),
                 points_against=current.get('points_against'))
    for key,field in [('scored','points_for'),('allowed','points_against')]:
        data = feeds[key].get(tid)
        delta = 0.
        base = number(current.get(field))
        if data and base and (current.get('games') or 0)>=3:
            avg = data['season']
            delta = .25*(avg-base)
            if venue and games and data.get(venue):
                delta += .25*games/(games+5)*(data[venue]-avg)
            if data.get('last3'):
                delta += .08*(data['last3']-avg)
            stats[key] = data
        stats[key+'_change'] = round(max(-3,min(3,delta)),3)
    stats['form_points'] = round(.15*run-(1 if rest==1 else 0),2)
    return stats


def lean(g, teams, margins, now):
    # A separate watchlist: never populate ratings, win probabilities or ticket inputs.
    pred = g.get('espn_comparison') or {}
    at = instant(pred.get('observed_at'))
    prob = number(pred.get('p_home'))
    if at and 0<=(now-at).total_seconds()<=14400 and prob and 0<prob<1 and prob!=.5:
        return {'side':'home' if prob>.5 else 'away','basis':'ESPN matchup predictor only. Team scoring history incomplete.'}
    home = teams.get(g['home']['id'],{}).get('current',{})
    at = instant(home.get('observed_at'))
    if (not g['neutral'] and g['away']['id'] not in teams and len(margins)>=20
            and at and 0<=(now-at).total_seconds()<=86400 and (home.get('games') or 0)>=6
            and median(margins)>0 and sum(x>0 for x in margins)/len(margins)>=.8):
        return {'side':'home','basis':f'Group comparison only: hosts won {sum(x>0 for x in margins)} of {len(margins)} collected finals against teams outside the standings. No individual visitor rating.'}
