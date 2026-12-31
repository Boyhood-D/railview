# Changelog

## 0.33.1

- **Calmer look**: glows, decorative gradients and most shadows are gone, corners follow the size of what they frame, and fewer words are bold.
- **Plainer words**: twelve sentences rewritten in the four languages.
- **Offline**: a new version is copied whole before it replaces the old one, so a full or interrupted download never mixes the two.
- **Journeys**: a search with a stop on the way looks further when the first trains do not fit, and going back from the return journey shows the first search again.
- **Dates**: "tomorrow" is updated at midnight, and a return never starts at an hour skipped by the clock change.
- **Protection**: only expected data file names are loaded, and shared links never carry a user name or password.
- **Lighter**: the first visit no longer asks for the page twice, and an open search does not start again every three seconds.
- **Search**: Montrö, Sant Gall and Schaffouse are understood.

## 0.33.0

- **Search that forgives**: when no station matches, up to three close ones are proposed, for a missing, doubled, swapped or wrong letter and for names written as they sound.
- **Say when you arrive**: sharing a journey sends a ready sentence with the arrival time, delay included, and the link.
- **Return journey**: one button in a journey shows the trains back after the arrival.

## 0.32.2

- **Offline**: the page always finds its complete copy, never goes back to an older timetable while it is open, and says so when the copy could not be made.
- **Privacy**: after erasing the data, the back button no longer brings back a station that was looked at. When the device refuses to save, the page says it instead of confirming.
- **Animations**: the notice before getting off arrives and leaves without a bounce, pressed rows let go softly, and "Reduce motion" now also covers switches and arrows.
- **Lighter**: the guide no longer wakes up while the page is visible. The settings show that RailView is in beta.

## 0.32.1

- **Journeys**: searches with a stop on the way and one change find every direct train after it, a cancelled train stays visible in the favourites, a late journey that misses the chosen arrival time is no longer marked as the fastest, and durations are right on the nights the clocks change.
- **Stability**: gestures survive a rotation or a second finger, a tab left open takes over a new timetable cleanly, and nothing asks for delays in the background.
- **Protection**: oversized or damaged answers, links and stored data are refused, and an empty reading can no longer replace the published data.
- **Accessibility**: the focus returns to the right place after closing, erasing or removing, the search says when it finds nothing, and switches stay visible with forced colours.

## 0.32.0

- **New settings**: a short index that shows the current values, then one page per subject: map and appearance, language, daily journey, journeys, alerts, data and privacy, about. Every setting is still there, and the pages slide in and back.
- **Clearer pages**: the privacy text is split into short paragraphs, the sources are a list, and the zoom buttons fit on one row.

## 0.31.1

- **Stability**: a damaged timetable copy is fetched again, late answers from a previous timetable are ignored, the map stops retrying in the background, and the station chosen on the start page holds even when storage is full.
- **Privacy**: shared links and calendar exports leave out the other parameters of the address.
- **Comfort**: the seconds are easier to read in light mode, the cross that removes a tile is larger, and the tiles are measured once.

## 0.31.0

- **The fastest journey** is marked under its duration in the results: the one that arrives early without a long ride. A shorter train an hour later does not count as faster. The mark follows the delays, and leaves out journeys that cannot be taken.

## 0.30.0

- **Via by touch**: while drawing a route, pause on a tile to travel through that station, then go on to the arrival. Pause again to remove it, or on another tile to replace it. A pause on the arrival keeps the via already chosen.

## 0.29.0

- **The time and the date** stand at the top right of the map, journey and favourites pages, with the seconds in small. They replace the small train of the start page and always show Swiss time, the one the map follows. The clock rests when the page is hidden.

## 0.28.0

- **A fuller start page** on a computer, and on a phone once the panel is raised: the next departures of a station of your choice, recent and favourite journeys to take up again, and the official traffic messages. The resting panel on a phone stays as simple as before.
- The small train no longer covers the greeting, in any language.

## 0.27.0

### Interface

- More of what matters on every screen: two departures of a station and three journeys or more at first sight, nothing cut behind the bar, steadier sizes and spacing, a clearer dark mode, more room for the map on a computer.
- After a search, the form of Trajet folds into one line; a touch opens it again. The time, the stopover and the settings stay at hand.
- Clearer states while loading, without a network or without a result, with “Réessayer” or the next departures. An alert that is on says so and can be cancelled. The same time is no longer shown twice, once crossed out.

