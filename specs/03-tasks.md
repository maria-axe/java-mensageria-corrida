# Tasks

A task is only finished when its check passes. The earlier platform game is in the Git
history.

## Already available
- [x] Maven project and tests.
- [x] Docker environment with Kafka and RabbitMQ (R5).
- [x] In-memory queue (`SendQueue`).

## Stage 1: the race
- [x] T1 Spring Boot back end with the track and the car (C1, W2). Check: tests.
- [x] T2 Angular front end and WebSocket (C2, W1, W3). Check: drive in the browser.
- [x] T2b Circuit with straights, bends and finish line, and a new look (C1, C6).
  Check: track and lap tests, and drive in the browser.
- [x] T3 Bot cars in threads (C3, C4). Check: race against 10 cars.

## Stage 2: feel the problem
- [x] T4 Telemetry, simulator and simple version (R1, S1, S2). Check: measure.

## Stage 3: solve it
- [x] T5 Telemetry through the in-memory queue (A2). Check: measure and compare.
- [x] T6 Standings on Kafka (R2, A3). Check: restart and compare.
- [x] T7 Referee on Kafka (R3, A6). Check: turn the Referee off during the race.
- [x] T8 Pit on RabbitMQ (C5, R4, A1, A4, A5). Check: force a failure and turn it off.

## Stage 4: show it
- [x] T9 Backstage panel (E1 to E3). Check: follow a pit stop.
- [x] T10 Study missions in the README.

## Later improvements
- [x] Larger circuit with a Rio theme, minimap and new interface (C6, C7).
- [x] Pause, back to the menu and graphics levels (C9). Check: pause and see the bots stopped.
- [x] Sound effects and music (C11). Check: record a lap and look at its frequencies and peaks.
- [x] Open world with two races, race points and city map (C12). Check: tests, and drive
  from one race to the other.
- [x] Traffic, working traffic lights and police patrols (C13). Check: simulate minutes of
  traffic with no crash and no growing jam, and drive in it.
- [x] Wider streets, a race along the whole beach, and no closed streets (C12). Check: leave
  the route in a race, and see that a shortcut does not count.
- [x] Expressway with ramps, traffic and a third race (C14). Check: tests, and drive up a ramp
  and complete a lap.
- [x] Expressway raised on pillars, with Tokyo style towers and signs (C14). Check: drive up
  the ramp, complete a lap at 60 frames per second and look at the pictures.
- [x] Engines and effects from real recordings (C11). Check: record a drive and compare its
  frequencies and peaks with the original recordings.
- [x] Realistic surfaces for roads, buildings, hills, statue and cars (C6). Check: look at
  pictures up close, and measure 60 frames per second in the High and Light levels.
- [x] Beach open to cars (C15). Check: tests, and drive from the avenue to the water and back.
- [x] Visible damage and tall waves with sound (C16, C17). Check: tests, crash into a car, stop in
  the pit, and stand by the water.
- [x] Water with real ripples and foam, that climbs the sand, and music that yields to the sea (C17).
  Check: look at pictures of the same wave before and after, and measure both volumes on the way to the water.
- [x] Back end tidied up: shared pieces made by Spring, errors logged, bad orders ignored. Check: tests, and
  send nonsense to the WebSocket.
- [x] Open sidewalks and beach, with the city plan on the server (C12, C15). Check: tests with cars driven
  at random, and drive over the sidewalks and onto the sand in the real game.
- [x] Waves that curl over and fall (C17). Check: pictures of six moments of the same wave, and 60 frames per second.
- [x] Every sign about Rio (C18). Check: pictures of the expressway, the avenues and the shops.
- [x] Night city streets instead of the track, and car selection (C1, C7, C8).
