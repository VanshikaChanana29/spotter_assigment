# Six-minute Loom walkthrough

**0:00–0:45** Open the sample. Explain the decision a driver faces. Identify saved road routes and simulated weather, and point out that truck clearances still need verification.

**0:45–1:45** Show the three routes. At 32,000 lb and 25-mile spacing, route A is shortest but has 50 blocked miles. B and C are low throughout. C wins on drive time by about 3.5 minutes, even though it covers more miles. Select A, click Next and open the 125-mile checkpoint.

**1:45–2:40** Compare the marker ETA with the departure clock. Move the slider from 0 to 24 to 48 hours. Explain why the colored field changes while the ETA dots stay fixed. Toggle the field off.

**2:40–3:30** Change load to 30,000 lb and click Try sample again. Explain why the strict greater-than rule matters. Switch to 10 miles, reload the sample and compare the final partial interval.

**3:30–4:30** Set a future departure and click Compare routes for Chicago to Indianapolis. Check resolved cities and compare the actual conditions without predicting which route wins. Explain OSRM alternatives and fallback waypoints.

**4:30–5:20** Open risk.py and app.py. Explain interpolation by road segment, hourly precipitation units, the worse endpoint assumption and ranking. Mention that all blocked routes yield no recommendation.

**5:20–6:00** Run the unittest command from README. Show the threshold, timing and ranking tests. Close with the limits of public driving data and sampled forecasts.
