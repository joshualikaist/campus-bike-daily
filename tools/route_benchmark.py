"""Validate route objectives on all ordered campus pairs, independently of the UI."""
import csv
from pathlib import Path
from time import perf_counter
from app import DATA, plan


def main():
    started=perf_counter()
    count=0
    with (Path(__file__).resolve().parents[1]/"results/route_comparison.csv").open("w",encoding="utf-8-sig",newline="") as f:
        out=csv.writer(f)
        out.writerow(["학교","출발","도착","기준","거리_m","예상_s","하차_m","상승_m","배터리_Wh"])
        for school in DATA.values():
            for r in school["routes"]:
                data=plan(school,r["a"],r["b"],{})
                candidates=data["choices"]
                assert data["chosen"]=="fast" and "experiment" not in data["route"]["kinds"]
                assert abs(data["modes"]["ANN"]["time"]-candidates["fast"]["time"])<.0001
                for mode in ("fast","short","ride"):
                    if mode=="ride" and mode not in candidates:
                        out.writerow([school["name"],r["a"],r["b"],"ride_unavailable","","","","",""])
                        continue
                    c=candidates[mode]
                    assert candidates["short"]["distance"]<=c["distance"]+1e-5
                    assert candidates["fast"]["time"]<=c["time"]+1e-5
                    if mode=="ride":
                        assert c["walk"]==0
                    out.writerow([school["name"],r["a"],r["b"],mode,
                                  *(round(c[x],3) for x in ("distance","time","walk","ascent","energy"))])
                count+=1
    print(f"{count} route pairs in {perf_counter()-started:.2f}s")


if __name__=="__main__":
    main()