### Motion

- Pages open from the row that was touched and return to it, tabs slide in the direction of travel, minutes and platforms roll when they change, tiles swap softly, a message can be swiped away. Everything is shorter, can be interrupted, and follows “Réduire les animations”.

### Stability and security

- A damaged file no longer blocks the start, the map comes back after the phone wakes up, abandoned searches stop at once, long lists are no longer measured when nothing changed, and dates kept in memory are limited.
- A page on its way out no longer answers. The site may only contact the exact addresses it needs, and the actions of the repository are checked for updates every week.

## 0.26.0

### New

- **Time to leave**: set how long it takes to reach the station, for each direction of the daily journey, and the start page says “Partez dans 6 min”, delays included.
- **“Trajets précédents”** above the results of Trajet shows the earlier journeys.
- The daily journey has its own hour for the way back and its own days of the week.
- The notice before getting off can be 1, 2, 5 or 10 minutes.
- A changed platform is shown as “Voie 7 → 12”, with an optional sound while RailView is open on the screen.

### Fixed

- A direct train is found again when a stopover is asked on its way.
- A shared journey keeps its walks and its exact ends, and no longer announces a connection that cannot be made on foot.
- “À l’heure” is said only when the last train itself is known; a new platform is taken even without a delay; a restored train is no longer shown as cancelled.
- The calendar entry is right on the days when the clocks change, and a shared link with an impossible date no longer fails.
- Favourites are written all at once, a full storage is reported, and two open tabs no longer overwrite each other.

## 0.25.1

- “Modifier” in Au doigt can now remove a tile with its cross, with an undo, and add one back with “Ajouter une gare”, up to eight.
- A chosen set of tiles stays exactly as it was left: nothing is added to fill the gaps. “Rétablir” still returns to the automatic choice.

## 0.25.0

- **“Au doigt”** in Trajet: draw a line from one station to another and the journeys appear. The tiles are the daily stations and the favourites first, with their own names and the railway lines around them; “Ma position” and “Autre gare” work as either end.
- Without drawing, touching one station and then the other does the same, also with a keyboard or a screen reader.
- “Modifier” below the tiles changes them: touch one to choose another station, carry one onto another to swap them. “Rétablir” returns to the automatic choice.

## 0.24.3

- A favourite journey keeps its stop on the way, and shows it below its name.
- A journey with a stop on the way respects “direct trains only” and “one change at most” as a whole.
- The daily journey on the start page shows the train that really leaves first, and follows the settings at once.
- The message to get off closes “Où est mon train ?”, which could hide it.
- The direction typed on the page of a station stays when the arrivals are looked at.
- Shared links lead to the site also from the page kept as a file.

## 0.24.2

Stability and speed, nothing new on the screen.

- The next departures of a station are chosen by the time they really leave: a late train no longer hides one that leaves before it.
- After a favourite was dragged, its buttons could act on the one that had taken its place for up to three seconds.
- Memory stays level on a page that is open for a long time: old timetables, trains and questions are let go.
- Journeys with a stop on the way are found faster when trains are cancelled.
- Satellite pictures that failed without a connection come back with it, and the page keeps updating after the mouse was let go in another window or a drawing failed.

## 0.24.1

- “Où est mon train ?” pours out of its button like a drop, melts into the colour of the train and fills the screen; closing it sends it back into the button.

## 0.24.0

- **“Où est mon train ?”** on the page of a train: one large screen for the platform, with the time left, the platform and its sectors, the distance and the stops before yours. The screen stays on.
- **“Partager mon arrivée”** on a train or a journey: whoever opens the link sees the train move and the time of arrival, delays and changes included. The link only contains the trains and the stations.

## 0.23.3

- Adding a favourite is a small event: the star turns as it fills, throws a few sparks, and the Favoris tab answers. Not when animations are reduced.

## 0.23.2

- “Ajouter au calendrier” is now a small calendar beside the star of a journey.

## 0.23.1

- “Ajouter au calendrier” is now at the top of a journey, just below its times.

## 0.23.0

- **Arrivals:** the page of a station has “Départs” and “Arrivées”, with where each train comes from.
- **Stopover:** “Ajouter une étape” in Trajet makes a journey stop at a station on the way. A train that goes on through it needs no change.
- **Stops of a journey:** “Voir les arrêts” shows them inside the journey, with the known delays.
- **Calendar:** “Ajouter au calendrier” gives a file with the times, the trains and the platforms of a journey.
- **One line on the map:** search for a line, such as IC1, to show only its trains.
- The kind of trains shown on the map is remembered.

