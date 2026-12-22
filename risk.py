from bisect import bisect_right
from itertools import accumulate
from math import ceil

MILE = 1609.344


def risk(wind, rain, snow, load):
    level = bisect_right([25, 35, 45, 55], wind)
    if wind >= 45 and load > 30000:
        return 4
    if wind >= 35 and load > 40000:
        level = max(level, 3)
    return max(level, 4 if rain > 1 or snow > 3 else 0,
               bisect_right([.1, .25, .5], rain),
               bisect_right([.5, 1, 2], snow))


def sample(route, spacing):
    line = route['geometry']['coordinates']
    def totals(field):
        values = [v for leg in route['legs'] for v in leg['annotation'][field]]
        return list(accumulate(values, initial=0))

    distances, times = totals('distance'), totals('duration')
    if len(line) != len(times) or distances[-1] <= 0 or times[-1] <= 0:
        raise ValueError('Invalid route geometry or identical stops.')
    miles = route['distance'] / MILE
    points = []
    for n in range(ceil(miles / spacing)):
        target = n * spacing / miles * distances[-1]
        i = bisect_right(distances, target)
        fraction = (target - distances[i-1]) / (distances[i] - distances[i-1])
        def lerp(a, b):
            return a + fraction * (b - a)
        xy = [lerp(a, b) for a, b in zip(line[i-1], line[i])]
        elapsed = lerp(times[i-1], times[i]) / times[-1] * route['duration']
        points.append(dict(mi=n * spacing, pos=xy[::-1], sec=elapsed))
    points.append(dict(mi=miles, pos=line[-1][::-1], sec=route['duration']))
    return dict(line=[p[::-1] for p in line], points=points, miles=miles, sec=route['duration'])


def summarize(route):
    counts = [0.] * 5
    for a, b in zip(route['points'], route['points'][1:]):
        counts[max(a['level'], b['level'])] += b['mi'] - a['mi']
    route.update(counts=counts, avg=sum(i*m for i, m in enumerate(counts))/route['miles'])


def recommend(routes):
    safe = [i for i, r in enumerate(routes) if not r['counts'][4]]
    def rank(i):
        r = routes[i]
        return r['counts'][3], r['counts'][2], r['avg'], r['sec']
    return min(safe, key=rank, default=None)
