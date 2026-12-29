# Data and coverage

## Sources

- **Railway tracks:** Federal Office of Transport (FOT), [Swiss railway network](https://www.bav.admin.ch/de/schienennetz-id-981). All 3,486 segments are included: standard gauge, narrow gauge and rack railways. Snapshot of 25 October 2026.
- **Border:** [swissBOUNDARIES3D](https://www.swisstopo.admin.ch/en/landscape-model-swissboundaries3d), © swisstopo.
- **Lakes:** [swissTLMRegio](https://www.swisstopo.admin.ch/en/landscape-model-swisstlmregio) 2026, © swisstopo. Lakes larger than one square kilometre.
- **Satellite images:** swisstopo SWISSIMAGE, loaded from `wmts.geo.admin.ch` only when a visitor chooses them.
- **Timetable:** [Swiss timetable 2027](https://data.opentransportdata.swiss/en/dataset/timetable-2027-gtfs2020), source: opentransportdata.swiss. It covers 13 December 2026 to 11 December 2027 and is published by Business office SKI for the FOT.
- **Live delays:** [transport.opendata.ch](https://transport.opendata.ch), a free service that needs no key.
- **Disruptions:** [GTFS Realtime service alerts](https://opendata.swiss/en/perma/gtfs-sa@oevch), source: opentransportdata.swiss.

## Coverage

- Trains are the passenger trains of the timetable (GTFS route types 2 and 100 to 117). Metros, trams, funiculars, freight and special trains are not included. Trips that never enter Switzerland are left out.
- A train appears only while its position is inside Switzerland.
- Platforms are the planned ones until the live service announces another.
- The train drawing shows the usual vehicle of a line, in colours taken from photographs. The timetable names the company but not the vehicle, so another one may run. `web/liveries.js` lists the vehicles and the lines.

## Positions

Positions are calculated, never measured. A train is placed between two stops in proportion to the time elapsed, along the track found through the FOT network. About 94% of the stop pairs have such a track; the others, mostly abroad, are straight lines. The choice between parallel tracks is not known.

When a delay is known, the expected times replace the planned ones. A stop without a delay takes the nearest known one.

## Live requests

The live service is shared by many applications, so each page sends one request at a time, at least two seconds apart:

- the open train every 45 seconds, and the open station every 50 seconds;
- the trains of an open journey every 50 seconds, and in **Trajet** and **Favoris** the stations and next trains shown, every 90 to 150 seconds;
- up to three stations in view when zoomed in, at most every 150 seconds each;
- in the national view, one station every 10 seconds, up to 15 when zoomed in or behind a train or a station, and two seconds just after opening when the delays of the whole country are missing. The page picks the thirty stations whose boards together name the most running trains. A board has 160 departures, about an hour in the largest stations.

In normal use, that stays well below the limit of about 10,000 requests a day that the service sets for each visitor.

Nothing is sent while the page is hidden. After an error, the page waits from 30 seconds up to 15 minutes; when no answer came at all, two minutes at most, and it asks again as soon as the network returns. A delay is forgotten after eight minutes. A train is matched by its number, station and planned departure time.

## Delays of the whole country

The workflow described below also runs `scripts/delays.mjs`. It reads the official [GTFS Realtime trip updates](https://opentransportdata.swiss/de/cookbook/gtfs-rt/), about 22 MB for all public transport, and keeps the trains: number, day, first departure, and the delay in half minutes at each stop where it changes. The result, `delays.json` on the branch `live`, is about 150 kB, or 30 kB on the way to the page. Its key is the repository secret `APIRT`.

The page asks every two minutes whether it has changed, downloads it only then, and matches a train by number, day and first departure. A direct answer that is more recent replaces it for eight minutes. The file is ignored 35 minutes after the time written in it. Without it, everything works as before, with the live requests above.

## Disruptions

`.github/workflows/alerts.yml` reads the official messages about every six minutes. The schedule of GitHub can be hours late, so each reading starts the next one, after the five-minute wait timer of the environment `pause`; the schedule only repairs a broken chain. To stop everything, disable the workflow. `scripts/alerts.mjs` keeps those of the companies on the map that are under way or begin within twelve hours, from about 24 MB down to about 50 kB, and the workflow replaces the files of the branch `live`. That branch has one commit and no history: do not delete it. The key of the service is the repository secret `KEYAPI`; it is only sent to that service, and never written in a file or a page.

The page reads the file when a station, a train or a journey is open, at most every ten minutes. A message is matched by company, train number and day, or by station number. A file older than six hours is ignored. When a message names one station and more than twenty trains, such as a lift out of order, it is shown at the station only.

## Journeys

`web/journeys.js` reads every ride of the next twelve hours in order of time, once forwards for the earliest arrival and once backwards for the latest departure. Changing trains takes three minutes, or four to seven in the large stations. Stations less than 450 metres apart are linked by a walk. These times are estimates, not official ones. A journey found in the timetable is then checked against the known delays.

## Coaches and crowding

`npm run trains` adds two kinds of files to the timetable. The site build runs it after `npm run data`; when a source does not answer, its display is left out and the timetable is still published.

- `formation-<year>`: from [Jahresformation](https://data.sbb.ch/explore/dataset/jahresformation/) of SBB, the coaches planned for each train number. For each weekday, the composition of most weeks is kept, and only for trains whose times still agree within three minutes. Trains that depend on written lists of dates are left out. Until SBB publishes the list of the current timetable, the page names the year of the previous one.
- `occupancy-<day>`: from the [occupancy forecast](https://data.opentransportdata.swiss/en/dataset/occupancy-forecast-json-dataset), the expected level in first and second class on each section, for yesterday and the next days. Nothing is published for single coaches. These files are not kept in the repository.

The coaches of the day come from the official [Train Formation Service](https://opentransportdata.swiss/de/cookbook/formationsdaten/). `.github/workflows/sectors.yml`, started by `alerts.yml`, runs `scripts/sectors.mjs`: one question for each train that has not arrived yet, one every second and a half. Six times a day it reads the long-distance trains of SBB, BLS, SOB, Zentralbahn and Rhaetian Railway, and once a night, for about three hours, the regional trains and S-Bahn of SBB, BLS, Thurbo and Rhaetian Railway; the other companies publish nothing for these. That makes about 13,000 questions a day for a limit of 20,000, and a fixed ceiling of 18,100. Above the limit the service has a price: do not ask faster or more often. The results are a hundred small files by the last two digits of the train number, in which a train is named by company and number. They replace the content of the branches `coaches` and `regional`, which have no history: do not delete them. The key is the repository secret `TRAININFO`. The page reads one file when a train of the day is opened. Sectors are hidden when the train is announced on another platform, and the yearly plan below is used when a train is missing.

Seats, bikes, wheelchair spaces and restaurants of the usual trains come from the [rolling stock list](https://data.sbb.ch/explore/dataset/rollmaterial/) of SBB and are kept in `scripts/rolling-stock.mjs`. No open list gives the toilets. They are shown for the Giruno, IC2000, ICN (step-free one only) and Railjet from [Stadler](https://www.stadlerrail.com/api/docs/x/dbe2419389/smile_sbb_de.pdf) and Wikipedia, as a total for each set of RABe 511 and RABe 512 ([Stadler](https://stadlerrail.com/api/docs/x/1d848c9523/kiss_sbb-ir-2021_de.pdf)), and as not published for the others.

## Offline copy

`web/sw.js` stores one whole publication on the device: the page, its scripts, the map and the timetable. It is replaced only when a new one is complete.

## Refresh the timetable

```text
npm run data
```

The script downloads the current official timetable, about 140 to 350 MB, and rewrites `web/data/`. From November to mid-December it also loads the next year. To use downloaded files, pass them: `node scripts/update-data.mjs timetable.zip`.

The website does this by itself on Tuesdays and Fridays before publishing. When the download fails on one of these days, the published site stays as it is. After a change of the site itself, the copy in the repository is used instead.

The files in `web/data/` are gzip-compressed JSON. `manifest.json` lists the timetable years and the name of each file, which contains a hash of its content.

- `index-YEAR` holds the stations `[name, longitude, latitude, platform, station number]` and the services `[first day, last day, weekday bits from Monday, exceptions]`. Coordinates are in millionths of a degree.
- `trips-YEAR-BUCKET` holds the trips of a six-hour period as columns, with shared stop lists and rhythms. Each line comes with the number of its company.
- `paths-YEAR` lists, for two consecutive stops, the rail lines between them.
- `network` holds the border, the lakes and the rail lines, simplified to one metre and stored as differences.

`web/data.js` decodes these files and `scripts/web-data.mjs` writes them.

## Refresh the map

Download the [FOT GeoPackage](https://data.geo.admin.ch/ch.bav.schienennetz/schienennetz/schienennetz_2056_fr.gpkg), the LV95 swissBOUNDARIES3D GeoPackage and the LV95 swissTLMRegio GeoPackage. On Node.js 24 or later, run:

```text
node scripts/import-network.mjs railway.gpkg boundaries.gpkg source/network.gz
node scripts/import-lakes.mjs swissTLMRegio.gpkg source/network.gz
npm run data
```
