<p align="center"><img src="docs/readme/banner.png" alt="RailView Switzerland: the Swiss passenger rail network, moving on a map"></p>

<p align="center">
<a href="https://github.com/Boyhood-D/railview-switzerland/releases/latest"><img src="https://img.shields.io/github/v/release/Boyhood-D/railview-switzerland?style=flat-square&labelColor=0d131e&color=6fe3cc&label=release" alt="Latest release"></a>
<img src="https://img.shields.io/badge/platform-Browser-6fe3cc?style=flat-square&labelColor=0d131e" alt="Platform: browser">
<img src="https://img.shields.io/badge/built%20with-JavaScript-6fe3cc?style=flat-square&labelColor=0d131e" alt="Built with JavaScript">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6fe3cc?style=flat-square&labelColor=0d131e" alt="MIT license"></a>
</p>

<p align="center"><a href="https://boyhood-d.github.io/railview-switzerland/"><strong>Open in your browser</strong></a> · <a href="https://github.com/Boyhood-D/railview-switzerland/releases/latest">Downloads</a> · <a href="CHANGELOG.md">Release notes</a> · <a href="https://github.com/Boyhood-D/railview-switzerland/issues">Report an issue</a></p>

## Overview

**RailView Switzerland is a free map that shows passenger trains moving across the country.** Search for a station, line or destination, pick a train, and follow it to its next stops. The interface is in French.

![The national map with a selected train](docs/readme/map.png)

## Highlights

| Map | Trains |
| --- | --- |
| The Swiss rail network and its stations | Estimated positions, updated every three seconds |
| Zoom with the buttons, the wheel or two fingers | Search by station, line or destination |
| Labels limited to the selected train's stops | Next stop, upcoming stops and scheduled times |
| Works in any modern browser | Follow mode that keeps a train centered |

**Follow a train.** Select **Suivre le train** to zoom in and keep it at the center of the map.

![Follow mode, zoomed in on a train near Zürich](docs/readme/follow.png)

## Get started

- **Online:** [open RailView](https://boyhood-d.github.io/railview-switzerland/). There is nothing to install.
- **Offline:** download the standalone HTML file from the [latest release](https://github.com/Boyhood-D/railview-switzerland/releases/latest) and open it. The map and timetable are inside.
- **On your own site:** host the contents of the website ZIP from the same page.

## How it works

RailView reads the bundled Swiss timetable, finds the trains running now, and estimates each position between two consecutive stops. The network comes from federal railway geometries and the border from swissBOUNDARIES3D.

## Good to know

- Positions come from the timetable, not GPS. They do not show live delays and can sit slightly off the track.
- Only passenger trains in the bundled timetable appear, while they are inside Switzerland.
- **For personal observation only.** Check the official timetable before you travel.

## Development

JavaScript · Canvas · GTFS · Node.js 22 or later

```sh
npm start    # serves web/ at http://127.0.0.1:4173
npm test
```

The website lives in `web/`. The `desktop/` folder holds the earlier Windows version. See the [contribution guide](CONTRIBUTING.md).

## Credits and license

Data: Federal Office of Transport, swisstopo and Open Data Platform Mobility Switzerland. See [data sources](docs/DATA.md) for details.

The code is under the [MIT license](LICENSE). Data keep their providers' terms.

---

<p align="center"><sub>Made by <a href="https://github.com/Boyhood-D"><strong>Boyhood</strong></a> · Passionate about technology and new solutions<br><a href="https://github.com/Boyhood-D/Airview">Airview</a> · <a href="https://github.com/Boyhood-D/railview-switzerland">RailView Switzerland</a> · <a href="https://github.com/Boyhood-D/Boyhood-Project-public">All projects</a></sub></p>
