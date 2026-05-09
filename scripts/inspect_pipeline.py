import urllib.request, json, sys, textwrap

def fetch(url):
    with urllib.request.urlopen(url) as r:
        return json.loads(r.read())

print("=== TRENDS (top 8) ===")
trends = fetch("http://localhost:3000/api/trends")
print(f"Total trends: {len(trends)}\n")
for t in trends[:8]:
    print(f"#{t.get('id')} {t.get('topic')!r}")
    print(f"  product_type={t.get('product_type')!r} humor_potential={t.get('humor_potential')} buyer_intent={t.get('buyer_intent_score')} gift={t.get('gift_score')} identity={t.get('identity_score')}")
    print(f"  sell_probability={t.get('sell_probability')} demand={t.get('demand_score')} momentum={t.get('momentum_score')} opportunity={t.get('opportunity_score')}")
    bp = t.get('buyer_persona') or ''
    sr = t.get('sell_reason') or ''
    print(f"  buyer_persona: {textwrap.shorten(bp, 220)}")
    print(f"  sell_reason:   {textwrap.shorten(sr, 220)}")
    mb = t.get('merch_brief_json') or t.get('merch_brief') or {}
    if isinstance(mb, str):
        try: mb = json.loads(mb)
        except: mb = {}
    if mb:
        print(f"  merch_brief.sourceMode={mb.get('sourceMode')} score={mb.get('briefScore')} humor_intensity={mb.get('humorIntensityDefault')}")
        print(f"    coreBuyerWorld={mb.get('coreBuyerWorld')!r}")
        print(f"    humorAngles({len(mb.get('humorAngles') or [])}): {(mb.get('humorAngles') or [])[:3]}")
        print(f"    buyerTensions({len(mb.get('buyerTensions') or [])}): {(mb.get('buyerTensions') or [])[:3]}")
        print(f"    insiderJokes({len(mb.get('insiderJokes') or [])}): {(mb.get('insiderJokes') or [])[:3]}")
        print(f"    phraseLanes: {(mb.get('phraseLanes') or [])[:3]}")
        print(f"    keywordSeeds: {(mb.get('keywordSeeds') or [])[:5]}")
        print(f"    recommendedStyle={mb.get('recommendedStyle')!r}")
    print()

print("\n=== KEYWORDS (top 12) ===")
kws = fetch("http://localhost:3000/api/keywords")
print(f"Total keywords: {len(kws)}\n")
for k in kws[:12]:
    print(f"#{k.get('id')} parent_topic={k.get('parent_topic')!r}")
    print(f"  phrase: {k.get('phrase')!r}")
    print(f"  niche_branch: {k.get('niche_branch')!r}  branch_family: {k.get('branch_family')!r}  angle: {k.get('commercial_angle')!r}")
    print(f"  buyer_hook: {(k.get('buyer_hook') or '')[:160]}")
    print(f"  best_design_angle: {(k.get('best_design_angle') or '')[:160]}")
    print(f"  scores: demand={k.get('demand_score')} momentum={k.get('momentum_score')} comp={k.get('competition_score')} opp={k.get('opportunity_score')} branch_sell={k.get('branch_sellability_score')} explor={k.get('exploratory_flag')}")
    print()
