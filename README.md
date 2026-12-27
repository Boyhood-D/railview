<p align="center"><img src="docs/readme/banner.png" alt="RailView Switzerland: the Swiss passenger rail network, moving on a map"></p>

<p align="center">
<a href="https://github.com/Boyhood-D/railview-switzerland/releases/latest"><img src="https://img.shields.io/github/v/release/Boyhood-D/railview-switzerland?style=flat-square&labelColor=0d131e&color=6fe3cc&label=release" alt="Latest release"></a>
<img src="https://img.shields.io/badge/platform-Browser-6fe3cc?style=flat-square&labelColor=0d131e" alt="Platform: browser">
<img src="https://img.shields.io/badge/built%20with-JavaScript-6fe3cc?style=flat-square&labelColor=0d131e" alt="Built with JavaScript">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6fe3cc?style=flat-square&labelColor=0d131e" alt="MIT license"></a>
</p>

<p align="center"><a href="https://boyhood-d.github.io/railview-switzerland/"><strong>Open in your browser</strong></a> · <a href="https://github.com/Boyhood-D/railview-switzerland/releases/latest">Downloads</a> · <a href="CHANGELOG.md">Release notes</a> · <a href="https://github.com/Boyhood-D/railview-switzerland/issues">Report an issue</a></p>

## Overview

**RailView Switzerland is a free live map of the passenger trains moving across the country.** Open a station to see its next departures, or pick a train and follow it along the tracks. It runs in any modern browser, on phones, tablets and computers. The interface is in French.

![The national map with a selected train](docs/readme/map.png)

## Highlights

| Map | Trains |
| --- | --- |
| Map or satellite images, light or dark | Smooth movement along the real tracks |
| More trains and stations appear as you zoom in | Live delays, platforms and cancellations when known |
| Next departures for every station | Every stop, and a drawing of the usual train |
| Favorite stations, nearest station, shareable links | Follow mode that keeps a train centered |

**Follow a train.** Select **Suivre le train** to zoom in and keep it at the center of the map.

![Follow mode, zoomed in on a train near Zürich](docs/readme/follow.png)

## Get started

- **Online:** [open RailView](https://boyhood-d.github.io/railview-switzerland/). There is nothing to install. On a phone, **Add to Home Screen** gives it its own icon.
- **Offline:** download the standalone HTML file from the [latest release](https://github.com/Boyhood-D/railview-switzerland/releases/latest) and open it. The map and timetable are inside; delays and satellite images need a connection.
- **On your own site:** host the contents of the website ZIP from the same page.

## How it works

RailView reads the official Swiss timetable, refreshed twice a week, and finds the trains running now. It places each one on the track between two stops, using the live delay when there is one. The tracks come from the Federal Office of Transport; the border, lakes and satellite images come from swisstopo.

## Good to know

- Positions are calculated, not measured by GPS. Trains without live data follow the timetable.
- Live delays come from a free shared service, so RailView asks only for what is on screen.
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

Data: Federal Office of Transport, swisstopo, [opentransportdata.swiss](https://opentransportdata.swiss) and [transport.opendata.ch](https://transport.opendata.ch). See [data sources](docs/DATA.md) for details.

The code is under the [MIT license](LICENSE). Data keep their providers' terms.

---

<p align="center"><sub>Made by <a href="https://github.com/Boyhood-D"><strong>Boyhood</strong></a> · Passionate about technology and new solutions<br><a href="https://github.com/Boyhood-D/Airview">Airview</a> · <a href="https://github.com/Boyhood-D/railview-switzerland">RailView Switzerland</a> · <a href="https://github.com/Boyhood-D/Boyhood-Project-public">All projects</a></sub></p>
