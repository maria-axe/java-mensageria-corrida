# How to explain the project in an interview

## In one minute
> I built a racing game to study messaging and concurrency. The back end is Java with
> Spring Boot: it runs the race and sends the state over WebSocket to a front end in
> Angular with Three.js. Each bot car runs in its own thread. Telemetry goes through an
> in-memory queue to Kafka, where two readers use it in different ways. A pit stop is a
> task in RabbitMQ, served by several consumers, with redelivery and a dead letter
> queue. I measured where the version without a queue fails before adding the queue and Kafka.

## Architecture
```mermaid
flowchart LR
    A[Angular] <-->|WebSocket| S[Spring Boot]
    S --> F[in-memory queue]
    F --> K[(Kafka)]
    K --> C[Standings]
    K --> FI[Referee]
    S --> R[(RabbitMQ)]
    R --> M[Mechanics]
    M --> R
    R --> S
```

## Decisions and reasons
| Decision | Reason | Cost |
|---|---|---|
| The server owns the race | rules in a single place, the browser cannot fake its position | depends on the connection |
| One thread per bot | simple to understand | does not scale to thousands |
| Immutable snapshot in an `AtomicReference` | reads with no lock and no half-updated car | a new object at every step |
| Bounded queue before Kafka | the race does not wait for the network | drops events when full |
| Key = race + car | order per car | no order across partitions |
| Pit stop in RabbitMQ | each task goes to one consumer, with ack | keeps no history |
| Time limit in the pit | the game never gets stuck | may release the car before the reply |

## Likely questions

**What is the difference between Kafka and RabbitMQ?**
Kafka is a log: reading does not erase, each group has its own offset, and you can read
again. RabbitMQ is a queue broker: it delivers a task to one consumer and removes it
after the ack.

**Did you need both?**
Not for a project this size. I used both to compare them. In production, every extra
tool has an operating cost.

**What if Kafka goes down?**
The race goes on. Sending happens in another thread; events wait in the bounded queue
and the excess is lost. For telemetry, I accept that loss.

**What if a mechanic crashes during a tyre change?**
There was no ack, so RabbitMQ delivers the request to another one. Delivery is "at least
once": the request may be done again, and the race ignores a reply nobody is waiting for.

**How did you avoid race conditions?**
Each car has a single owner. The others only read immutable snapshots. For the finishing
order I use `AtomicInteger`; for the end of the race, `volatile`.

**Tell me about a mistake you found by testing.**
I closed a consumer in the middle of a task. The message came back, as expected, but the next
failure sent it straight to the dead letter queue. The code trusted RabbitMQ's "redelivered" flag,
which is also on after a crash: it cannot tell "the task failed" from "the consumer died". Now the
number of failures is written in a header of the message, and a crash does not count.

**On a retry, why publish the copy before the ack of the original?**
If the program stops between the two, the request is repeated. In the opposite order, it would be lost.

**The player can enter and leave races at any time. Where is the lock?**
There is none. The WebSocket thread puts orders in a concurrent queue, and only the clock
thread changes the session. One owner per piece of state is simpler than locking.

**What happened to stored events when you added a second track?**
I added a field at the end, with a default for events that do not have it. Update the readers
first, then the writers, because an old reader would judge the new race on the wrong track.

**Why does the traffic not have one thread per vehicle, like the bots?**
Each vehicle does very little work, so the cost of the threads would be larger than the work.
One thread moves all 240 in about 0.5 ms per step, with no locks.

**Tell me about a hard bug.**
The simulated traffic stopped completely after some minutes, but only in some runs. Vehicles
checked for free room after a crossing, and others took it before they arrived: check, then
act. They ended up waiting for each other in a circle, a deadlock. I made them reserve the
room before entering, and tested with the exact runs that used to jam.

**Did the in-memory queue improve performance?**
It removed the sender's wait, but did not increase capacity. With the simulated slow
system and 500 cars, about 9 thousand events were stored in 10 s with or without the
queue, and the excess started being dropped. A queue absorbs peaks, not permanent excess.

**Kafka stored 490 thousand events in 10 s. What does that measure?**
Only the write confirmation, on a local machine with 20 cores, one broker and batching.
It does not measure how fast the readers process, and it is not comparable to the
simulated slow system, which sleeps 1 ms per event.

**How many instances of a consumer help in Kafka?**
Within a group, up to the number of partitions, here 3.

## Limitations I know about
Talking about them shows that you understand the project.

- **RabbitMQ without publisher confirms:** a request or reply can be lost without the
  sender knowing.
- **A request that always crashes the mechanic would come back forever:** only real failures are
  counted, not crashes. In production there would also be a limit of deliveries.
- **A failed request goes to the end of the queue:** the copy with the new count is published
  again, so with many cars waiting it takes longer, and the car may give up first.
- **The screen does not use the Standings program:** the positions on screen come from the
  race, in memory. The program shows that the same result can be rebuilt from Kafka.
- **Failures in the pit are simulated:** a random chance, 20% by default.
- **A single back end:** pit replies go to one queue; with two instances, one could
  consume the other's reply.
- **State in memory:** restarting the server loses the race.
- **Referee:** it commits the offset, but not what it knew about each car, so it loses
  that context on restart.
- **Standings:** reads the whole topic again on every start, and does not split partitions.
- **Retention:** Kafka deletes old events, so replay does not last forever.
- **Local environment:** one broker, no replicas, no authentication and no TLS.

## What I would do next
1. Publisher confirms in RabbitMQ.
2. One reply queue per back end instance.
3. Integration tests with Testcontainers.
4. Consumer lag metrics.
5. A scheduler for the bots instead of one thread per car.

## Before the interview
Do the README missions and open these files until you can explain them:
`Race.java`, `SendQueue.java`, `KafkaPublisher.java`, `Referee.java`,
`RabbitPit.java` and `Mechanics.java`.