## 0.22.0

- **Coaches and platform sectors for regional trains and S-Bahn too:** SBB, BLS, Thurbo and Rhaetian Railway, read every night. Long-distance trains are now read six times a day.
- New delays reach the open page sooner, without more data: the page only downloads the file when it has changed.

## 0.21.2

- Closed coaches at the end of a train are shown faded and are no longer counted with the others.

## 0.21.1

- The small train beside the greeting now simply stands at its station. The clock still tells the time.

## 0.21.0

- **Where to wait on the platform:** for long-distance trains, the page of the train shows the coaches of the day with their number and the platform sector where each one stops, station by station.
- Restaurant, bike, wheelchair, family and business coaches are those of the day instead of the usual ones, when they are published.

## 0.20.0

- **Delays of the whole country:** the official delays of every train, stop by stop, now place the trains on the map as soon as the page opens. The open train and the open station are still asked directly.
- Fewer requests to the shared live service just after opening.

## 0.19.1

- **Trains no longer jump:** when a delay is learnt, or when a train leaves a station, it glides to its place in a second and a half, and the map that follows it does too.
- The same disruption is no longer written twice, and its links are written properly.

## 0.19.0

- **Official disruptions:** works, closed lines, full trains and lifts out of order appear on the station, the train and the journey they concern, in the four languages. The texts are those of the Swiss railways, and the hour of the last reading is written below.
- They come in one small file, read only when such a page is open: the start page asks for nothing, and nothing says what you are looking at.

## 0.18.0

- **Alert before getting off:** on an open journey, “Me prévenir avant de descendre” shows a large message and plays three notes two minutes before each place to get off, with the platform and the next train. The screen stays on meanwhile, and the app has to stay open. The sound can be turned off in the settings.
- **Daily journey:** choose the stations near home and work in the settings, and the start page shows the next departure in one line: out until noon, back afterwards. Nothing appears, and nothing runs, until both are chosen.

## 0.17.5

- The little station costs nothing: measured with and without it, the page asks the same of the device. Its clock is only touched once a minute, and on a slow device the train already stands at the platform.

## 0.17.4

- The small train stops at a real little station: a house with shutters, a platform and a clock that tells the time.

## 0.17.3

- The small train beside the greeting is long enough for short greetings too: its coaches fade towards the words in every language.
- When it brakes, it now stops at a station: a platform, its roof and its sign arrive with the track.

## 0.17.2

- The trains are drawn in a regular way: every coach of a train has the same number of windows, centred between its doors, with a door at each end on most of them. A test now checks this for all the trains.

## 0.17.1

- The tests of 0.17.0 only passed on a computer set to French, so that version never reached the website. They now cover every language, and the application is the same.

## 0.17.0

- **Four languages:** RailView speaks French, German, Italian and English. It starts in the language of the device, or in English when that is another one. FR, DE, IT and EN in the settings change it at once, and that choice is kept on the device.
- The opening takes three seconds again: two were too fast to enjoy.
- A setting changed in one tab is no longer undone by another one.
- “Arrivée à” first proposes an arrival in three hours, late enough for most journeys.
- With very large text on a small phone, titles and platforms no longer touch what is beside them. “San Gallo”, “Sciaffusa” and “Soletta” find their station.

## 0.16.0

- **Smoother map:** drawing the trains while the map moves takes less than half as long when the whole country is in view. The little train and the end of the opening are left to the graphics card, so the start page settles at once.
- **Every departure of a station:** the board stopped at 40 trains, about twenty minutes in Zürich HB, without saying so. “Afficher plus” shows the rest, and “Vers quelle gare ?” keeps only the direct trains to a place, with their arrival there.
- **Arrive on time:** Trajet has “Départ à” and “Arrivée à”. “Dernier trajet du soir” finds the last way home by train.
- **What to do next:** an open journey says when to leave, where to get off and where to change, with the platform.
- “Lausanne Bern” in the search offers the journey. From a station, Trajet starts there, and the search of the arrival follows the departure.
- The hour of a journey stays in its address: it survives a reload and is shared with it.
- The large card of a station is always the train that really leaves next, a changed platform or a cancelled train stands out there, and the page of a train shows the departure from your station.
- Removed, as they repeated something else: the stations on the start page, which the search shows, and the colours in the settings, which the filter shows.
- Small things: the late trains button no longer spreads while its figures turn, the card of a train keeps its height when it leaves, and the keyboard focus is whole in Trajet.

