# Pow.fyi

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Skiers deciding where and when to ski in North America. They check a phone
quickly and plan in more depth on a desktop.

## Product Purpose

Compare favorite mountains, then pick a day. A skier should be able to tell
how much snow to expect, when it falls and how cold it will be without first
reading resort facts or interpreting an advanced graph.

## Positioning

Pow.fyi is a free, open-source, non-commercial forecast tool. It calculates
snowfall for three elevations from multiple weather models, with optional
National Weather Service input for US resorts. These are estimates, not
measurements by resort staff.

## Operating Context

Search for a resort by name or location and star it to compare with other
favorites. Compare recent and forecast snow, open a resort, and choose a day
and elevation. Calendar days and ski days group snow differently: a ski day
includes the preceding evening. Users can switch units and timezones and
share the selected forecast.

## Capabilities and Constraints

- React web app and installable PWA. The app shell can work offline; fresh
  weather depends on public data services. No account or backend is required.
- Favorites and preferences stay on the device. Nearby search and sorting by
  distance depend on location permission.
- The favorites forecast is for mid-mountain. Resort forecasts cover base,
  mid and top. Keep the selected day, elevation, units and time window clear.
- Keep the existing interactive graphs and the information each conveys.
  The overview-to-detail progression is intentional, not a list of optional
  extras.

## Evidence on Hand

`src/data/resorts.ts` holds resort metadata and links. `src/hooks/useWeather.ts`
and `src/data/openmeteo.ts` provide forecasts, with US input from
`src/data/nws.ts`. `src/components/snowTimelinePeriods.ts` defines the snow
windows. Preserve source attribution and distinguish unavailable data from
zero snowfall.

## Product Principles

1. Make mountains easy to compare and days easy to choose.
2. Lead with expected snow, timing and temperature. Put resort facts later.
3. Let the existing graphs explain progressively more without hiding detail
   behind an additional mode or extra clicks.
4. Support a quick phone check and a careful desktop comparison with the same
   forecast and controls.
