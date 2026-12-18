"""Reproduce the report's local computation timings and validation cases."""
import cProfile
import pstats
import platform
from time import perf_counter
from app import DATA, plan
from bike import run, validate


def main():
    campus = DATA["kaist"]
    args = (campus, *campus["places"][:2], {})
    print(platform.python_version(), platform.processor(), args[1:3])
    start = perf_counter()
    for _ in range(10):
        result = plan(*args)
    elapsed = perf_counter() - start
    print("10 calls and mean (s)", elapsed, elapsed / 10)
    print(result["choices"])
    for mode, m in result["modes"].items():
        print(mode, m["time"], m["energy"], m["balance_j"])
    profile = cProfile.Profile()
    profile.runcall(plan, *args)
    pstats.Stats(profile).strip_dirs().sort_stats("cumulative").print_stats(8)
    for step in (2, .5):
        case = run([[0,0,0],[80,0,0],[230,0,6],[340,0,2]], validate({}), "ANN", step=step)
        print("step, seconds, Wh", step, case["time"], case["energy"])


if __name__ == "__main__":
    main()
