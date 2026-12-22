import unittest
from app import plan, weather
from risk import risk, recommend, sample, summarize, MILE


class Planner(unittest.TestCase):
    def test_boundaries(self):
        for index, values in enumerate([
            [24.99,25,34.99,35,44.99,45,54.99,55],
            [.099,.1,.249,.25,.499,.5,1,1.001],
            [.499,.5,.999,1,1.999,2,3,3.001]
        ]):
            for value, expected in zip(values,[0,1,1,2,2,3,3,4]):
                args = [0,0,0,0]
                args[index] = value
                self.assertEqual(risk(*args),expected,args)

    def test_load(self):
        for wind,load,level in [(35,40000,2),(35,40001,3),(45,30000,3),
                                (45,30001,4),(55,0,4),(34.9,50000,1)]:
            self.assertEqual(risk(wind,0,0,load),level)
        self.assertEqual(risk(35,1.2,0,42000),4)

    def test_eta(self):
        route = dict(geometry=dict(coordinates=[[0,0],[1,0],[2,0]]),
                     distance=25*MILE,duration=900,
                     legs=[dict(annotation=dict(distance=[5,20],duration=[500,400]))])
        pts = sample(route,10)['points']
        self.assertEqual([p['sec'] for p in pts],[0,600,800,900])
        self.assertEqual([p['mi'] for p in pts],[0,10,20,25])

    def test_units(self):
        h = dict(time=[0,3600],wind_speed_10m=[0,32.18688],
                 rain=[0,2],showers=[0,.54],snowfall=[0,2.54])
        for actual,expected in zip(weather(h,1800),[10,.1,1]):
            self.assertAlmostEqual(actual,expected)
        with self.assertRaises(ValueError):
            weather(h,3601)

    def test_weighted(self):
        r = dict(miles=28,points=[dict(mi=x,level=y) for x,y in [(0,0),(25,0),(28,3)]])
        summarize(r)
        self.assertEqual(r['counts'],[25,0,0,3,0])
        self.assertAlmostEqual(r['avg'],9/28)

    def test_order(self):
        def option(blocked,severe,high,avg,t):
            return dict(counts=[0,0,high,severe,blocked],avg=avg,sec=t)
        ordered=[option(0,0,0,.1,1),option(0,0,0,.1,2),option(0,0,0,.2,1),
                 option(0,0,1,.1,1),option(0,1,0,.1,1),option(1,0,0,.1,1)]
        for a,b in zip(ordered,ordered[1:]):
            self.assertEqual(recommend([b,a]),1)
        self.assertIsNone(recommend(ordered[-1:]))

    def test_trips(self):
        for step in [10,25,50]:
            d=plan(dict(start=0,load=32000,step=step,demo=True))
            self.assertEqual(len(d['routes']),3)
            for r in d['routes']:
                self.assertAlmostEqual(sum(r['counts']),r['miles'])
                self.assertEqual(r['points'][1]['mi'],step)
                self.assertTrue(all(len(p['heat'])==49 for p in r['points']))

