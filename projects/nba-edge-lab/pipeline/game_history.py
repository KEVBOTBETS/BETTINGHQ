"""Adapters for team-game model accuracy, independent of wager ledgers."""
from . import model_accuracy as A


def call(row, league, historical=False):
    line = row.get("line")
    if row.get("market") == "ATS" and row.get("side") == "away" and league not in ("WNBA", "NBA", "NCAAB") and line is not None:
        line = -float(line)
    captured = next((row.get(k) for k in ("first_seen", "logged_at", "tracked_at") if row.get(k)), None)
    return {"kind": "call", "league": league, "event_id": str(row.get("game_id") or ""),
            "start": row.get("game_date") or row.get("tipoff"), "matchup": row.get("matchup"),
            "market": row.get("market"), "side": row.get("side"), "pick": row.get("pick"),
            "line": line, "line_schema":"selection-signed", "price": row.get("price"), "book": row.get("book"),
            "probability": row.get("model_prob"), "tier": row.get("tier"),
            "edge": row.get("action_edge", row.get("edge")), "reason": row.get("filtered"), "version":row.get("model_version") or A.VERSION,
            **({"captured_at": captured, "version": "legacy", "prior_result": row.get("result"),
                "graded_at": row.get("graded_at")} if historical else {})}


def market_snapshot(row):
    """Only an actually collected, fresh pair from one book; never backfill."""
    from datetime import datetime, timezone
    odds = row.get('odds') or {}; quotes = odds.get('quotes') or {}
    home, away = quotes.get('home_ml') or {}, quotes.get('away_ml') or {}
    h, a = A.number(home.get('price')), A.number(away.get('price'))
    observed = A.instant(odds.get('fetched_at')); start = A.instant(row.get('tipoff') or row.get('date'))
    now = datetime.now(timezone.utc)
    book = home.get('book') or odds.get('book')
    if not book or book != (away.get('book') or odds.get('book')): return None
    if not observed or not start or observed >= start or now >= start or not 0 <= (now-observed).total_seconds() <= 5400: return None
    if h is None or a is None or abs(h)<100 or abs(a)<100: return None
    ph, pa = [1/(1 + (p/100 if p>0 else 100/-p)) for p in (h,a)]
    return {'p_home':ph/(ph+pa),'home_price':h,'away_price':a,'book':book,
            'observed_at':odds['fetched_at'],'method':'same-book proportional no-vig'}


def game(row, league):
    p = row.get("projection") or {}
    o = row.get("odds") or {}
    home, away = row.get("home") or {}, row.get("away") or {}
    return {"kind": "game", "league": league, "season": row.get("season"), "event_id": str(row.get("game_id") or ""),
            "start": row.get("date_utc") or row.get("tipoff") or row.get("date"),
            "completed": row.get("completed"),
            "matchup": row.get("matchup") or f'{away.get("abbr")} @ {home.get("abbr")}',
            "version":p.get("model_version") or A.VERSION, "raw_margin":p.get("raw_mu"), "raw_total":p.get("team_total",p.get("total")), "margin": p.get("mu", p.get("margin")), "total": p.get("proj_total", p.get("total")),
            "probability": row.get("p_home"), "market_snapshot": market_snapshot(row),
            "market_spread": o.get("spread_home", -p["market_margin"] if p.get("market_margin") is not None else None),
            "market_total": o.get("total", p.get("market_total")),
            "market_spread_source":o.get("spread_home_source"), "market_total_source":o.get("total_source")}


def results(games):
    return {str(g["game_id"]): {"completed": g.get("completed"), "canceled": g.get("canceled"),
                              "home_score": g.get("home_score", (g.get("home") or {}).get("score")),
                              "away_score": g.get("away_score", (g.get("away") or {}).get("score"))} for g in games}


def update(state_path, output_path, candidates, forecast_games, all_games, league, historical=(), old_forecasts=None):
    log = A.load(state_path)
    # Repair only the new college adapter's pending, legacy-encoded away lines.
    # Keep the original field and capture/probability intact; never rewrite a
    # graded record or relabel a newly observed line as an earlier observation.
    if league=='NCAAB':
        repair_college_lines(log)
    # Import only a documented pregame timestamp, never reconstruct past picks.
    A.record(log, [call(r, league, True) for r in (historical if not log.get("legacy_imported") else ())
                   if any(r.get(k) for k in ("first_seen", "logged_at", "tracked_at"))])
    if old_forecasts and not log.get("legacy_imported"):
        for r in old_forecasts.values():
            snap = r.get("first") or {}
            if snap.get("ts"):
                A.record(log, [{"kind": "game", "league": league, "season": row.get("season"), "event_id": r["game_id"],
                                "start": r.get("date"), "matchup": r.get("matchup"),
                                "margin": snap.get("model_margin"), "total": snap.get("model_total"),
                                "probability": snap.get("p_home"), "market_spread": snap.get("market_spread"),
                                "market_total": snap.get("market_total"), "captured_at": snap["ts"], "version": "legacy"}])
    log["legacy_imported"] = True
    A.record(log, [call(r, league) for r in candidates])
    A.record(log, [game(r, league) for r in forecast_games if r.get("projection",{}).get("ratings_known")])
    A.settle(log, results(all_games))
    A.save(state_path, log)
    output = A.report(log, f"{league} prediction accuracy")
    A.save(output_path, output)
    return output


def repair_college_lines(log):
    for r in log.get('records',{}).values():
        if r.get('league')=='NCAAB' and r.get('kind')=='call' and r.get('market')=='ATS' and r.get('side')=='away' and r.get('result')=='Pending' and r.get('version')=='ncaab-scoring-research-1.0' and not r.get('line_schema') and A.number(r.get('line')) is not None:
            r['line_encoding_repair']={'original_line':r['line'],'reason':'College quotes already use selection-signed spreads; removed the legacy home-line inversion.'}
            r['line']=-float(r['line']);r['line_schema']='selection-signed'
