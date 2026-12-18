"""Fixed course comparisons. Baseline is the measured output of the previous code."""
import csv
import json
from pathlib import Path
from bike import run, validate

ROOT = Path(__file__).resolve().parents[1]/"results"


def main():
    baseline=json.loads((ROOT/"baseline_kaist.json").read_text(encoding="utf8"))
    road=baseline["route"]
    with (ROOT/"engine_comparison.csv").open("w",encoding="utf-8-sig",newline="") as out:
        writer=csv.writer(out)
        writer.writerow(["engine","policy","motor_W","limit_kmh","step_m","distance_m",
                         "time_s","walk_m","mean_kmh","battery_Wh","pedal_kJ"])
        for policy,old in baseline["modes"].items():
            def write(engine,watts,speed,step,m):
                writer.writerow([engine,policy,watts,speed,step,*[round(x,4) for x in
                    [m["distance"],m["time"],m["walk"],3.6*m["distance"]/m["time"],m["energy"],m["work"]]]])
            write("steady_snapshot",150,18,"",old)
            for watts,speed in [(150,18),(250,18),(150,25),(250,25)]:
                params=validate(dict(motor=watts,max_kmh=speed))
                for step in [2,1,.5]:
                    result=run(road["points"],params,policy,road["kinds"],step=step)
                    write("dynamic",watts,speed,step,result)


if __name__=="__main__":
    main()
