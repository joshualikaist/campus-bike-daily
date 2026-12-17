"""Keep the path, wind, rider and temperature fixed across surface conditions."""
import unittest
from app import DATA, plan
from bike import compare


class SurfaceTest(unittest.TestCase):
    def test_same_path(self):
        school = DATA["kaist"]
        path = plan(school, *school["places"][:2], {})["route"]
        times = []
        for label,params,limit in [("dry",{},25),("rain",{"rain":1},14.4),
                                   ("slick",{"rain":1,"slick":1},10.8)]:
            m=compare(path["points"],params,path["kinds"])["modes"]["ANN"]
            times.append(m["time"])
            self.assertLessEqual(max(r["speed"] for r in m["rows"]),limit+1e-7)
            if __name__=="__main__":
                print(f"{label}: {m['distance']:.1f} m, {m['time']:.1f} s, {m['energy']:.2f} Wh")
        self.assertLess(times[0],times[1])
        self.assertLess(times[1],times[2])


if __name__=="__main__":
    unittest.main()
