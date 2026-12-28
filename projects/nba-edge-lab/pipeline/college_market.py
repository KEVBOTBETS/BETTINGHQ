"""Market-informed college research forecast. A projected winner is not an edge."""
from statistics import NormalDist
from .database import market_lines
from .model import instant, number
from statistics import mean
from zoneinfo import ZoneInfo

VERSION = 'ncaab-dk-margin-1.0'

def blend_total(team, market):
    return market + max(-3., min(3., .2*(team-market)))


def check_totals(log, now, season):
    # One frozen team estimate and first quoted over per game. Compare fixed
    # alternatives on earlier and later dates, without tuning on the latter.
    games, quotes = {}, {}
    for r in log.get('records',{}).values():
        if r.get('league')!='NCAAB' or not r.get('event_id'):
            continue
        start, capture = instant(r.get('start')), instant(r.get('captured_at'))
        if not start or not capture or not capture<start<now:
            continue
        key=(r['event_id'], start)
        if r.get('kind')=='game' and r.get('season')==season and r.get('result')=='Graded':
            end=instant(r.get('graded_at'))
            x,y=number(r.get('raw_total',r.get('total'))),number(r.get('actual_total'))
            if end and start<=end<=now and x and y:
                games[key]=(x,y,end)
        if (r.get('kind')=='call' and r.get('market')=='TOTAL' and r.get('side')=='over'
                and ''.join(str(r.get('book')).lower().split())=='draftkings'
                and abs(number(r.get('price')) or 0)>=100 and number(r.get('line'))):
            if key not in quotes or quotes[key][0]>capture:
                quotes[key]=(capture,number(r['line']))
    rows=sorted((k[1],*games[k],quotes[k][1]) for k in games.keys() & quotes.keys())
    days=sorted({r[0].astimezone(ZoneInfo('America/Toronto')).date() for r in rows})
    out={'games':len(rows),'active':False}
    if len(days)<12:return out
    cut=days[2*len(days)//3]
    test=[r for r in rows if r[0].astimezone(ZoneInfo('America/Toronto')).date()>=cut]
    train=[r for r in rows if r[3]<test[0][0]]
    if len(train)<100 or len(test)<50:return out
    def errors(part):
        return {name:round(mean(abs(y-fn(x,m)) for _,x,y,_,m in part),3)
                for name,fn in [('team',lambda x,m:x),('market',lambda x,m:m),('blend',blend_total)]}
    a,b=errors(train),errors(test)
    return {**out,'train':a,'test':b,'test_games':len(test),
            'active':all(v['blend']<.97*v['team'] and v['blend']<=1.01*v['market'] for v in (a,b))}


def project_market(game, now, history=None, totals=None):
    p = game.get('projection') or {}
    start = instant(game.get('tipoff'))
    if not p.get('ratings_known') or game.get('state') != 'pre' or not start or start <= now:
        return p
    dk = [q for q in game.get('quotes', []) if ''.join(str(q.get('book','')).lower().split()) == 'draftkings']
    lines = market_lines({'quotes': dk}, now)
    if (totals or {}).get('active') and 'total' in lines and 80<=lines['total']<=240:
        total=round(blend_total(p['total'],lines['total']),3)
        p={**p,'team_total':p['total'],'total_anchor':lines['total_source'],'market_total':lines['total'],
           'total':total,'proj_total':total,'proj_home_pts':round((total+p['mu'])/2,2),
           'proj_away_pts':round((total-p['mu'])/2,2),'model_version':'ncaab-total-context-2.0',
           'basis':p.get('basis','')+' Total anchored to DraftKings.'}
    if 'spread_home' not in lines:
        return p
    team = p['mu']
    market = -lines['spread_home']
    # Anchor to the observed market; cap influence of an uncalibrated early-season model.
    weight=(history or {}).get('weight',.2)
    margin = market + max(-3., min(3., weight * (team-market)))
    sd = (history or {}).get('validated_sd',12) if p['margin_sd']==12 else p['margin_sd']
    version = 'ncaab-dk-context-2.0' if p.get('prior_weights') else VERSION
    if 'total_anchor' in p:version+='-totals'
    return {**p, 'band_history':history, 'team_margin':team, 'market_anchor':lines['spread_home_source'], 'market_home_line':-market,
            'margin_sd':sd,'mu':round(margin,3), 'p_home':round(NormalDist(0,sd).cdf(margin),6),
            'proj_home_pts':round((p['total']+margin)/2,2), 'proj_away_pts':round((p['total']-margin)/2,2),
            'model_version':version if sd==p['margin_sd'] else version+'-cal1', 'basis':f'DraftKings implies a home margin of {market:+.1f}; team scoring history alone gives {team:+.1f}. The forecast moves {weight:.0%} toward the team estimate, capped at 3 points. Research rule; exact band chances are uncalibrated.'}
