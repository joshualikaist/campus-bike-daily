"""The visible road layer must include the full ordinary routing network."""
import math
import unittest
from app import DATA


def pair(a, b):
    return tuple(sorted((tuple(a[:2]), tuple(b[:2]))))


class StreetTest(unittest.TestCase):
    def test_display_coverage(self):
        for name, school in DATA.items():
            with self.subTest(school=name):
                limit = (len(school["grid"]) - 1) * 10
                visible = set()
                for kind, width, points in school["streets"]:
                    self.assertGreater(width, 0)
                    self.assertGreaterEqual(len(points), 2)
                    self.assertTrue(all(math.isfinite(x) and abs(x) < limit
                                        for p in points for x in p))
                    visible.update(pair(a, b) for a, b in zip(points, points[1:]))
                ordinary = {pair(a, b) for a, b in school["roads"]}
                self.assertTrue(ordinary <= visible)
                self.assertGreater(len(visible), len(ordinary))
                for _, _, kind, _, pts in school["edges"]:
                    if kind != "experiment":
                        self.assertIn(pair(pts[0], pts[-1]), visible)
                print(name, len(ordinary), len(visible))
