# Release checklist

The website is published from `web/` to GitHub Pages on every push to `main` that changes it. A tagged release adds the downloadable files.

1. Run `npm test`, then `npm start`, and check the map, zoom, search, train details and follow mode at desktop and phone sizes.
2. Update the version in `package.json` and move the Unreleased notes in `CHANGELOG.md` under that version.
3. Build the standalone page with `node scripts/bundle-web.mjs web RailView.html` and open it without a server.
4. Merge to `main` and tag the reviewed commit `vX.Y.Z`. The tag must match `package.json`: the release workflow checks it, runs the tests and builds the standalone page as an artifact.
5. Publish a GitHub Release with the standalone HTML file, a ZIP of the contents of `web/`, their SHA-256 checksums and notes describing timetable coverage.

The earlier Windows version is no longer part of releases. It can still be built on Windows with `desktop/build.ps1`.
