# Spotter · Weather-aware routing

React, Leaflet and Django. The opening Chicago–Indianapolis example uses saved OSRM routes and synthetic weather. **Compare routes** uses the entered cities or decimal latitude, longitude. Use full state names for disambiguation. Check the resolved locations. Times use the browser's timezone.

## Run on Windows

From this folder run the following in PowerShell. The compiled frontend is included.

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m unittest -v
.venv\Scripts\python app.py
```

Open http://127.0.0.1:8000. To edit the frontend run `npm ci` then `npm run build`. With the server running and Chrome installed, run `node browser.cjs`.

## How decisions work

- OSRM returns driving alternatives. When fewer than three are available, the planner tries offset waypoints and rejects duplicate shapes or nearly identical lengths. Detours may be indirect. Failure to find three returns an error.
- Distances and elapsed times follow OSRM segment annotations. Interpolate inside each segment at 10, 25 or 50 miles and include the destination once.
- Open-Meteo provides hourly data in UTC. Interpolate 10 m wind at ETA. Use the hour ending at or immediately after ETA for accumulated rain plus showers and snowfall. Convert km/h to mph, mm to inches for rain and cm to inches for snow.
- Take the highest hazard level. At overlapping boundaries use the higher category (rain 0.25 and 0.50, snow 1 and 2). Rain exactly 1 and snow exactly 3 remain Severe. Compare before display rounding. Wind of 55+ always blocks travel. At 45+ above 30,000 lb block travel. At 35–<45 above 40,000 lb apply at least Severe.
- Assign each interval the worse endpoint. Exclude blocked routes. Minimize Severe miles, High miles, distance-weighted average (0–4), then seconds, in that order. All blocked means no recommendation.
- Dots use individual ETAs. The heatmap blends sampled risk at one shared instant, departure through +48 hours. Slider changes reuse precomputed data. It depicts the sampled corridor only.

## Limits and deployment

Planning prototype. Public OSRM driving data does not verify truck restrictions, traffic or breaks. Weather between samples may differ. Live trips require network access, departure within 12 days, up to 450 total points and complete forecast coverage. Public services can throttle or fail. Before operating publicly, arrange provider capacity, review terms and add rate limiting.

Deploy the included Dockerfile on a container host with port 8000 and HTTPS. Set SECRET_KEY to a private random value. Rebuild public assets before committing UI changes.

Data and attribution · [OSRM](https://project-osrm.org/) · [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [Open-Meteo forecast](https://open-meteo.com/en/docs) and [geocoding](https://open-meteo.com/en/docs/geocoding-api) · [Map tile policy](https://operations.osmfoundation.org/policies/tiles/)

