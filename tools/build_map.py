"""Build offline data from extract.py JSONL and the N36 E127 GLO-30 tile."""
import json, sys, math
from pathlib import Path
import rasterio
import networkx as nx
import numpy as np
from shapely.geometry import Polygon, Point, LineString

SCHOOLS = {
 "kaist":(73679850,"KAIST",[(78058753,223633355),(49931903,78058758),(78058751,78058765)]),
 "cnu":(62102265,"충남대학교",[(461918242,461918243),(471329904,94501295),(461918246,595714147)]),
 "hanbat":(74273291,"국립한밭대학교",[(469893526,469893521),(469893537,469892805),(469893535,469893525)]),
 "hannam":(79507889,"한남대학교",[(469843116,584744501),(584749013,607138011),(607138026,607138036)]),
 "pcu":(225517479,"배재대학교",[(225712488,225712480),(225712491,225712483),(225712478,225518731)])}

EXTRA = {
 "kaist":[49931915,78058759,78058725,78058770],
 "cnu":[461918244,471329913,469078473,471329305],
 "hanbat":[469892824,469893532,1518320475,469893529],
 "hannam":[607138016,584751565,607138031,584747163],
 "pcu":[225712485,225712486,225712490,225712484]}

def street_layer(ways, area, xy, limit, roads):
    """Clip visual streets independently of bicycle access and routing direction."""
    clip = area.buffer(.00024)
    west,south,east,north = clip.bounds
    out = []
    for tags, nodes in ways.values():
        road=tags.get("highway")
        if not road or len(nodes)<2 or tags.get("area")=="yes" or road in (
            "construction","proposed","abandoned","platform","corridor","elevator"):
            continue
        if tags.get("indoor")=="yes" or tags.get("tunnel")=="yes":
            continue
        if not any(west-.003<=x<=east+.003 and south-.003<=y<=north+.003 for _,x,y in nodes):
            continue
        if road=="steps": kind,width="steps",2.0
        elif tags.get("footway")=="crossing" or tags.get("cycleway")=="crossing": kind,width="crossing",3.2
        elif road in ("footway","path","pedestrian","bridleway"): kind,width="path",2.0
        elif road=="cycleway": kind,width="cycle",2.6
        elif road in ("service","track","living_street"): kind,width="lane",4.4
        else: kind,width="street",6.4
        try:
            width=float(tags.get("width","").removesuffix("m"))
        except ValueError:
            if kind=="street" and tags.get("lanes","").isdigit():
                width=3.2*int(tags["lanes"])
        width=round(max(1.4,min(14,width)),1)
        shape=LineString([q[1:] for q in nodes]).intersection(clip)
        for part in getattr(shape,"geoms",[shape]):
            if part.is_empty or part.geom_type!="LineString": continue
            pts=[xy((None,x,y)) for x,y in part.coords]
            if max(abs(c) for p in pts for c in p)<limit:
                out.append([kind,width,pts])
    seen={tuple(sorted((a,b))) for _,_,pts in out for a,b in zip(pts,pts[1:])}
    for a,b in roads:
        if tuple(sorted((a,b))) not in seen:
            out.append(["lane",4.4,[a,b]])
    return out