## 0.15.2

- The opening now takes two seconds, still with every step.

## 0.15.1

- The opening is about a third shorter. Nothing is cut: every step keeps its place and simply goes faster.

## 0.15.0

- Much lighter on modest computers. At rest the page now leaves the device almost idle: small decorations that moved without end made the browser blur its glass sixty times a second. The small train beside the greeting rolls, then brakes, and the live dot blinks twice.
- Zooming and moving the map ask far less of the graphics card: neighbouring rails are drawn together, invisible detail is left out, and a short move no longer draws the ground again.
- A device that is late is noticed by itself: the glass loses its blur, and the trains slide with the map between two drawings. The answer is kept for a day.
- The timetable, the map and the journeys are prepared in several pieces, so the page answers meanwhile. A journey search takes about a third less, and is no longer repeated each minute for the same answer.
- At night, a station shows all the first trains of the morning: some were missing, and some stations looked empty.
- A cancelled train stays cancelled, a train that calls twice at a station shows its next departure, and live delays return quickly after a tunnel.
- Two open tabs no longer erase each other's favourites.
- Two quick taps on Back no longer leave the site, and Back still works after a reload.
- The shortcuts of the browser work while the map has the focus, a tap no longer leaves the map outside the country, and “Aller à ma position” opens nothing once you are elsewhere.
- A page left open for days takes the new timetable, and a scheduled refresh that fails no longer brings an older one back.

## 0.14.3

- On a phone, touching the search keeps the field in view above the keyboard: the page is no longer pushed off the top of the screen.

## 0.14.2

- The small train beside “où allons-nous ?” now pulls its coaches, which fade towards the words.

## 0.14.1

- The small train beside “où allons-nous ?” is now whole, and it rolls: the track runs under it. It stands still when animations are reduced.
- When the delay of a train is learnt just after you opened it, the map goes to where the train really is.
- The letters of the name no longer flicker on an iPhone during the opening.

## 0.14.0

- A small train pulls in beside “où allons-nous ?” when the start page opens, then stops there. It does not move when animations are reduced.
- Each time you choose another train, the map goes to it, even when it was already in view. While you follow a train, the follow passes to the new one. A train that is not running shows its station: where it will leave, or where it stopped.
- Turning a large tablet, or resizing the window, no longer sends the map back to the open station.

## 0.13.1

- A simpler start page: the train on its platform is gone, and the greeting is much larger. Then come the search and the number of trains running.

## 0.13.0

- The start page shows a platform: the next train of your first favourite station stands there, drawn as it really looks, with its destination, its track and the time left. Without a favourite, it is the largest station in view. When its time comes, the train leaves and the next one rolls in. A touch opens it.
- The number of trains running is a quiet line below, and the resting panel on a phone shows only the greeting, the search and the platform.
- The resting panel takes the height of its content: nothing hides behind the tabs, whatever the length of a name or the size of the text.

## 0.12.1

- Small texts are larger: the names of the tabs, the platforms and the notes.
- Long station names are written in full on small screens and with large text, on two lines when needed. The waiting time of a train no longer touches the edge of its card there.
- The handle that carries a favourite is wider, so easier to catch with a finger.
- Clearer words in the settings, and a page title that says what RailView is when a link is shared.
- A question mark, a colon, a closing quote or “min” no longer starts a line alone.

## 0.12.0

- The start page welcomes you: “Belle matinée, où allons-nous ?”, right above the search. The words follow the time of day.
- The map can no longer be lost: it resists past the edge of the country and comes back by itself.
- Favourites are put in order by carrying them with a finger or the mouse. The arrows and the keyboard still work.
- A removed favourite, or the recent journeys, come back with “Annuler”.
- Figures turn digit by digit when they change. The settings button becomes a cross while its page is open, a copied link shows a tick, and the button that shows the whole country says its name.
- With a mouse, the buttons of the map lean towards it and a soft light follows it in the panels.
- The picture of the satellite view is the one of the plan, in colour.
- The version and its date are written at the very bottom of the settings.
- Every page was gone through with tests at phone and computer sizes, and about thirty defects are gone. Among them:
  - what you type stays in the search when the timetable arrives late, and touching the field raises a lowered panel;
  - a date can be typed on the keyboard, and the list keeps its place when the window changes width;
  - a train opened from a journey no longer leaves an empty panel behind, and a shared link finds a train that has not left yet;
  - every Swiss station can be searched at any hour, also at night;
  - the name of the train under the mouse shows at every zoom, and short messages no longer cover the title.
