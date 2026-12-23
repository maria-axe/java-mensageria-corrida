# Design

## The idea in one sentence
Cars **announce** what is happening, and other programs **react**.

## Front end and back end
```mermaid
flowchart LR
    A[Angular: Canvas and keyboard] -->|controls| S[Spring Boot]
    S -->|car positions| A
```
Java owns the race: it computes the movement and sends the state to the browser over
WebSocket. This way the rules exist in a single place.

The Canvas is drawn outside Angular's change detection, so the animation does not make
the framework check the whole screen on every frame.

## Overview
```mermaid
flowchart LR
    C[Cars] -->|telemetry| F1[in-memory queue]
    C -->|pit stop request| F2[in-memory queue]
    F1 --> K[(Kafka: race.telemetry)]
    F2 --> R[(RabbitMQ: race.pits)]
    K --> P[Standings]
    K --> FI[Referee]
    R --> M[Mechanics]
    M -->|car ready| RP[(race.pits.done)]
    RP --> C
    M -->|failed twice| D[(race.pits.dead)]
```

## The parts
| Part | Comparison |
|---|---|
| Car | makes the request and tells what it is doing |
| In-memory queue | the radio that holds the message until it is sent |
| Kafka | the race diary: reading does not erase |
| RabbitMQ | the pit queue: once served, it leaves |
| Referee | the judge who reviews the diary |

## Concurrency in the race
Each bot car decides where to go in its own thread. The screen never reads a half-updated
car: each thread publishes an immutable snapshot of the state (a `record` inside an
`AtomicReference`), and the screen only reads the snapshot.

## Free roam and races
```mermaid
stateDiagram-v2
    [*] --> City
    City --> Race: "race N", only near its point
    Race --> Race: "race N" again
    Race --> City: "roam"
```
A `Session` holds one player's game. The network thread only leaves orders in a queue; the
clock thread takes them and is the only one that changes the session, so there is no lock.
The server checks the distance to the race point: the browser cannot start a race from afar.

`Car` drives on a `Ground`: a `Track` (one race, with laps) or the `City` (all the open ground, minus what `CityPlan` builds on it). Only
races publish telemetry, and each event says which track it belongs to, because the Referee
needs it. Old events have no track field and count as the first track.

## Leaving the route
Every street stays open during a race, so `Car` measures how far it drove since it left the
route. Coming back further ahead counts only if that distance is about as long as the piece
it skipped. The Referee applies the same idea to the events it reads from Kafka.

During a race the vehicles use the other streets and wait before crossing the route.

## Traffic
Each vehicle runs along a path like a train on rails: a lane, then a curve inside the
crossing. The rules that keep the city moving:

| Rule | What it avoids |
|---|---|
| a vehicle reserves the crossing before entering, and frees it when it leaves | crashes |
| it reserves room on the other side before entering | blocked crossings (a deadlock) |
| whoever turns left gives way; after waiting too long, it goes another way | waiting forever (starvation) |

The `Expressway` has 60 more vehicles, with simpler rules: no crossings, one direction, and
each one only watches whoever is ahead on its lane. Each `Track` has its own width, so the
same bots, lap counting and Referee work on the avenues and on the expressway.

The server is flat: it only knows x and y. The height of the expressway exists only in the
front end (`elevation.ts`), because it changes what one sees and not who wins.

The race bots have one thread each; all the vehicles share the clock thread. A thread per
vehicle would cost more than the work it does, and one owner needs no locks. The server
sends only the vehicles near the player, and the color of the traffic lights.

## Code layers
| Package | Responsibility | Depends on |
|---|---|---|
| `race` | city, tracks, cars, rules and the player's session | `events` |
| `web` | WebSocket: receives controls and sends the state | `race` |
| `events` | what an event is, and the publishing interface | nothing |
| `messaging` | in-memory queue and Kafka | `events` |
| `standings`, `referee`, `pits` | consumer programs, and the RabbitMQ pit | `events` |
| `backstage` | the steps shown on the panel | `events` |
| `simulator` | load with no screen | `events` |

The Referee also asks the race's `Track` where the sidewalk is.

## Decisions
| Decision | Reason | What you learn |
|---|---|---|
| Bounded in-memory queue | the network does not freeze the race | producer and consumer, backpressure |
| Race and car number as the Kafka key | the events of one car stay in order | partitions |
| Standings and Referee in different groups | both receive everything | consumer groups |
| Manual ack and one request at a time | a pit stop only leaves the queue once done | ack and redelivery |
| One RabbitMQ channel per thread | channels should not be shared | thread safety |

## Technical base
| Part | Tools |
|---|---|
| `backend/` | Java 17 or newer, Spring Boot, Maven, JUnit |
| `frontend/` | Angular 21, TypeScript, Three.js (3D on a Canvas) |
| servers | Docker Compose |

## Glossary
- **WebSocket:** a connection that stays open so both sides can send messages.
- **Telemetry:** data the car sends all the time.
- **Thread:** a line of execution.
- **Ack:** the "I am done" confirmation.
- **Partition:** a division of the Kafka history.
- **Offset:** the reading position in the history.
- **Consumer group:** programs that split the reading among themselves.
- **Dead letter queue:** where failed requests end up.

## Backstage
The Referee and the Standings report, on the `race.receipts` topic, that they read a
marked event. The mechanics report each step through the reply queue. The front end asks
`/api/backstage`.
