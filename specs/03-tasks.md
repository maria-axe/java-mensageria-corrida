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
- [x] Night city streets instead of the track, and car selection (C1, C7, C8).