def build(key, config, ways, dem):
    boundary,name,pairs=config
    area=Polygon([q[1:] for q in ways[boundary][1]]).buffer(0)
    lon,lat=area.envelope.centroid.coords[0]
    mx=111320*math.cos(math.radians(lat))
    def xy(q):
        return round((q[1]-lon)*mx,2),round((q[2]-lat)*110970,2)
    size=math.ceil(max(area.bounds[2]-lon, (area.bounds[3]-lat)*110970/mx)*mx/20)+3
    axis=np.arange(-size,size+1)*20
    grid=np.array([v[0] for v in dem.sample([(lon+x/mx,lat+y/110970) for y in axis for x in axis])]).reshape(len(axis),-1)
    assert grid.min()>0
    # One short smoothing pass to suppress individual roof/tree-height spikes.
    pad=np.pad(grid,1,mode="edge")
    grid=sum(pad[i:i+len(axis),j:j+len(axis)]*a*b for i,a in enumerate([1,2,1]) for j,b in enumerate([1,2,1]))/16
    grid=grid.round(2).astype(float)
    def z(x,y):
        u,v=x/20+size,y/20+size
        i,j=int(u),int(v)
        return round(float(sum(grid[j+b,i+a]*abs(1-a-u+i)*abs(1-b-v+j) for a in range(2) for b in range(2))),2)
    inside=area.buffer(.00003)
    roads=[]
    buildings=[]
    features=[]
    parks=[]
    graph=nx.DiGraph()
    main=nx.DiGraph()
    for wid,(tags,nodes) in ways.items():
        if abs(nodes[0][1]-lon)>.022 or abs(nodes[0][2]-lat)>.02: continue
        surface=tags.get("natural") or tags.get("landuse") or tags.get("leisure")
        if surface in ("water","wood","forest","grass","pitch","park") and len(nodes)>=4 and nodes[0]==nodes[-1]:
            poly=Polygon(list(map(xy,nodes))).buffer(0)
            if area.contains(Point(nodes[0][1:])) and poly.geom_type=="Polygon" and poly.area>120 and max(map(abs,poly.bounds))<size*20-1:
                parks.append([surface,list(poly.simplify(1).exterior.coords)])
        if "building" in tags and area.contains(Point(nodes[0][1:])) and len(nodes)>=4:
            poly=Polygon(list(map(xy,nodes))).buffer(0)
            if poly.area>55 and poly.geom_type=="Polygon":
                levels=tags.get("building:levels","")
                features.append([tags.get("name",""),int(levels) if levels.isdecimal() else 0])
                buildings.append(list(poly.simplify(1).exterior.coords))
        highway=tags.get("highway")
        bike=tags.get("bicycle")
        access=tags.get("access")
        if access in ("private","no") or tags.get("area")=="yes": continue
        street=highway in ("service","residential","unclassified","tertiary","living_street","cycleway","road")
        shared=highway in ("footway","path","pedestrian","track")
        if not (street or shared): continue
        crossing=tags.get("footway")=="crossing" or tags.get("cycleway")=="crossing"
        allowed=bike in ("designated","yes","permissive","official")
        if wid==1524928894 and key=="kaist":
            kind="experiment"
        elif bike in ("no","private","use_sidepath"): continue
        elif bike=="dismount" or (crossing and not allowed):
            kind="crossing" if crossing else "walk"
        elif shared and not allowed:
            if tags.get("footway")!="sidewalk": continue
            kind="walk"
        else: kind="ride"
        if kind in ("walk","crossing") and tags.get("foot") in ("no","private"): continue
        direction=tags.get("oneway:bicycle",tags.get("oneway"))
        for n,m in zip(nodes,nodes[1:]):
            if not all(inside.contains(Point(q[1:])) for q in (n,m)): continue
            a,b=xy(n),xy(m)
            d=math.dist(a,b)
            if d<.01: continue
            if kind!="experiment": roads.append((a,b))
            for u,v,blocked in [(a,b,("-1",)),(b,a,("yes","1","true"))]:
                if direction in blocked: continue
                if street and kind=="ride": main.add_edge(u,v)
                if graph.has_edge(u,v) and graph[u][v]["kind"]=="ride": continue
                graph.add_edge(u,v,kind=kind,way=wid)
    comp=max(nx.strongly_connected_components(main),key=len)
    print(name,len(graph),len(comp),len(buildings))
    def snap(wid):
        t,coords=ways[wid]
        p=Polygon(list(map(xy,coords))).centroid
        q=min(comp,key=lambda v:math.dist(v,p.coords[0]))
        label=t["name"].replace("김병호·김삼열 IT융합 빌딩 (N1)","N1").replace(name+" ","").replace("류근철 ","")
        return label,q,round(p.distance(Point(q)))
    ids=[w for pair in pairs for w in pair]+EXTRA[key]
    places={w:snap(w) for w in ids}
    assert len({q for _,q,_ in places.values()})==10
    nodes=list(graph)
    ix={q:i for i,q in enumerate(nodes)}
    edges=[]
    paths=nx.DiGraph()
    for u,v,info in graph.edges(data=True):
        pts=[[round(x,3),round(y,3),z(x,y)] for x,y in LineString([u,v]).segmentize(12).coords]
        distance=sum(math.dist(a,b) for a,b in zip(pts,pts[1:]))
        edges.append([ix[u],ix[v],info["kind"],info["way"],pts])
        if info["kind"]!="experiment":
            paths.add_edge(ix[u],ix[v],weight=distance,index=len(edges)-1)
    stops={label:[ix[q],offset] for label,q,offset in places.values()}
    routes=[]
    from routing import assemble
    for a,(u,da) in stops.items():
        for b,(v,db) in stops.items():
            if a==b: continue
            path=nx.shortest_path(paths,u,v,weight="weight")
            links=[edges[paths[i][j]["index"]] for i,j in zip(path,path[1:])]
            routes.append(assemble(a,b,[da,db],links))
    return dict(streets=street_layer(ways,area,xy,size*20,roads),edges=edges,stops=stops,places=[label for label,_,_ in places.values()],name=name,origin=[lon,lat],mx=mx,grid=grid.tolist(),roads=roads,
        buildings=buildings,features=features,parks=parks,boundary=list(map(xy,ways[boundary][1])),routes=routes)

if __name__=="__main__":
    ways={i:(tags,nodes) for i,tags,nodes in map(json.loads,open(sys.argv[1],encoding="utf8"))}
    with rasterio.open(sys.argv[2]) as dem:
        result={k:build(k,c,ways,dem) for k,c in SCHOOLS.items()}
    (Path(__file__).resolve().parents[1]/"campuses.json").write_text(json.dumps(result,ensure_ascii=False,separators=(",",":")),encoding="utf8")
