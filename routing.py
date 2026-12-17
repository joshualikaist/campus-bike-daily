"""Campus graph routing. Every edge carries its actual geometry and travel mode."""
import math
from heapq import heappop, heappush
from collections import defaultdict
from bike import validate, run, estimate, compare


def assemble(start,end,offset,links):
    points=[links[0][4][0]]
    kinds=[]
    ways=[]
    for _,_,kind,way,pts in links:
        points.extend(pts[1:])
        kinds.extend([kind]*(len(pts)-1))
        if not ways or way!=ways[-1]:
            ways.append(way)
    return dict(a=start,b=end,offset=offset,points=points,kinds=kinds,ways=ways)

def search(school,start,end,p,policy,objective,blocked=None):
    """Keep earliest arrival at each junction, carrying SOC and hill state."""
    u,da=school["stops"][start]
    v,db=school["stops"][end]
    adjacency=defaultdict(list)
    for edge in school["edges"]:
        if blocked and (edge[0],edge[1]) in blocked:
            continue
        kind=edge[2]
        if kind=="experiment" and objective!="trial":
            continue
        if objective=="ride" and kind!="ride":
            continue
        adjacency[edge[0]].append(edge)
    parent={}
    costs={u:0}
    queue=[(0,u,p["battery"]*p["charge"]/100,False)]
    while queue:
        cost,node,charge,active=heappop(queue)
        if cost!=costs[node]:
            continue
        if node==v:
            links=[]
            while node!=u:
                edge=parent[node]
                links.append(edge)
                node=edge[0]
            route=assemble(start,end,[da,db],links[::-1])
            if objective=="ride":
                route["keys"]=[(x[0],x[1]) for x in links[::-1] for _ in x[4][1:]]
            return route
        for edge in adjacency[node]:
            _,target,kind,_,pts=edge
            if costs.get(target,math.inf)<=cost:
                continue
            state=estimate(pts,p,policy,[kind]*(len(pts)-1),battery=charge,active=active)
            new=cost+state["time"]
            if new<costs.get(target,math.inf):
                parent[target]=edge
                costs[target]=new
                heappush(queue,(new,target,state["remaining"],state["active"]))
    return None


def plan(school,start,end,values,policy="ANN",objective="fast"):
    if policy not in ("ANN","HILL","OFF","ALL") or start==end:
        raise ValueError("경로 또는 모드를 확인하세요")
    p=validate(values)
    short=next(r for r in school["routes"] if (r["a"],r["b"])==(start,end))
    options={"short":short}
    for key in ("fast","ride"):
        path=search(school,start,end,p,policy,key)
        if key=="ride":
            # A legal riding edge may be too steep for the available wheel torque.
            blocked=set()
            for _ in range(5):
                if not path: break
                keys=path.pop("keys")
                replay=run(path["points"],p,policy,path["kinds"])
                if not replay["walk"]: break
                blocked.update(keys[row["i"]] for row in replay["rows"] if row["walking"])
                path=search(school,start,end,p,policy,key,blocked)
            else:
                path=None
        if path:
            options[key]=path
    if any(edge[2]=="experiment" for edge in school["edges"]):
        trial=search(school,start,end,p,policy,"trial")
        if trial and "experiment" in trial["kinds"]:
            options["trial"]=trial
    def stats(r):
        m=run(r["points"],p,policy,r["kinds"],detail=False)
        return {k:m[k] for k in ("distance","time","walk","ascent","energy")}
    totals={k:stats(r) for k,r in options.items()}
    # Never show a slower candidate if replay of a legal alternative wins.
    best=min((k for k in totals if k!="trial"),key=lambda k:(totals[k]["time"],totals[k]["distance"]))
    options["fast"],totals["fast"]=options[best],totals[best]
    chosen=objective if objective in options else "fast"
    route=options[chosen]
    sim=compare(route["points"],values,route["kinds"])
    presets=[]
    for watts,kmh in [(150,18),(250,25)]:
        config=dict(p,motor=watts,max_kmh=kmh)
        result=run(route["points"],config,policy,route["kinds"],detail=False)
        presets.append(dict(watts=watts,kmh=kmh,time=result["time"],
                            energy=result["energy"],avg=result["avg"],peak=result["peak"]))
    return dict(route=route,choices=totals,chosen=chosen,presets=presets,**sim)