- Less work for the device: following a train takes less than half as much, each letter typed in the search about a third less, and Favourites open with shorter pauses.

## 0.11.0

- The start page says three things: search, how many trains run, and what to do next. The late trains open with one tap on their number, the kinds of trains moved lower down, and the list of stations is shorter.
- Seen whole, the map is calmer: long-distance trains lead, local ones stay in the background and come forward with the zoom. Fewer names, far from each other, and only the lakes of the country.
- Late trains are ringed on the map while their list is open, and always from closer.
- Lists change softly everywhere: rows slide to their new place, new ones come up, old ones fade. This covers search, late trains, favourites, journeys and departures.

## 0.10.1

- The zoom buttons move the map softly: it starts gently, quick taps follow each other without a jerk, and the lines change width without a jump.
- The movements show on every device. One that asks for fewer movements used to lose them all, often without its owner knowing; now it gets the question once, and the settings can still reduce them.
- With reduced movements, the zoom is a short glide instead of a jump.

## 0.10.0

- Pages follow each other: the one that leaves and the one that comes move together, in the direction of the tabs or of the Back button.
- On a computer, the second panel grows out of the row you touch and returns there. On a phone, the coloured card goes back to its row.
- Glass answers the finger: it swells a little and lights up where it is pressed. The marker of a choice stretches on its way, and the edges of the glass catch more light.
- The settings can reduce the movements. Without a choice they follow the device, and a device that asks for fewer movements gets the question once.
- Live delays reach many more trains, much sooner after opening. The home page says how many trains are checked, and lists every late one.
- One colour, one meaning: red, amber and blue only say the kind of train. Delays have their own colour, on the map as in the lists, and links and favourites stay neutral.
- Switching between map and satellite works again when the map was just moved.

## 0.9.0

- A new look. The next stop of a train, the next departure of a station and the first journey stand out on solid cards in the colour of the train.
- New animations: a card opens out of the row you touch, the train arrives and brakes, the ground runs under it while it moves, and the next departure takes its place when a train leaves.
- New opening: the network draws itself, the country rises, and the name comes up behind the train that passes.
- On a computer, a train or a journey opens beside its list, which stays in place.
- The trains are drawn with light, reflections, bogies and equipment under the floor. On the map they show their front, and close up their coaches follow the curves of the line.
- The map shows the country with a slight thickness, the shores of the lakes and, close up, the sleepers of the tracks. Close up, it is also faster to draw.
- Long station names, large text and small screens are laid out better.
- Going back finds the list where you left it. A planned journey keeps its stations when the page is reloaded.
- A train of another day shows its date and the station where you get on.
- Better contrast on the coloured cards, and the keyboard focus returns to the right place.
- Zooming in and out is smooth, with the wheel, the fingers and the buttons, on the plan and on the satellite pictures.
- A button on the map puts the open train in the middle and lets it go again.

## 0.8.6

- The name no longer appears a second time over the map when a link opens a train or a station.
- The opening plays at every visit again, without the ten-minute rule of 0.8.5.

## 0.8.5

- The opening no longer plays again when the page is reloaded within ten minutes, by the phone or by hand.

## 0.8.4

- The opening is the same in every browser, even when the system reduces animations. It can still be turned off in the settings.
- The train of the opening stays whole in a low window on a computer.

## 0.8.3

- The opening waits until the page is really on screen, for pages that the browser prepares in advance or opens in a background tab.
- With reduced motion, the opening stays still for a moment and fades, instead of flashing by.

## 0.8.2

- The opening shows a small Swiss flag beside the name.
- The settings page says that the site is independent and unofficial.

## 0.8.1

- The date and the time of a journey have their own clear buttons, with a calendar and a clock.

## 0.8.0

- New settings: text size, opening page, more time to change trains, fewer changes, screen kept on while following a train, opening animation, and one button that erases your data from the device.

## 0.7.0

