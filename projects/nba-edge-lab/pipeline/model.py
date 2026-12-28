"""Basketball scoring-rate research models; no automatic bet qualification."""
from datetime import datetime
from statistics import NormalDist
import math
VERSION='nba-scoring-research-1.1'
def number(v):
    try:return float(v) if v is not None and not isinstance(v,bool) and math.isfinite(float(v)) else None
    except (TypeError,ValueError):return None
def instant(v):
    try:
        at=datetime.fromisoformat(str(v).replace('Z','+00:00'));return at if at.tzinfo else None
    except ValueError:return None
def decimal(v):
    p=number(v);return 1+(p/100 if p>0 else 100/-p) if p is not None and abs(p)>=100 else None
def project(home,away,now,neutral=False,fit=None,college=False,context=None):
    prior_games=12 if college else 20
    weights={}
    def rate(team,field):
        current=team.get('current') or {};prior=team.get('prior') or {}
        n=number(current.get('games')) or 0;pn=number(prior.get('games')) or 0
        c,p=number(current.get(field)),number(prior.get(field))
        current_at=instant(current.get('observed_at'))
        if not current_at or not 0<=(now-current_at).total_seconds()<=24*3600:return None
        observed=instant(prior.get('observed_at'))
        valid_prior=pn>=20 and observed and 0<=(now-observed).total_seconds()<=30*86400
        if college:
            valid_prior=valid_prior and all(0<(number(prior.get(k)) or 0)<200 for k in ('points_for','points_against'))
            if n<0 or n and (not c or not 0<c<200):return None
            if not valid_prior and n>=6:
                weights[id(team)]=0.
                return c
        if not valid_prior or p is None or n and c is None:return None
        weights[id(team)]=prior_games/(n+prior_games)
        return (n*c+prior_games*p)/(n+prior_games) if n else p
    hf,ha,af,aa=rate(home,'points_for'),rate(home,'points_against'),rate(away,'points_for'),rate(away,'points_against')
    if None in (hf,ha,af,aa):return {'ratings_known':False,'reason':'Verified current/prior '+('college basketball' if college else 'NBA')+' scoring samples unavailable'}
    if college and context:
        hf+=context['home']['scored_change'];ha+=context['home']['allowed_change']
        af+=context['away']['scored_change'];aa+=context['away']['allowed_change']
    h,a=(hf+aa)/2,(af+ha)/2
    if college and context:
        bump=(context['home']['form_points']-context['away']['form_points'])/2
        h+=bump;a-=bump
    # A disclosed baseline assumption, not a fitted or validated NBA parameter.
    if not neutral:h+=1.0;a-=1.0
    raw_mu=h-a;bias=(fit or {}).get('bias',0);scale=(fit or {}).get('scale',1) if college and (fit or {}).get('active') else 1;sigma=(fit or {}).get('margin_sd',12);mu=raw_mu*scale+bias;total=h+a;adjustment=mu-raw_mu;h+=adjustment/2;a-=adjustment/2;p=NormalDist(0,sigma).cdf(mu)
    result={'ratings_known':True,'raw_mu':round(raw_mu,3),'mu':round(mu,3),'model_version':('ncaab-scoring-research-1.1' if (fit or {}).get('active') else 'ncaab-scoring-research-1.0') if college else VERSION,'total':round(total,3),'proj_total':round(total,3),
        'proj_home_pts':round(h,2),'proj_away_pts':round(a,2),'p_home':round(p,6),'margin_sd':sigma,'total_sd':18,
        'prior_weight':round(prior_games/(prior_games+min(home.get('current',{}).get('games') or 0,away.get('current',{}).get('games') or 0)),3),
        'residual_fit':fit,'basis':'Previous regular-season scoring rates blended with current-season rates using a disclosed prior-game weight. No player injury adjustment.',
        'mode':'research','calibrated':False}
    if college and (context or 0 in weights.values()):
        result.update(model_version='ncaab-context-2.0',
            prior_weights={'home':round(weights[id(home)],3),'away':round(weights[id(away)],3)},
            prior_weight=round(max(weights.values()),3),
            basis='Current offense and defense with a prior when available. Optional venue, form and rest adjustments.')
        if context and any(v['injuries'] for v in context.values()):
            result['lineup_review']=True
            result['margin_sd']=round(sigma*1.05,3)
            result['total_sd']=18.9
            result['p_home']=round(NormalDist(0,result['margin_sd']).cdf(mu),6)
    return result
def candidates(game,now):
    p=game.get('projection') or {};rows=[]
    for q in game.get('quotes',[]):
        price=decimal(q.get('price'));opp=decimal(q.get('opposite_price'));at=instant(q.get('observed_at'))
        if not price or not opp or not at or not 0<=(now-at).total_seconds()<=5400:continue
        start=instant(game.get('tipoff'))
        if not start or start<=now or game.get('state')!='pre':continue
        market,side,line=q['market'],q['side'],number(q.get('line'));win=push=None
        if p.get('ratings_known'):
            mean=p['total'] if market=='TOTAL' else p['mu'];sigma=p['total_sd'] if market=='TOTAL' else p['margin_sd'];dist=NormalDist(mean,sigma)
            threshold=line if market=='TOTAL' else -line if side=='home' and line is not None else line if side=='away' else 0
            if market!='ML' and line is None:continue
            if market=='ML':win=p['p_home'] if side=='home' else 1-p['p_home'];push=0
            else:
                integer=float(threshold).is_integer();low,high=(threshold-.5,threshold+.5) if integer else (threshold,threshold)
                push=dist.cdf(high)-dist.cdf(low)
                win=1-dist.cdf(high) if side in ('home','over') else dist.cdf(low)
        conditional=win/(1-push) if win is not None and push is not None and push<1 else None
        label=game[side]['abbr']+' ML' if market=='ML' else game[side]['abbr']+f' {line:+g}' if market=='ATS' else f'{side.title()} {line:g}'
        rows.append({**q,'game_id':game['game_id'],'event_id':game['game_id'],'tipoff':game['tipoff'],'start_time':game['tipoff'],'game_date':game['tipoff'],
            'home':game['home']['abbr'],'away':game['away']['abbr'],'matchup':game['away']['abbr']+' @ '+game['home']['abbr'],
            'season':game['season'],'season_type':game['season_type'],'pick':label,'model_prob':conditional,'push_prob':push,
            'edge':(1-push)*(conditional*price-1) if conditional is not None else None,'odds_observed_at':q['observed_at'],
            'odds_verified':True,'model_version':p.get('model_version',VERSION),'tier':'RESEARCH','held':True,'stake':0,
            'reasons':(['Injury report on file. Check player availability before tipoff.'] if p.get('lineup_review') else [])+['Research scoring model; probabilities are not calibrated. Confirm availability and the current sportsbook price.']})
    return rows
