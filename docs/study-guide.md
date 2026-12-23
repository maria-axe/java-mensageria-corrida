# Study guide: Blackout Horizon

Everything that was done, with which tool and why. Updated with each task.

## How we work
**Spec-driven development:** first we write what to do (`specs/`), then the code, and
every task has a check.

## Tools
| Tool | What it is for here |
|---|---|
| Java and Spring Boot | rules, threads and web server |
| Angular and Three.js | 3D screen in the browser |
| Maven and npm | dependencies and build |
| JUnit | Java tests |
| Docker Compose | Kafka and RabbitMQ |

## Before the race: what the platform game taught
The first prototype (in the Git history) processed events in two ways. Each row below is
a measurement with simulated players, 20 cores, one event per second per player and 2% of
slow tasks taking 100 ms:

| Players | No queue: lost | No queue: average wait | With queue: lost | With queue: average wait |
|---|---|---|---|---|
| 10 | 0 | 2 ms | 0 | 0 ms |
| 100 | 0 | 24 ms | 0 | 0 ms |
| 500 | 368 | 232 ms | 0 | 0 ms |
| 1000 | 2344 | 409 ms | 0 | 0 ms |

With 5000 players, the queue version ended with 557 tasks still pending: a queue
postpones work, it does not increase capacity.

## Docker Compose
| Command | What it does |
|---|---|
| `docker compose up -d --wait` | starts Kafka and RabbitMQ |
| `docker compose ps` | shows their state |
| `docker compose stop` | stops them, keeping everything |
| `docker compose down -v` | removes containers and data |

RabbitMQ dashboard: http://localhost:15672 (guest / guest).

## Race

### T1: track and car
| Concept | What it is for |
|---|---|
| `Math.cos` and `Math.sin` | direction and speed become movement |
| ellipse equation | knowing whether the car is on the asphalt |
| `Math.atan2` | position of the car around the centre, to count laps |
| `Graphics2D.rotate` | drawing the car turned |

This was the first version, drawn by Java itself. The rules and the drawing already lived
in separate packages.

### New T1: Spring Boot back end
The Java code lives in `backend/` and the front end in `frontend/`.

| Concept | What it is for |
|---|---|
| Spring Boot | starts a web server with little configuration |
| `@RestController` | a class that answers browser requests |
| `@GetMapping("/api/city")` | address that returns the streets and races as JSON |

The rules (`race`) do not know Spring exists, and the tests run without a server.

### T2: Angular front end, 3D and WebSocket
| Concept | What it is for |
|---|---|
| Angular | organizes the front end into components |
| `signal` | a value that, when it changes, only updates the text that uses it |
| Three.js | draws in 3D: scene, camera, light and objects |
| WebSocket | open connection: the browser sends keys, Java sends positions |
| `proxy.conf.json` | lets the front end (port 4200) find the back end (port 8080) |
| `ScheduledExecutorService` | Java clock that moves the cars every 16 ms |
| `volatile` | makes sure one thread sees the control written by another |

3D is only visual: Java computes on a plane, and the front end lays that plane on the ground.

**Problems found:** Angular 22 needs a newer Node, so we used 21. npm failed with
`edgesOut`, worked around with `legacy-peer-deps` in `.npmrc`.

### T2b: circuit
| Concept | What it is for |
|---|---|
| closed centre line | defines the layout in a single place (`Track.java`) |
| Bézier curve | rounds the corners, keeping the straights straight |
| distance to a segment | tells whether the car is on the asphalt and how far it has gone |
| `BufferGeometry` (Three.js) | builds the asphalt as a ribbon of triangles |

Taking a shortcut off the street does not count: the car must go back to where it left.
To change a layout, edit its corners in `Track.java` and run `mvn test`, which checks that the segments do
not cross.

### T3: bot cars in threads
| Concept | Where | What it is for |
|---|---|---|
| one `Thread` per bot | `Race` | each car decides and moves on its own |
| immutable `record Snapshot` | `Snapshot` | passing state between threads safely |
| `AtomicReference` | `Competitor` | swapping the snapshot at once, never halfway |
| `AtomicInteger` | `Race` | finishing order with no repeated place |
| `interrupt` | `Race.close` | ending the threads when the browser leaves |

**Rule used:** each car has a single owner (one thread that changes it); the others only
read the snapshot. The standings copy the snapshots before sorting, because the values
keep changing.

