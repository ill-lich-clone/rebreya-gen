"""Recompute study counts directly from stored events. No Node imports, live packs or world."""
from collections import Counter, defaultdict
import argparse
import gzip
from hashlib import sha256
import json
from math import isclose, sqrt
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
ACTORS = ("fighter", "rogue", "cleric", "ranger", "wizard")
CODES = "PETNB"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_bytes())


def digest(value):
    return sha256(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def runtime_hash(node):
    h = sha256(node.encode())
    scripts = ROOT / "scripts"
    for file in sorted(scripts.rglob("*.mjs"), key=lambda p: p.relative_to(scripts).as_posix()):
        h.update(file.relative_to(scripts).as_posix().encode())
        h.update(file.read_bytes())
    for suffix in ("", "-observer", "-runs"):
        h.update((ROOT / "tools" / ("party-progression" + suffix + ".mjs")).read_bytes())
    return h.hexdigest()


def previous(archive, key, raw, count):
    values = {}
    with ZipFile(archive) as z:
        require(json.loads(z.read(key + ".json")) == raw, "Control scene changed")
        for line in z.open("runs/" + key + ".ndjson"):
            block = json.loads(line)
            row = block["rows"][5]
            for offset, pair in enumerate(zip(row["outcomes"], row["lengths"], strict=True)):
                i = block["start"] + offset
                require(i not in values, "Duplicate control index")
                if i < count:
                    values[i] = pair
    require(len(values) == count, "Missing 5/5 controls")
    return [values[i] for i in range(count)]


def verify_pair(report, a, b, primary):
    p = report["paired"]
    n = len(a)
    differences = [(x[0] == "P") - (y[0] == "P") for x, y in zip(a, b, strict=True)]
    require((p["n"], p["gain"], p["loss"]) ==
            (n, differences.count(1), differences.count(-1)), "Incorrect paired counts")
    delta = sum(differences) / n
    require(isclose(p["delta"], delta), "Incorrect rate change")
    if primary and sum(map(abs, differences)) >= 40:
        error = 3.15 * sqrt(sum((x - delta) ** 2 for x in differences) / n / (n - 1))
        lo, hi = p["interval"]
        require(isclose(lo, max(-1, delta-error), abs_tol=1e-9) and
                isclose(hi, min(1, delta+error), abs_tol=1e-9), "Incorrect interval")
    else:
        require(p["interval"] is None, "Unjustified precision")
    for sample, side in [(a, "before"), (b, "after")]:
        check_counts(report[side], sample)
    for example in report["examples"].values():
        index = example["index"]
        require(0 <= index < n and (example["full"], example["rounds"][0]) == a[index] and
                (example["other"], example["rounds"][1]) == b[index], "Bad replay reference")


def check_counts(report, records):
    stats = Counter(code for code, _ in records)
    require(report["counts"] == {key: stats[key] for key in CODES} and
            report["rounds"] == sum(n for _, n in records), "Inaccurate battle totals")


def observed(game, raw, key):
    code, rounds = game["outcome"], game["rounds"]
    require(code in set(CODES) and 1 <= rounds <= raw["options"]["maxRounds"], "Bad outcome")
    require(code != "T" or rounds == raw["options"]["maxRounds"], "Premature stop")
    spent = defaultdict(Counter)
    uses = Counter()
    for event in game["events"]:
        turn, actor, kind = event[:3]
        require(1 <= turn <= rounds, "Event outside battle")
        if not actor or not actor.endswith("-0") or actor[:-2] not in ACTORS:
            continue
        if kind in {"pay", "rider", "pool"}:
            uses[(actor[:-2], event[3])] += 1
        if kind == "pay" and event[5]:
            spent[actor[:-2]][event[5]] += 1
    seen = set()
    for hero, _, _, _, _, _, resources, actions in game["party"]:
        if hero not in ACTORS:
            continue
        require(hero not in seen, "Duplicate hero")
        seen.add(hero)
        for tier in range(1, 10):
            require(spent[hero][tier] == resources.get(f"Ячейка {tier} ур.", 0),
                    f"{key}: slot payment mismatch for {hero}, tier {tier}")
        if key in ("open", "goblins"):
            for name, ident in [("Bless", "bless"), ("Healing Word", "healing-word"),
                                ("Second Wind", "second-wind"), ("Magic Missile", "magic-missile")]:
                require(actions.get(name, 0) == uses[(hero, ident)], "Action use disagrees with observer")
    require(seen == set(ACTORS), "Missing hero")
    return (code, rounds), uses

def verify(folder, key, archive=None, allow_changes=False):
    raw = read(folder / "inputs" / (key + ".json"))
    report = read(folder / (key + ".report.json"))
    identity = read(folder / "runtime.json")
    require(report["sha"] == digest(raw) and raw["options"]["seed"] == report["seed"], "Input changed")
    require(raw["options"]["enemyTacticalIntelligence"] == 5 and raw["options"]["maxRounds"] == 10 and
            not raw["options"]["useDeathSaves"], "Not the planned settings")
    require([t["id"] for t in raw["combatants"] if t["hero"]] == list(ACTORS), "Changed roster")
    require(all(t["srd"]["classes"] == {t["id"]: report["level"]} for t in raw["combatants"] if t["hero"]),
            "Wrong actor level")
    require(all(report[k] == v for k, v in identity.items()), "Mixed builds")
    jobs = [j for j in read(folder / "jobs.json") if j["preset"] == key]
    controls, matches, records = defaultdict(list), defaultdict(list), defaultdict(list)
    replacements, activations, outcome_keys = defaultdict(Counter), defaultdict(list), set()
    regular = defaultdict(Counter)
    paths = set()
    runtime = None
    total = 0
    for job in jobs:
        iq, start = job["iq"], job["start"]
        labels = [(iq, o["id"], o["key"]) for o in job["omit"]]
        require(len(controls[iq]) == start and 0 <= iq <= 10, "Missing or duplicate range")
        for k in range(start, start + job["count"], job["step"]):
            path = folder / "runs" / key / ("iq" + str(iq)) / (str(k) + ".json.gz")
            require(path not in paths, "Overlapping index")
            paths.add(path)
            data = json.loads(gzip.decompress(path.read_bytes()))
            expected = data.pop("checksum")
            require(digest(data) == expected, f"Corrupt block {path}")
            m = data["meta"]
            if runtime is None:
                runtime = runtime_hash(m["node"])
            require(m["runtime"] == runtime and all(m[f] == v for f, v in identity.items()) and
                    m["preset"] == report["sha"] and m["seed"] == report["seed"] and
                    m["iq"] == iq and m["enemy"] == 5 and m["omit"] == job["omit"] and
                    data["start"] == len(controls[iq]) == k and len(data["rows"]) == job["step"],
                    f"Wrong provenance {path}")
            for group in data["rows"]:
                total += len(group)
                full = group[0]
                result, uses = observed(full, raw, key)
                controls[iq].append(result)
                regular[iq].update(uses)
                for label, second in zip(labels, group[1:], strict=True):
                    _, hero, what = label
                    after, other = observed(second, raw, key)
                    require(other[(hero, what)] == 0, "Omission failed")
                    activations[label].append(uses[(hero, what)])
                    matches[label].append(after)
                    records[label].append(result)
                    for a, b in zip(full["events"], second["events"]):
                        if a == b:
                            continue
                        if a[1:4] == [hero + "-0", "pay", what] and a[:3] == b[:3] and a[4] == b[4] and a[3] != b[3]:
                            replacements[label][b[3]] += 1
                        break
    require(set((folder / "runs" / key).glob("*/*.json.gz")) == paths, "Unexpected extra file")
    n = 2000 if report["level"] == 1 else 100
    require(total == report["total"] and len(controls) == 11 and len(report["regular"]) == 11, "Incomplete data")
    for iq, summary in enumerate(report["regular"]):
        require(len(controls[iq]) == n == summary["n"], "Unexpected count")
        check_counts(summary, controls[iq])
        require({a+"/"+b: count for (a, b), count in regular[iq].items()} == summary["uses"],
                f"Usage mismatch {key}/{iq}")
    for row in report["changes"]:
        outcome_keys.add((row["from"], row["to"]))
        verify_pair(row, controls[row["to"]], controls[row["from"]], n == 2000)
    require(outcome_keys == {(i, i+1) for i in range(10)} | {(0, 10), (1, 10), (5, 10)}, "Bad IQ pairs")
    for row in report["removed"]:
        label = row["iq"], row["id"], row["key"]
        act = activations.pop(label)
        require(len(act) == (500 if n == 2000 else 100) and row["uses"] == sum(act) and
                row["used"] == sum(x > 0 for x in act) and row["replacements"] == dict(replacements[label]),
                f"Bad omission counts for {key}/{label}")
        verify_pair(row, records[label], matches[label], n == 2000 and row["iq"] in (1, 5, 10))
    require(not activations, "Missing ability pair")
    changed = None
    if archive and key in ("open", "goblins"):
        baseline = previous(archive, key, raw, n)
        changed = sum(x != y for x, y in zip(baseline, controls[5], strict=True))
        require(allow_changes or not changed, "Control did not reproduce")
    return {"key": key, "total": total, "blocks": len(paths), "pairs": len(matches),
            "controlN": n if changed is not None else 0, "changedControls": changed}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--archive", type=Path)
    parser.add_argument("--allow-changes", action="store_true")
    parser.add_argument("--cases", nargs="+")
    args = parser.parse_args()
    from combat_limits import limit_windows
    check = limit_windows()
    names = args.cases or list(dict.fromkeys(j["preset"] for j in read(args.folder / "jobs.json")))
    for name in names:
        check()
        result = verify(args.folder, name, args.archive, args.allow_changes)
        (args.folder / (name + ".verified.json")).write_text(json.dumps(result) + "\n", "utf8")
        print(json.dumps(result), flush=True)


if __name__ == "__main__":
    main()
