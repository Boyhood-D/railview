<p align="center"><img src="docs/readme/banner.png" alt="RailView: the passenger trains of Switzerland on a live map"></p>

<p align="center">
<a href="https://github.com/Boyhood-D/railview/releases/latest"><img src="https://img.shields.io/github/v/release/Boyhood-D/railview?style=flat-square&labelColor=0d131e&color=6fe3cc&label=release" alt="Latest release"></a>
<img src="https://img.shields.io/badge/platform-Browser-6fe3cc?style=flat-square&labelColor=0d131e" alt="Platform: browser">
<img src="https://img.shields.io/badge/built%20with-JavaScript-6fe3cc?style=flat-square&labelColor=0d131e" alt="Built with JavaScript">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6fe3cc?style=flat-square&labelColor=0d131e" alt="MIT license"></a>
</p>

<p align="center"><a href="https://boyhood-d.github.io/railview/"><strong>Open in your browser</strong></a> · <a href="https://github.com/Boyhood-D/railview/releases/latest">Downloads</a> · <a href="CHANGELOG.md">Release notes</a> · <a href="https://github.com/Boyhood-D/railview/issues">Report an issue</a></p>

## Overview

**RailView Switzerland is a free live map of the passenger trains moving across the country.** Open a station to see its next departures, or pick a train and follow it along the tracks. It runs in any modern browser, on phones, tablets and computers. The interface speaks French, German, Italian and English.

![The start page beside the national map](docs/readme/map.png)

## Highlights

| Map | Trains |
| --- | --- |
| Map or satellite images, light or dark | Smooth movement along the real tracks |
| Every train running, long-distance to rack railway | Late trains marked on the map, with their minutes |
| Every departure of a station, or only the direct trains to a place | Expected times, platform changes, cancellations and other trains to the same place |
| Nearest station and shareable links | Follow mode that keeps a train centered |
| Coaches of SBB trains: class, seats, restaurant, bikes, wheelchairs | Expected crowding by class, section by section |
| Journeys from A to B, to leave or to arrive at a given hour, and the last one of the evening | Favorite stations, journeys and trains |
| Official disruptions, works and lifts out of order | On the station, the train or the journey they concern |
| An alert two minutes before getting off | Your daily journey on the start page, if you wish |
| On a computer, the list stays open beside the train or the journey | On a phone, a panel that follows the finger |

**Follow a train.** Select **Suivre le train** to zoom in and keep it at the center of the map.

![Follow mode, zoomed in on a train](docs/readme/follow.png)

**Plan a journey.** Choose two stations in **Trajet**. RailView finds the next connections on your device and warns you when a delay breaks a change.

![A journey with one change, drawn on the map](docs/readme/journey.png)

**Recognise your train.** Each train is drawn with the usual vehicle and colours of its line, for more than 40 railway companies.

![Side views of trains in the colours of their companies](docs/readme/trains.png)

## Get started

- **Online:** [open RailView](https://boyhood-d.github.io/railview/). There is nothing to install. On a phone, **Add to Home Screen** gives it its own icon. After a first visit it also opens without a connection: only delays and satellite images need one.
- **Offline:** download the standalone HTML file from the [latest release](https://github.com/Boyhood-D/railview/releases/latest) and open it. The map and timetable are inside; delays and satellite images need a connection.
- **On your own site:** host the contents of the website ZIP from the same page.

## How it works

RailView reads the official Swiss timetable, refreshed twice a week, and finds the trains running now. It places each one on the track between two stops, using the live delay when there is one. The tracks come from the Federal Office of Transport; the border, lakes and satellite images come from swisstopo.

## Good to know

- Positions are calculated, not measured by GPS. Trains without live data follow the timetable.
- Delays come from the official national data, copied every few minutes and sometimes later, and from a free shared service that is asked directly about the open train or station. Some trains have no live delay.
- No account, no advertising and no tracking. Your coordinates, favorites and settings stay on your device. To show delays, the page asks transport.opendata.ch about the stations and trains on display, including your favorites when you open them and the nearest station when you use your location, and satellite images come from swisstopo.
- With the map focused, use the arrow keys to pan, + and − to zoom and Home to reset the view. Press / to search. In the journey planner, activate two station tiles in turn, then open the route summary to add an intermediate stop.
- Settings include language, appearance, map background, motion, text size, opening page, transfer time and number of changes, daily commute, keeping the screen awake while following a train, and alerts for platform changes and getting off.
- For the trains of SBB, BLS, Thurbo and Rhaetian Railway, and some of other companies, the coaches, their numbers and the platform sectors are those announced for the day. Otherwise the coaches are the planned ones, or those of the previous timetable until the new list is published. Their order and direction can change, and the crowding is a forecast for each class, not for each coach.
- Journeys use trains and short walks between nearby stations only: no bus, tram or boat. The time needed to change is an estimate.
- The drawings are simplified from photographs. Names and colours belong to their companies, which are not connected with this project.
- Only passenger trains in the bundled timetable appear, while they are inside Switzerland.
- **For personal observation only.** Check the official timetable before you travel.

## Development

JavaScript · Canvas · GTFS · Node.js 22 or later

```sh
npm start    # serves web/ at http://127.0.0.1:4173
npm test
```

The website lives in `web/` and has no build step. `npm run data` rebuilds the timetable. See the [contribution guide](CONTRIBUTING.md).

## Credits and license

Data: Federal Office of Transport, swisstopo, [SBB](https://data.sbb.ch) (coaches), [opentransportdata.swiss](https://opentransportdata.swiss) and [transport.opendata.ch](https://transport.opendata.ch). See [data sources](docs/DATA.md) for details.

The code is under the [MIT license](LICENSE). Data keep their providers' terms.

---

<p align="center"><sub>Made by <a href="https://github.com/Boyhood-D"><strong>Boyhood</strong></a> · Passionate about technology and new solutions<br><a href="https://github.com/Boyhood-D/railview">RailView Switzerland</a> · <a href="https://github.com/Boyhood-D/Airview">Airview</a> · <a href="https://github.com/Boyhood-D/Boyhood-Project-public">All projects</a></sub></p>
