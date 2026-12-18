import unittest
import math
from app import DATA, compare, plan
from bike import validate, fit, run, motor_force, RADIUS
from tools.assist_demo import simulate


class BikeTests(unittest.TestCase):
    def test_fit(self):
        self.assertAlmostEqual(fit(validate({}))["height"],715.23)
        self.assertGreater(fit(validate(dict(arm=70)))["span"],fit(validate({}))["span"])
        with self.assertRaises(ValueError):
            validate(dict(height=0))

    def test_benchmark(self):
        speed,time,power,energy=simulate(.05,150)
        self.assertAlmostEqual(speed,15.76,2)
        self.assertAlmostEqual(energy,2.38,2)

    def test_battery_depletion(self):
        r=run([[0,0,0],[200,0,16]],validate(dict(charge=.1)),"HILL")
        self.assertAlmostEqual(r["energy"],.36)
        self.assertGreater(r["rows"][0]["motor"],0)
        self.assertEqual(r["rows"][-1]["limit"],0)
        self.assertEqual(r["rows"][-1]["motor"],0)
        self.assertAlmostEqual(r["distance"],math.hypot(200,16))

    def test_downhill(self):
        r=run([[0,0,16],[200,0,0]],validate({}),"HILL")
        self.assertAlmostEqual(r["energy"],0)
        self.assertIn("COAST",[x["gear"] for x in r["rows"]])
        self.assertGreater(r["brake_kj"],0)

    def test_corner_braking(self):
        corner=[[0,0,0],[0,10,0],[0,20,0],[10,20,0],[20,20,0]]
        dry,wet,slick=[run(corner,validate(p),"ALL") for p in
                       ({},{"rain":1},{"rain":1,"slick":1})]
        self.assertLess(dry["time"],wet["time"])
        self.assertLess(wet["time"],slick["time"])
        for m in [dry,wet,slick]:
            self.assertAlmostEqual(m["distance"],40)
            corner_index=next(j for j,r in enumerate(m["rows"]) if r["i"]==2)
            speeds=[r["speed"] for r in m["rows"]]
            self.assertLess(speeds[corner_index],speeds[corner_index-1])
            self.assertLess(speeds[corner_index],speeds[corner_index+1])
        self.assertLessEqual(max(x["speed"] for x in slick["rows"]),10.8)

    def test_weather(self):
        points=[[0,0,0],[0,100,3]]
        def ride(**kw):
            return run(points,validate(kw),"ANN")
        self.assertGreater(ride(wind=5)["energy"],ride(wind=5,direction=180)["energy"])
        self.assertLessEqual(ride(rain=1)["rows"][0]["speed"],14.4)
        self.assertEqual(ride(charge=0)["energy"],0)
        self.assertGreater(ride(charge=100)["rows"][25]["limit"],ride(charge=10)["rows"][25]["limit"])

    def test_model(self):
        from bike import MODEL
        metrics=MODEL["stats"]
        self.assertLess(metrics["mae"],.04)
        self.assertLess(metrics["mae"],metrics["baseline"])

    def test_kaist_detour(self):
        school=DATA["kaist"]
        result=plan(school,*school["places"][:2],{})
        options=result["choices"]
        self.assertLess(options["short"]["distance"],1100)
        self.assertLess(options["fast"]["time"],options["ride"]["time"])
        self.assertLess(options["fast"]["time"],options["short"]["time"])
        self.assertLess(options["short"]["distance"],options["fast"]["distance"])
        self.assertEqual(options["ride"]["walk"],0)
        self.assertNotIn(1524928894,result["route"]["ways"])
        self.assertIn("crossing",result["route"]["kinds"])
        self.assertAlmostEqual(result["modes"]["ANN"]["time"],options["fast"]["time"])
        trial=plan(school,*school["places"][:2],{},objective="trial")
        self.assertIn(1524928894,trial["route"]["ways"])
        self.assertGreater(options["trial"]["ascent"],0)

    def test_torque_limited_reroute(self):
        school=DATA["cnu"]
        answer=plan(school,school["places"][0],school["places"][4],{},objective="ride")
        self.assertGreater(answer["choices"]["short"]["walk"],0)
        self.assertEqual(answer["chosen"],"ride")
        self.assertEqual(answer["modes"]["ANN"]["walk"],0)
        self.assertGreater(answer["choices"]["ride"]["distance"],answer["choices"]["short"]["distance"])

    def test_crossing(self):
        road=[[0,0,0],[0,10,0],[0,100,9]]
        m=run(road,validate({}),"ALL",["crossing","ride"])
        self.assertAlmostEqual(m["walk"],10)
        self.assertAlmostEqual(m["walk_time"],10.8)
        self.assertEqual(m["rows"][0]["motor"],0)
        self.assertGreater(max(r["motor"] for r in m["rows"] if r["i"]==1),0)

    def test_inertia_and_work(self):
        p=validate({})
        m=run([[0,0,0],[80,0,0],[110,0,3]],p,"OFF")
        hill=next(r for r in m["rows"] if r["i"]==1)
        self.assertGreater(hill["speed"],15)
        self.assertLess(hill["accel"],0)
        for r,n in zip(m["rows"],m["rows"][1:]):
            self.assertEqual(r["end_speed"],n["speed"])
            self.assertAlmostEqual(n["d"]-r["d"],(n["t"]-r["t"])*(r["speed"]+r["end_speed"])/7.2)
        self.assertLess(abs(m["balance_j"]),.001)

    def test_motor_curve_and_personal_effort(self):
        self.assertAlmostEqual(motor_force(0,250,45)*RADIUS,45)
        self.assertAlmostEqual(motor_force(250*2.168/60,250,45),0)
        self.assertAlmostEqual(motor_force(4,250,45)*4,250)
        path=[[0,0,0],[1000,0,30]]
        r=run(path,validate({}),"OFF")
        self.assertLess(r["min_reserve"],20)
        self.assertLess(r["rows"][-10]["human"],r["rows"][12]["human"])
        self.assertLess(r["time"],run(path,validate({"watts":75}),"OFF")["time"])

    def test_convergence(self):
        pts=[[0,0,0],[80,0,0],[230,0,6],[340,0,2]]
        a,b=(run(pts,validate({}),"ANN",step=h) for h in (2,.5))
        self.assertLess(abs(a["time"]/b["time"]-1),.02)
        self.assertLess(abs(a["energy"]/b["energy"]-1),.05)

    def test_every_route(self):
        self.assertEqual(len(DATA),5)
        for school in DATA.values():
            self.assertEqual(len(school["routes"]),90)
            self.assertEqual(len(set(school["places"])),10)
            routes={(r["a"],r["b"]):r for r in school["routes"]}
            self.assertEqual(len(routes),90)
            for i,route in enumerate(school["routes"]):
                pts=route["points"]
                opposite=routes[route["b"],route["a"]]["points"]
                self.assertEqual(pts[0],opposite[-1])
                length=sum(math.dist(a,b) for a,b in zip(pts,pts[1:]))
                self.assertNotIn("experiment",route["kinds"])
                self.assertEqual(len(pts)-1,len(route["kinds"]))
                modes=compare(pts,{},route["kinds"])["modes"]
                self.assertEqual(modes["OFF"]["energy"],0)
                self.assertLessEqual(modes["ALL"]["time"],modes["HILL"]["time"]+1e-6)
                for m in modes.values():
                    self.assertAlmostEqual(length,m["distance"])
                    self.assertLess(abs(m["balance_j"]),.001)
                    self.assertEqual(m["rows"][0]["speed"],0)
                    self.assertEqual(m["rows"][-1]["end_speed"],0)
                    for r in m["rows"]:
                        self.assertTrue(0<=r["motor"]<=250.000001 and 0<=r["human"]<=120.00001)
                        self.assertTrue(0<=r["speed"]<=25.000001)
                        self.assertGreaterEqual(r["wh"],0)
                        if r["grade"]<0:
                            self.assertEqual(r["motor"],0)