**Problem found:** the front end used to draw on every message. If drawing is late,
messages pile up. We then kept only the newest one and drew at the browser's pace
(`requestAnimationFrame`): the consumer drops what is already old.

### Reverse, podium and collisions
- **End of the race:** the winner writes a `volatile boolean` and every thread stops. The
  winner's snapshot is published **before** the notice, so the podium never misses them.
- **Collision:** each thread reads the others' snapshots and changes only its own car. No
  lock is needed, because nobody writes to what belongs to others.

### T4: telemetry, simulator and simple version
Each car sends position, speed and lap about 10 times per second. `SimpleSystem` serves
one at a time and takes 1 ms for each.

To run (after `mvn package`, inside `backend/`), with no queue:
`mvn -q compile exec:java -Dexec.mainClass=blackout.simulator.Simulator -Dexec.args=simple`

Measured for 10 s per row, 20 cores, 10 events/s per car, giving up after 500 ms:

| Cars | Sent | Lost | Average wait | Longest wait |
|---|---|---|---|---|
| 10 | 987 | 0 | 1 ms | 2 ms |
| 50 | 4934 | 0 | 1 ms | 6 ms |
| 100 | 8536 | 0 | 16 ms | 21 ms |
| 500 | 8935 | 5 | 471 ms | 501 ms |
| 1000 | 17259 | 8324 | 492 ms | 567 ms |
| 5000 | 84916 | 75872 | 499 ms | 649 ms |

**How to read it:** the system serves close to 900 events per second no matter how many
cores there are, because the lock lets one through at a time. With 500 cars almost nothing
is lost, but they spend their time waiting and send only a fraction of what they should
(8935 instead of about 50,000). Zero loss does not mean a healthy system.

### T5: in-memory queue
Cars hand the event to the `SendQueue` (1000 places, one consumer thread) and move on
without waiting.

| Cars | Sent | Lost | Stored | Average wait | Most delayed event |
|---|---|---|---|---|---|
| 10 | 997 | 0 | 997 | 0 ms | 4 ms |
| 50 | 4991 | 0 | 4991 | 0 ms | 5 ms |
| 100 | 9987 | 0 | 9225 | 0 ms | 863 ms |
| 500 | 49843 | 39636 | 9299 | 0 ms | 1103 ms |
| 1000 | 99647 | 89384 | 9356 | 0 ms | 1093 ms |
| 5000 | 486392 | 476057 | 9426 | 0 ms | 1104 ms |

(With 100 cars, what was neither stored nor lost was still in the queue.)

**How to read it, compared with T4:**
- the cars' wait is gone;
- capacity **did not change**: about 9 thousand stored in 10 s;
- losses grew, because now the cars send everything they should;
- what is stored arrives up to 1 s late, the time it takes to cross the full queue.

A queue is for absorbing peaks. Against permanent excess, the only way is to increase
consumption capacity, for example with several consumers in parallel. That is what Kafka
partitions allow.

### T6: Standings on Kafka
    cars -> in-memory queue -> KafkaPublisher -> race.telemetry -> Standings

| Concept | In this project |
|---|---|
| topic | `race.telemetry`, the history of events |
| partition | 3; the key is race + car, so each car stays in order |
| offset | reading position; the Standings do not commit it, and read everything again |
| replay | closing and opening the Standings rebuilds the same result |

| Cars | Sent | Lost | Stored in Kafka |
|---|---|---|---|
| 10 | 997 | 0 | 997 |
| 100 | 9983 | 0 | 9983 |
| 500 | 49892 | 0 | 49892 |
| 1000 | 99665 | 0 | 99665 |
| 5000 | 490971 | 0 | 490971 |

**Careful when comparing with T5:** here "stored" is Kafka confirming that it kept the
event. The gain comes from only appending to the end of the log and from the producer
sending in batches. It does not measure how long the Standings take to process.

### T7: Referee, a second consumer
| | Standings | Referee |
|---|---|---|
| group | `standings` | `referee` |
| offset | not committed, reads everything again | committed, continues where it stopped |
| good for | rebuilding the result | analyzing each event once |

Both read the same topic without getting in each other's way. The Referee calls
`commitSync` **after** analyzing: if it crashes halfway, it reads that part again instead
of skipping it.

**Kafka down:** the race went on normally. Events waited in the queue and some were lost.

