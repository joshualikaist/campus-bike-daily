"""Reduce the Korean Geofabrik PBF to Daejeon ways for offline processing."""
import json
import sys
import osmium

def extract(source, target):
    ways = (osmium.FileProcessor(source, osmium.osm.WAY | osmium.osm.NODE)
            .with_locations("sparse_mem_array")
            .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
            .with_filter(osmium.filter.KeyFilter("highway", "building", "amenity", "landuse", "natural", "leisure")))
    with open(target, "w", encoding="utf8") as out:
        for w in ways:
            n = w.nodes[0]
            if 127.28 < n.lon < 127.44 and 36.30 < n.lat < 36.395:
                tags = dict(w.tags)
                coords = [(p.ref, p.lon, p.lat) for p in w.nodes]
                if tags.get("amenity") == "university":
                    print(w.id, tags.get("name"),len(coords),n.lon,n.lat)
                print(json.dumps([w.id, tags, coords], ensure_ascii=False), file=out)

if __name__ == "__main__":
    extract(*sys.argv[1:])
