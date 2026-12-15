"""Serial checks for origins. Reads installed source packs. No connection to a world."""
import argparse
import os
import sys
from pathlib import Path
from combat_limits import limit_windows, node_run
from party_progression import preflight


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--levels", type=int, nargs="+", choices=range(1, 21),
                        help="Exercise these levels in the class and race matrix")
    parser.add_argument("--rounds", type=int, default=3, choices=range(0, 101), metavar="0..100",
                        help="Maximum rounds per fight, 0 only builds and reloads")
    parser.add_argument("--main-packs", type=Path, metavar="PATH",
                        help="Check Main sources and replay encounters from temporary copies of a world's packs")
    parser.add_argument("--feats", action="store_true", help="Build a legal example for every available Rebreya feat")
    parser.add_argument("--variants", action="store_true", help="Exercise each individual nested choice")
    parser.add_argument("--consumables", action="store_true", help="Build every spell gem and spellwrought tattoo")
    parser.add_argument("--encounters", action="store_true", help="Mixed parties on the SRD maps and five versus five")
    parser.add_argument("--benchmark", action="store_true", help="Time the default SRD workflow and hash its outcomes")
    parser.add_argument("--json", action="store_true", help="Print the full catalogue with evidence paths")
    args = parser.parse_args()
    folder = args.main_packs.resolve() if args.main_packs is not None else None
    os.chdir(Path(__file__).resolve().parents[1])
    os.environ.update(UV_THREADPOOL_SIZE="1", OMP_NUM_THREADS="1", OPENBLAS_NUM_THREADS="1")
    check = preflight(limit_windows) if os.name == "nt" else lambda: None

    def run(tool, *values):
        preflight(check)
        # Several variants can trigger a short-lived optimizing compiler spike.
        # Keep the verification tree within the same job cap as normal tests.
        flags = ["--no-opt"] if tool == "variants" else []
        result = node_run([*flags, f"tools/origin-{tool}.mjs", *map(str, values)],
                          capture_output=True, encoding="utf-8", errors="replace")
        if result.stdout:
            print(result.stdout.rstrip(), flush=True)
        if result.stderr:
            print(result.stderr.rstrip(), file=sys.stderr, flush=True)
        if result.returncode:
            raise SystemExit(result.returncode)

    run("audit", *(["--json"] if args.json else []))
    if folder is not None:
        run("packs", folder, args.rounds)
    if args.benchmark:
        run("benchmark")
    if args.feats:
        run("builds", args.rounds)
    if args.variants:
        for source in ("dndsu", "rebreya", "minor", "general", "major", "multiclass", "racial"):
            run("variants", args.rounds, "@" + source)
    if args.consumables:
        for kind in ("gem", "tattoo"):
            run("consumables", args.rounds, kind)
    if args.encounters:
        for group in ("goblins", "medium"):
            run("encounters", group)
    for level in dict.fromkeys(args.levels or []):
        run("trials", level, args.rounds)


if __name__ == "__main__":
    main()
