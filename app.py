import json
import math
import os
import secrets
import time
from pathlib import Path

import requests
from django.conf import settings
from django.core.wsgi import get_wsgi_application
from django.http import JsonResponse, FileResponse
from django.urls import path
from whitenoise import WhiteNoise

from risk import recommend, risk, sample, summarize

ROOT = Path(__file__).parent
settings.configure(ROOT_URLCONF=__name__, SECRET_KEY=os.getenv('SECRET_KEY') or secrets.token_hex(),
                   ALLOWED_HOSTS=['*'], DATA_UPLOAD_MAX_MEMORY_SIZE=4096)


def fetch(url, **params):
    response = requests.get(url, params=params, timeout=14, headers={'User-Agent':'SpotterAssessment/1.0'})
    response.raise_for_status()
    return response.json()


class LocationError(ValueError):
    def __init__(self, field, message):
        super().__init__(message)
        self.field = field


def locate(name, field):
    if not name or name.lower() in {'india','usa','united states','canada','uk','united kingdom','australia'}:
        raise LocationError(field, 'Enter a city or coordinates, such as Delhi or 28.61, 77.21.')
    try:
        lat, lon = map(float, name.split(','))
        if abs(lat) <= 90 and abs(lon) <= 180:
            return (lon, lat), name
    except ValueError:
        pass
    else:
        raise LocationError(field, 'Latitude must be within 90 degrees and longitude within 180.')
    city, _, region = name.partition(',')
    matches = fetch('https://geocoding-api.open-meteo.com/v1/search',
                    name=city.strip(), count=50).get('results', [])
    for m in matches:
        if m.get('feature_code','').startswith('PCL'):
            continue
        parts = [m['name'], m.get('admin1',''), m['country_code']]
        if not region or region.strip().lower() in [s.lower() for s in parts[1:] + [m.get("country","")]]:
            return (m['longitude'], m['latitude']), ', '.join(filter(bool, parts))
    raise LocationError(field, 'City not found. Check spelling or add the country, for example Jaipur, India.')


def alternatives(a, b):
    x, y = a
    u, v = b
    found = []
    for offset in [0, .16, -.16, .29, -.29]:
        via = ((x+u)/2-(v-y)*offset, (y+v)/2+(u-x)*offset)
        stops = [a, via, b] if offset else [a, b]
        coords = ';'.join(f'{lon:.6f},{lat:.6f}' for lon, lat in stops)
        if offset:
            time.sleep(1)
        try:
            data = fetch('https://router.project-osrm.org/route/v1/driving/'+coords,
                         alternatives='false' if offset else '3', overview='full',
                         geometries='geojson', annotations='distance,duration', steps='false')
        except requests.HTTPError as e:
            if e.response.status_code == 400:
                if not offset and e.response.json().get('code') in ('NoRoute','NoSegment'):
                    raise ValueError('No driving route was found. Choose two cities connected by road, such as Delhi and Jaipur.') from e
                continue
            raise
        for route in data['routes']:
            if any(route['geometry'] == r['geometry'] or
                   abs(route['distance'] - r['distance']) < 100 for r in found):
                continue
            found.append(route)
            if len(found) == 3:
                return found
    raise ValueError('Fewer than three different routes were found. Try cities farther apart on the same road network.')


def forecast(keys, start, end):
    results = {}
    for i in range(0, len(keys), 20):
        batch = keys[i:i+20]
        data = fetch('https://api.open-meteo.com/v1/forecast',
                     latitude=','.join(str(p[0]) for p in batch),
                     longitude=','.join(str(p[1]) for p in batch),
                     hourly='wind_speed_10m,rain,showers,snowfall',
                     forecast_days=16, timeformat='unixtime')
        for key, item in zip(batch, data if isinstance(data,list) else [data], strict=True):
            results[key] = item['hourly']
    return results


def weather(h, epoch):
    hour = (epoch - h['time'][0])/3600
    i = math.floor(hour)
    j = math.ceil(hour)
    if i < 0 or j >= len(h['time']):
        raise ValueError('Trip exceeds the hourly forecast window.')
    w = h['wind_speed_10m']
    # Hourly precipitation totals are stamped at the end of the interval.
    return ((w[i]+(w[j]-w[i])*(hour-i))/1.609344,
            (h['rain'][j]+h['showers'][j])/25.4, h['snowfall'][j]/2.54)


def scenario(key, hours):
    lat, lon = key
    cell = math.exp(-((lon+87.25-.055*hours)**2+(lat-40.9)**2)/.21)
    return 13+36*cell, .39*cell, 0


def plan(d):
    start, load, step = int(d['start']), float(d['load']), int(d['step'])
    demo = d.get('demo') is True
    if step not in (10,25,50) or not 0 <= load <= 1000000:
        raise ValueError('Check load and spacing.')
    if demo:
        raw = [json.loads((ROOT/name).read_text())['routes'][0]
               for name in ('sample.json','-86.252,41.676.json','-87.85,40.11.json')]
        labels = ['Chicago, IL','Indianapolis, IN']
    else:
        if not time.time()-120 <= start <= time.time()+12*86400:
            raise ValueError('Choose a departure within the next 12 days.')
        a, origin = locate(d['origin'].strip(), 'origin')
        b, destination = locate(d['destination'].strip(), 'destination')
        if a == b:
            raise LocationError('destination', 'Both locations resolve to the same place. Choose another city.')
        raw, labels = alternatives(a,b), [origin,destination]
    routes = [sample(r,step) for r in raw]
    points = [p for r in routes for p in r['points']]
    if len(points) > 450:
        raise ValueError('Choose wider spacing or a shorter trip.')
    def key(p):
        return tuple(round(v,4) for v in p['pos'])
    hourly = {} if demo else forecast(list(dict.fromkeys(map(key,points))),start,start+48*3600)
    for p in points:
        def at(seconds):
            return scenario(key(p),seconds/3600) if demo else weather(hourly[key(p)], start+seconds)
        p['weather'] = at(p['sec'])
        p['level'] = risk(*p['weather'],load)
        p['heat'] = [risk(*at(t*3600),load) for t in range(49)]
    for route in routes:
        summarize(route)
    return dict(routes=routes, best=recommend(routes), labels=labels, start=start,
                demo=demo, step=step, load=load)


def api(request):
    if request.method != 'POST' or request.content_type != 'application/json':
        return JsonResponse({'error':'POST JSON required'},status=400)
    try:
        return JsonResponse(plan(json.loads(request.body)))
    except LocationError as exc:
        return JsonResponse({'field':exc.field, 'error':str(exc)},status=400)
    except requests.RequestException as exc:
        url = getattr(exc.request, 'url', '') or ''
        service = ('City search' if 'geocoding' in url else
                   'Route search' if 'osrm' in url else 'Weather forecast')
        if getattr(exc.response, 'status_code', None) == 429:
            message = f'{service} has reached its request limit. Try again later.'
        else:
            message = f'{service} is temporarily unavailable. Try again in a minute.'
        return JsonResponse({'error':message},status=502)
    except ValueError as exc:
        return JsonResponse({'error':str(exc)},status=400)
    except (KeyError,TypeError,IndexError,AttributeError,OverflowError):
        return JsonResponse({'error':'Incomplete inputs or missing provider data. No risk estimate available.'},status=422)


urlpatterns = [path('api/plan',api),path('',lambda request: FileResponse(open(ROOT/'index.html','rb')))]
application = WhiteNoise(get_wsgi_application(),root=str(ROOT/'public'))

if __name__ == '__main__':
    from waitress import serve
    serve(application,host='127.0.0.1',port=8000)

