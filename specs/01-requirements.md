# Requirements: Blackout Horizon

Status: **draft, waiting for review**

## Goal
An original race, with a Java back end (Spring Boot) and an Angular front end, in which
each tool solves a problem you can see on screen. The focus is studying concurrency,
RabbitMQ and Kafka.

## Race
- **C1:** an original route through city streets, drawn in code, with long straights and
  corners.
- **C2:** you drive a car (accelerate, brake and steer).
- **C3:** several bot cars race at the same time, in an adjustable number.
- **C4:** laps and standings; when the first one arrives, the race stops and shows the
  podium (1st, 2nd and 3rd).
- **C5 Pit:** tyres wear out, and the car must stop for a pit stop.
- **C6:** better visuals for cars, track and scenery: surfaces look like real, used materials,
  at 60 frames per second. The road is rough, with only soft reflections.
- **C7:** a night city inspired by Rio de Janeiro, with a minimap and a start screen.
- **C8:** choose between ten original cars, inspired by classics; the difference is only visual.
- **C9 Pause:** pausing freezes every car on the server; from there you can restart or go
  back to the menu. Leaving the window also pauses.
- **C10 Collisions:** cars do not pass through each other; whoever hits from behind loses speed.
- **C11 Sound:** engine, nitro, tyres, collisions and horns from real, free-license recordings; the
  engine follows the revs and each kind of car has its own voice. Free-license songs; music and effects have separate volumes.
- **C12 Open world:** the game starts in free roam, in an open city: streets, sidewalks and
  the gaps between buildings. Only what is built stops the car; lampposts fall when hit. Three
  races wait at points marked on the street and on the map; the player drives to one and
  chooses to start. After a race, or on leaving it, the player continues in the city.
  No street is ever closed. In a race the player may leave the route: it counts if the
  detour is not shorter; otherwise the map shows where to come back. One of the races runs
  along the whole beach avenue.
- **C14 Expressway:** north of the city there is a one-way expressway at night:
  raised on pillars, between glass towers, with six lanes, long bends, viaducts above, a
  tunnel, neon and big screens. Three ramps climb to it from the city, it has its own fast traffic, and the third race runs on it.
- **C18 Signs of Rio:** every sign, on roads, shops, towers and screens, is in Portuguese and names places of Rio de Janeiro.
- **C15 Beach:** the player can drive on the sand, down to the edge of the water, and
  enter it from any point of the shore avenue. Sand is slower and more slippery than asphalt, and the wheels leave tracks on it.
- **C16 Damage:** a hard crash dents the car where it was hit, cracks the glass, breaks the lamps and
  throws pieces on the road. The other vehicle is marked too. The damage is only visual; the pit and
  a new race repair it.
- **C17 Waves:** tall waves rise, curl over, fall into white water with spray and run up the sand, and are heard louder near the water.
  By the sea the music goes down and the sea is what one hears; away from it, or paused, the music is back.
- **C13 Living city:** there are cars, taxis, buses and police patrols. They
  keep to their lane, obey the traffic lights, signal, queue and give way. They stop behind
  the player and honk; a hit pushes them off their lane and later they drive on.

## Front end and back end
- **W1:** the race appears in the browser, in 3D (Three.js inside Angular), with the
  camera behind your car.
- **W2:** rules, cars and queues live in Java; the browser only sends controls and draws
  what it receives.
- **W3:** front end and back end talk over WebSocket.

## Events and messaging
- **R1 Telemetry:** each car publishes position, speed, lap and wear.
- **R2 Standings (Kafka):** a program reads the telemetry and builds the standings.
- **R3 Referee (Kafka):** another reader flags shortcuts and impossible speeds.
- **R4 Pits (RabbitMQ):** each pit stop is a request served by a mechanic, who replies
  when the car is ready.
- **R5:** Kafka and RabbitMQ start with one Docker Compose command.

## Simulator
- **S1:** publishes the telemetry of thousands of cars, without drawing them, to test
  volume.
- **S2:** measures sent, lost and waiting time.

## Learning by playing
- **E1 Backstage:** a panel shows the path of an event, from the queue to the reply.
- **E2:** each step has an explanation in plain language.
- **E3:** you can pause it and read calmly.

## Acceptance criteria
- **A1:** with the servers down, you can still race; the pit releases the car after a
  time limit.
- **A2:** publishing an event never blocks the screen thread.
- **A3:** when the Standings program restarts, it rebuilds the same result.
- **A4:** with 3 mechanics, 3 cars are served at the same time.
- **A5:** a pit stop that fails is tried once more; if it fails again, it goes to the
  dead letter queue.
- **A6:** a stopped Referee does not delay the Standings.

## Out of scope
Network multiplayer, 3D physics, database, login and deployment.

## What we want to study
| Subject | Question the project answers | Where it appears |
|---|---|---|
| Concurrency | How do several cars move at the same time without corrupting data? | C3, A2, A4 |
| Task queue | How do you split work without losing it when something fails? | R4, A5 |
| Event stream | How do several programs read the same history? | R2, R3, A3, A6 |

## Clarity rule
Someone who has never used these tools should understand the project from the README and
the spec.
