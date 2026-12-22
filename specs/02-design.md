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

## Code layers
| Package | Responsibility | Depends on |
|---|---|---|
| `race` | track, cars and rules | `events` |
| `web` | WebSocket: receives controls and sends the state | `race` |
| `events` | what an event is, and the publishing interface | nothing |
| `messaging` | in-memory queue and Kafka | `events` |
| `standings`, `referee`, `pits` | consumer programs, and the RabbitMQ pit | `events` |
| `backstage` | the steps shown on the panel | `events` |
| `simulator` | load with no screen | `events` |

The Referee also asks the `Track` where the sidewalk is.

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
