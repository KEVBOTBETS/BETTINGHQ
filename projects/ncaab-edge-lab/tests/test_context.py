from datetime import datetime, timedelta, timezone
import unittest

from pipeline.build import ROOT
from basketball_shared.college_context import profile, lean, splits, injury_reports
from basketball_shared.college_market import project_market
from basketball_shared.model import project, candidates
from basketball_shared.quotes import parse_espn


class CollegeCoverage(unittest.TestCase):
    def setUp(self):
        self.now = datetime(2026,12,28,16,tzinfo=timezone.utc)
        self.team = {'current':dict(games=15, points_for=78, points_against=72,
                        home_record='5-0', streak='W3', observed_at=self.now.isoformat())}
        self.game = dict(game_id='1',season=2027,season_type=2,state='pre',
                         tipoff=(self.now+timedelta(hours=4)).isoformat(),neutral=False,
                         home=dict(id='1',abbr='H',name='Home'),away=dict(id='2',abbr='A'))
        self.feed = dict(scored={},allowed={},reports={})

    def test_missing_prior_is_optional_only_for_current_college_sample(self):
        self.assertTrue(project(self.team,self.team,self.now,college=True)['ratings_known'])
        self.assertFalse(project(self.team,self.team,self.now)['ratings_known'])
        for patch in [dict(games=5),dict(points_against=None),dict(points_for=0),
                      dict(observed_at=(self.now-timedelta(days=2)).isoformat())]:
            weak={'current':{**self.team['current'],**patch}}
            self.assertFalse(project(self.team,weak,self.now,college=True)['ratings_known'])

    def test_watch_does_not_create_a_price_or_rating(self):
        result=lean(self.game,{'1':self.team},[20]*25,self.now)
        self.assertEqual(result['side'],'home')
        self.assertFalse(project(self.team,{},self.now,college=True)['ratings_known'])
        self.assertEqual(candidates(self.game,self.now),[])
        self.game['neutral']=True
        self.assertIsNone(lean(self.game,{'1':self.team},[20]*25,self.now))

    def test_splits_streak_rest_and_neutral(self):
        self.feed['scored']['1']=dict(season=78,last3=78,home=88,away=65)
        a=profile(self.game,'home',self.team,self.feed,{'1':self.now.date()-timedelta(days=1)})
        self.assertTrue(a['back_to_back'])
        self.assertLess(a['form_points'],0)
        self.assertGreater(a['scored_change'],0)
        self.game['neutral']=True
        b=profile(self.game,'home',self.team,self.feed,{})
        self.assertGreater(b['form_points'],0)
        self.assertEqual(b['scored_change'],0)

    def test_two_sided_ml_and_total(self):
        ml={side:{'current':{'odds':price}} for side,price in [('home',-125),('away',110)]}
        total={side:{'current':{'line':142.5,'odds':-110}} for side in ('over','under')}
        self.game['quotes']=parse_espn([dict(provider={'name':'DraftKings'},moneyline=ml,total=total)],self.now.isoformat())
        self.game['projection']=project(self.team,self.team,self.now,college=True)
        self.assertEqual(project_market(self.game,self.now)['total'],150)
        adjusted=project_market(self.game,self.now,totals={'active':True})
        self.assertEqual(adjusted['total'],144)
        self.assertEqual(adjusted['proj_total'],adjusted['proj_home_pts']+adjusted['proj_away_pts'])
        rows=candidates(self.game,self.now)
        self.assertEqual({r['side'] for r in rows},{'home','away','over','under'})
        self.assertTrue(all(r['held'] and r['stake']==0 for r in rows))
        self.assertEqual(candidates(self.game,self.now+timedelta(hours=2)),[])

    def test_source_season_and_report_age(self):
        page='<option data-logo-url="/250/1.png?v=1">Example</option><table>'+''.join(
            '<th>'+s+'</th>' for s in ['Rank','Team','2026','Last 3','Last 1','Home','Away'])
        page+='<tr><td>1</td><td>Example</td><td>75</td><td>76</td><td>72</td><td>77</td><td>73</td></tr></table>'
        self.assertEqual(splits(page,2027)['1']['away'],73)
        self.assertEqual(splits(page,2028),{})
        text='<section><td class="teamNameColumn">Home</td><tr><td class="player-link">A</td><td>F</td><td>Out - Foot (Mon, Dec 28)</td></tr></section>'
        self.feed['reports']=injury_reports(text,self.now)
        self.assertEqual(self.feed['reports']['home'][0]['name'],'A')
        self.assertFalse(injury_reports(text,self.now+timedelta(days=31)))
        c={side:profile(self.game,side,self.team,self.feed,{}) for side in ['home','away']}
        self.assertGreater(project(self.team,self.team,self.now,college=True,context=c)['margin_sd'],12)