- See the coaches of SBB trains: how many, first or second class, seats, restaurant, bikes, wheelchair spaces, family and business zones, and toilets where they are documented. Coupled trains show every set, and coaches that leave on the way say so.
- Text is set in Helvetica, the family used in Swiss stations, where the device has it.
- See how full a train should be, in first and second class and for each section, for SBB, BLS, Thurbo, SOB and Zentralbahn.

## 0.6.0

- Three tabs: **Carte**, **Trajet** and **Favoris**, at the foot of the screen on phones.
- Plan a journey between two stations, now or at another time: changes, platforms, walks between nearby stations, live delays and the whole way drawn on the map. A warning shows a missed or short change, with the next journeys from there. It is calculated on the device.
- Keep stations, journeys and trains as favourites, with their next departures in view. Give them a name, change their order and turn a journey round. Stations already kept are still there.
- Open without a connection after a first visit: the map, the timetable and the journeys stay on the device.
- New opening in relief: light runs through the network, Switzerland rises under it, a train passes under the name, then the camera comes down to the exact place of the live map. It always plays to its end.

## 0.5.1

- Open with an animation: Switzerland draws itself, trains run on the main lines, then the drawing lands on the live map.
- Keep the delays of the whole country up to date behind a train or station page, and reload them quickly after a long pause.
- Keep the keyboard away from the controls until the opening is over, and stop its trains when motion is reduced.
- Show timetable connection problems steadily during a slow retry.
- Give the standalone page a strict content policy, and limit the time of the timetable download.

## 0.5.0

RailView now runs in the browser only. The Windows version has been removed.

- Redesign the page: a full-screen map under glass surfaces, with one panel that slides on phones and stays on the left on larger screens.
- Show every running train at any zoom, and mark the late ones on the map with their minutes.
- Draw each train with the usual vehicle and colours of its line, for more than 40 railway companies.
- List the current delays, and offer other trains to the same place after a cancellation or a long delay.
- Find cities by their French, German, Italian or English names.
- Show live delays, platform changes and cancellations when they are known, for all railways covered by transport.opendata.ch.
- Move trains along the railway tracks instead of straight lines, continuously instead of every three seconds.
- Add a station page with the next departures, and a train page with every stop and a drawing of the usual train.
- Choose between a map and satellite images, with a light and a dark theme that follow the device.
- Show all trains, or only long-distance, regional or S-Bahn trains.
- Add lakes, favourite stations, nearest station, shareable links, the Back button and home screen icons.
- Cut the first download from 4.3 MB to about 1.3 MB.
- Load the official timetable automatically twice a week, without the Windows version.
- Check all timetable and live data, limit what the page may load and run, and separate building from publishing.
- Zoom with two fingers, ignore accents in search and retry automatically after a connection problem.

## 0.4.0

- Introduce a browser-based Swiss rail map and a standalone HTML release.
- Show rail stations on the national map and restrict labels to the selected train’s stops in the tracking view.
- Include Swiss passenger timetables, search, a train tracking camera and upcoming stops.


## 0.3.0

- Expand the map to fill the window and move train search into a collapsible panel.
- Add a train tracking camera and a compact route strip with the next stops and expected arrival times.


## 0.2.4

- Display only estimated train positions within Switzerland.
- Recalculate positions every three seconds and improve the visibility of delay colours in both themes.
- Add more populated-place names, deeper zoom and on-map zoom controls.
- Poll the official forecast source every 35 seconds by default.

## 0.2.3

- Redesigned the toolbar and search field, with keyboard shortcuts and drawing that follows both themes.
- Added a live train sheet with next-stop timing, planned platforms, a journey timeline and an optional official formation panel.
- Added map, motion, interaction and data preferences, with optional portable storage.
- Matched realtime records by both the export trip ID and the original Swiss journey identifier.

## 0.2.2

- Simplified the main controls with an accessible toolbar and a cleaner train panel.

## 0.2.1

- Show directional arrows following matched FOT rail paths and mark unmatched estimates with hollow arrows.
- Colour arrows by delay and display official train or line alerts where available.
- Show progressively more station detail when zooming in and index the active timetable by time window.

## 0.2.0

- Introduced a portable native Windows app with French navigation, light and dark themes, a simplified train icon and an animated launch.
- Added a national map with official infrastructure, progressive place labels, animated zoom and moving directional train markers.
- Added timetable import, line and station search, train stop details and optional GTFS Realtime delay predictions.

## 0.1.0

- Added the original web starter, data notes and release workflow.