### T8: pit with RabbitMQ
    car -> race.pits -> mechanics -> race.pits.done -> car
                            └─ failed twice -> race.pits.dead

| Concept | In the code |
|---|---|
| durable queue, persistent message | `Queues`, `RabbitPit` |
| `basicQos(1)` | each mechanic takes one request at a time |
| ack after replying | if the mechanic crashes halfway, another one gets it |
| nack with and without redelivery | try again, or send it to the dead letter queue |
| one channel per thread | sending, replies and each mechanic have their own |
| reply ignored if nobody is waiting | messages may arrive late or repeated |

**Experiments:** run 1 mechanic and watch the queue grow on the dashboard; run with
`"3 100"` and see the dead letters; close the mechanics, race, then open them to see late
requests being served with no effect.

### T9: backstage panel
| Part | What it does |
|---|---|
| `Backstage` | keeps the last 200 steps; `synchronized` methods, as several threads log |
| Kafka header | marks one of your events every 3 s, without changing its content |
| `race.receipts` | the Referee and the Standings report that they read the marked event |
| `ReceiptListener` | a thread just for this consumer (it is not thread-safe) |
| mechanic's notices | took, failed, dead and done, through the reply queue |
| front end | asks every 500 ms what is new; pausing only stops asking |

**Problem found:** `ng serve` kept serving an old version after we removed packages while
it was running. Restarting fixed it.

### Visuals: streets of Rio at night
| Part | What it does |
|---|---|
| `Track.SHORE`, `Track.UPTOWN`, `Track.EXPRESSWAY` | corners of each route; the first two follow the city blocks |
| `expressway.ts` | walls, tunnel, signs, screens and the tower of the expressway |
| `Car.holdAtBarrier` | the server lets you climb the avenue sidewalks, but not go past them |
| `streets.ts` | street grid, lanes, traffic lights, signs and parked cars |
| `city.ts` | buildings with lit windows, shops, signs and lampposts |
| `scenery.ts`, `statue.ts` | sidewalk, beach, sea, hills and the statue |
| `lights.ts` | the lamplight is painted into a picture of the ground; only nearby lampposts are real lights |
| `car-body.ts` | builds the bodywork from sections along the car, joined by a skin, and projects headlights, windows and creases on it |
| `memory.ts` | stores the menu and car pictures in the browser, so the next reload shows them at once |
| `showroom.ts` | photographs each 3D model once, for the selection list |
| `dashboard.ts` | drawings of the rev counter and the digital display |
| `garage.ts` | measurements, design and parts of each of the ten cars |

**Why it stays light:** repeated pieces (windows, lampposts, parked cars) are drawn in one
go, and the bots use a simpler version of the model. All ten cars drive the same: the
difference is only visual.

**Problem found:** the game heated up the computer and stuttered. Measuring each part, we
found 30 million triangles per frame, almost all from 335 parked cars.

| Change | Result |
|---|---|
| bodywork with three levels of detail; only nearby parked cars are drawn | from 30.6 to 2.6 million triangles |
| frame limit (165 Hz screens asked for 165 per second) | less repeated work |
| `Scene3D.easeLoad` lowers the sharpness if the computer cannot keep up | helps weaker machines |

The time per frame fell from about 35 to 4 ms, on the same computer.

Then a second round went from 2.2 to 1.1 million triangles:

| Change | Idea |
|---|---|
| simple wheel on the parked cars | detail only where it can be seen |
| lampposts, trees and stones split by district (`repeatPieces`) | what is out of sight is not even sent |
| nothing is drawn while paused | the cheapest work is the work you do not do |
| the menu draws at half the pace when another window has the focus | spares the graphics card |
| High, Light and Saver graphics | the player chooses between looks and heat |

On our graphics card, that second round barely changed the time per frame in High mode
(about 2.6 ms): triangles were no longer the bottleneck. Light mode lowered it to 1.6 ms.
That is why you must measure again after every change.

### Open world and three races
| Part | What it does |
|---|---|
| `Ground` | an interface: `Car` does not know whether it is in a race or in the city |
| `City` | the union of all streets; being inside one of them is enough |
| `Session` | the player's game: free roam or a race |
| `ConcurrentLinkedQueue` | the network thread leaves orders; the clock thread carries them out |
| `stage` | a number that changes when the car is moved at once, so the screen does not draw it flying there |
| `markers.ts`, `gps.ts` | the race points and turn arrows on the street, and the way to them on the map |

