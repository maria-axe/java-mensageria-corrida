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
- **C6:** better visuals for cars, track and scenery.
- **C7:** a night city inspired by Rio de Janeiro, with a minimap and a start screen.
- **C8:** choose between ten original cars, inspired by classics; the difference is only visual.
- **C9 Pause:** pausing freezes every car on the server; from there you can restart or go
  back to the menu. Leaving the window also pauses.
- **C10 Collisions:** cars do not pass through each other; whoever hits from behind loses speed.
- **C11 Sound:** engine, nitro, tyres, collisions, pit and sea made in code, plus free-license
  songs; music and effects have separate volumes.
- **C12 Open world:** the game starts in free roam, in a city with open side streets. Three
  races wait at points marked on the street and on the map; the player drives to one and
  chooses to start. After a race, or on leaving it, the player continues in the city.
  No street is ever closed. In a race the player may leave the route: it counts if the
  detour is not shorter; otherwise the map shows where to come back. One of the races runs
  along the whole beach avenue.
- **C14 Expressway:** north of the city there is a one-way expressway in the mood of a Tokyo
  night: six lanes, long bends, a tunnel, green signs and big screens. Three ramps link it to
  the city, it has its own fast traffic, and the third race runs on it.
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
