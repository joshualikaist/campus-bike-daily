"""Generate 5 x 90 x 4 shortest-distance simulation results with the app defaults."""
import csv
from pathlib import Path
from time import perf_counter
from app import DATA, DEFAULT, compare

def benchmark():
    start = perf_counter()
    with (Path(__file__).resolve().parents[1]/"results/benchmark.csv").open("w",encoding="utf-8-sig",newline="") as file:
        out = csv.writer(file)
        out.writerow(["학교","출발","도착","보조","거리_m","누적상승_m","시간_s","배터리_Wh","페달_kJ","최대절대경사_pct","최저페달_rpm","하차_m","출발접근제외_m","도착접근제외_m"])
        for school in DATA.values():
            for route in school["routes"]:
                modes = compare(route["points"],{},route["kinds"])["modes"]
                for key, m in modes.items():
                    rows=m["rows"]
                    out.writerow([school["name"],route["a"],route["b"],key,
                                  *[round(m[k],3) for k in ("distance","ascent","time","energy","work")],
                                  round(max(abs(r["grade"]) for r in rows),2),
                                  round(min((r["rpm"] for r in rows if r["rpm"]>0),default=0),1),
                                  round(m["walk"],2),*route["offset"]])
    print(f"1800 simulations and CSV export in {perf_counter()-start:.3f} s")

if __name__=="__main__":
    benchmark()