**Same idea, three sizes:** the orders of a session, the telemetry and the pit stops all use a
queue between who asks and who does. The first lives inside one program, with no network.

**Changing an event that is already stored:** Kafka keeps old events. The track number went to
the end of the text, and when it is missing the reader assumes the first track. That is
backward compatibility: new readers must understand old messages.

**Wider streets, slower traffic:** when we widened the streets, the space to queue between two
crossings shrank and the average speed fell from 0.8 to 0.5. The blocks had to grow with the
streets. A queue that is too short passes the wait on to whoever comes behind: the same
happens with a bounded queue in a program (backpressure).

**The expressway is cheap to run:** `Expressway` needs no traffic lights and no reservations,
because nobody crosses anybody's way. Each lane is a queue. When work can be split into
independent lanes there is nothing to coordinate: it is the idea behind Kafka partitions.

### Traffic and police
| Part | What it does |
|---|---|
| `Vehicle` | a path made of lanes and curves, and how far along it the vehicle is |
| `Traffic` | traffic lights, distance to the vehicle ahead and who may enter a crossing |
| `fleet.ts` | sedan, hatch, taxi, police car and bus, designed in code |
| `traffic.ts` | draws every vehicle of the same model in one go (`InstancedMesh`) |
| `traffic-lights.ts` | shows the colors the server decided |

A crossing is a **shared resource**, like a record in a database: whoever enters reserves it,
and frees it on leaving. That is the idea of a lock. If everyone entered with no room on the
other side, each would wait for the next one forever: a **deadlock**.

**Problem found:** that is what happened. Vehicles checked whether there was room *now*, but
others took it before they arrived. In 3 of 8 simulated cities, everything stood still after
some minutes, and one lucky city had looked fine. The fix was to **reserve** the room before
entering, counting who is on the way. After it, 16 cities ran for 15 minutes at a steady pace.
Two lessons: checking is not reserving, and one good run proves nothing.

**One thread or many?** One step of the 240 vehicles takes about 0.5 ms on our computer, out of
the 16 ms available. Threads would not help here. Measure before adding them.

**Problem found:** the parked cars had no windows or lights. The paint finds each part by its
position in metres, and the shape had already been enlarged. Now only the placing is enlarged.

### Pause and threads

Pause is a `volatile` field in `Race`: the WebSocket thread writes it and the bot threads
read it at every step. They are not ended, they just stop moving. The start time is pushed
forward by the paused time, so the countdown does not run during the pause.

### Arcade style physics
| Part | What it does |
|---|---|
| `Car` | separates where the car points (`angle`) from where it is going (`vx`, `vy`) |
| grip | at every step the tyre removes part of the slip; the handbrake weakens that force |
| nitro | has a tank, goes beyond top speed and fills faster while drifting |
| collision | only changes the part of the velocity in which one car drives into the other |
| `Bot` | computes the safe speed of each stretch once, from back to front, to know where to brake |
| `Race.rubberBand` | bots behind push harder and bots far ahead ease off |
| `playback.ts` | draws between two server states, so the movement is smooth |

All the physics runs on the server. The browser only sends the keys and draws. The
Referee's speed limit follows the car's (`Car.TOP_SPEED_WITH_NITRO`).

### Sound
Tool: the browser's **Web Audio API**. Sound sources go through filters and volumes until
the speakers, like cables between boxes. Everything is in `sound.ts`.

| Sound | How it is made |
|---|---|
| engine | one small explosion per cylinder, in a loop that plays faster as the revs go up |
| each car's voice | number of cylinders, uneven firing ("gallop" of an old V8) and turbo, in `garage.ts` |
| gear change | a very short cut in the power, and the turbo letting the air out |
| tyres | noise through two narrow filters: only the screech is left |
| nitro and wind | noise through wide filters that open up |
| collision | a low thump, a crunch and three metal notes that do not match |
| rivals | only the 4 closest; each on its side, changing pitch as it passes (Doppler effect) |
| street | an echo made of noise that fades away (convolution) |

A limiter at the end holds the peaks when everything sounds at once.

**Problem found:** the first version was too loud and distorted. We recorded a lap on
autopilot and measured it: the level fell from -8.5 to -19 LUFS (the unit of perceived
loudness), with no peak above the limit and still at 60 frames per second.
