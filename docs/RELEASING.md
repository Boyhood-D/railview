# Release checklist

The website is published from `web/` to GitHub Pages on every push to `main` that changes the site or its scripts. A tagged release adds the downloadable files.

1. Run `npm test`, then `npm start`, and check the map, search, station and train pages in both themes at phone, tablet and desktop sizes.
2. Update the version in `package.json`, the version and its date at the bottom of the settings in `web/index.html`, and move the Unreleased notes in `CHANGELOG.md` under that version.
3. Build the standalone page with `node scripts/bundle-web.mjs web RailView.html` and open it without a server.
4. Merge to `main` and tag the reviewed commit `vX.Y.Z`. The tag must match `package.json`: the release workflow checks it, runs the tests and builds the standalone page as an artifact.
5. Publish a GitHub Release with the standalone HTML file, a ZIP of the contents of `web/`, their SHA-256 checksums and notes describing timetable coverage.

The website also refreshes its timetable every Tuesday and Friday. GitHub pauses scheduled workflows after 60 days without activity in the repository: enable **Publish RailView web** again in the Actions tab if that happens.
