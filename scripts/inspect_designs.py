import urllib.request, json, textwrap, collections

def fetch(url):
    with urllib.request.urlopen(url) as r:
        return json.loads(r.read())

designs = fetch("http://localhost:3000/api/designs")
print(f"Total designs: {len(designs)}\n")

# Group by parent topic via keyword_id -> we'll fetch keywords to map
kws = fetch("http://localhost:3000/api/keywords")
kw_by_id = {k['id']: k for k in kws}

# Pull out a sample by topic
by_topic = collections.defaultdict(list)
for d in designs[:80]:
    kw = kw_by_id.get(d.get('keyword_id'))
    pt = (kw or {}).get('parent_topic') or '(unknown)'
    by_topic[pt].append(d)

shown = 0
for topic, ideas in by_topic.items():
    if shown >= 6:
        break
    print(f"=== TOPIC: {topic!r}  ({len(ideas)} designs in this topic) ===")
    # Show 4 ideas per topic
    for d in ideas[:5]:
        print(f"\n  #{d['id']} idea/slogan: {d.get('idea')!r}")
        print(f"     style: {d.get('style')!r}  layout: {(d.get('composition_layout') or '')!r}")
        print(f"     niche_branch: {d.get('niche_branch')!r}  branch_family: {d.get('branch_family')!r}  angle: {d.get('commercial_angle')!r}")
        print(f"     buyer_truth_used: {(d.get('buyer_truth_used') or '')[:160]!r}")
        print(f"     humor_mechanism: {d.get('humor_mechanism')!r}  purchase_reason: {(d.get('purchase_reason') or '')[:140]!r}")
        print(f"     critic_score: {d.get('critic_score')}  improved: {d.get('critic_improved_slogan')!r}")
        print(f"     scores: relat={d.get('relatability_score')} wear={d.get('wearability_score')} humor={d.get('humor_naturalness_score')} clarity={d.get('instant_clarity_score')} orig={d.get('originality_score')} saturated={d.get('is_saturated')}")
        print(f"     comp_summary: {(d.get('competition_summary') or '')[:200]!r}")
    shown += 1
    print()

# Slogan diversity check
print("\n=== SLOGAN OVERLAP CHECK ===")
all_slogans = [str(d.get('idea') or '').lower() for d in designs]
opening_words = collections.Counter()
for s in all_slogans:
    words = s.split()
    if words:
        opening_words[words[0]] += 1
print("Top 20 opening words across all designs:")
for w, c in opening_words.most_common(20):
    print(f"  {w!r}: {c}")

# Generic patterns
generic_count = collections.Counter()
patterns = ['live laugh', 'eat sleep', 'keep calm', 'powered by', 'fueled by', 'survived', 'official', 'certified', 'club', 'crew', 'life', 'era', 'vibes', 'professional ', 'world\'s best', 'queen', 'king', 'just a', 'main character', 'fur-ever', 'pawsome', 'iykyk', 'i can\'t', 'born to']
for s in all_slogans:
    for p in patterns:
        if p in s:
            generic_count[p] += 1
print("\nGeneric/AI-flavored patterns matched (out of {}):".format(len(all_slogans)))
for p, c in generic_count.most_common():
    print(f"  {p!r}: {c}")

# Critic was asked to flag is_saturated
sat_count = sum(1 for d in designs if d.get('is_saturated'))
critic_done = sum(1 for d in designs if d.get('critic_score') is not None)
print(f"\nDesigns with critic_score: {critic_done}/{len(designs)}, marked is_saturated: {sat_count}")

# Identical or near-identical slogans (slogan duplicates by topic)
dup = collections.Counter(all_slogans)
print("\nMost duplicated slogans:")
for s, c in dup.most_common(8):
    if c > 1:
        print(f"  {c}x  {s!r}")
