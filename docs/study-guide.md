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
| `failures` header | the message carries how many times it has failed; on a failure, a copy goes back with the new count |
| nack without redelivery | after the second failure, sends it to the dead letter queue |
| one channel per thread | sending, replies and each mechanic have their own |
| reply ignored if nobody is waiting | messages may arrive late or repeated |

**Experiments:** run 1 mechanic and watch the queue grow on the dashboard; run with
`"3 100"` and see the dead letters; close the mechanics, race, then open them to see late
requests being served with no effect.

**Problem found:** a mechanic was closed in the middle of a change, and the request came back, because there
was no ack. Then it failed once and went straight to the dead letter queue. The code asked RabbitMQ "was this
delivered before?" (the `redelivered` flag), but that is also true after a crash. Now each message carries its
own count of failures. A nack returns the message as it was, so a copy with the new count is published first and
the original gets its ack after: a crash between the two repeats the request instead of losing it.

**To try:** press Ctrl+C in the mechanics after `changing tyres` and before `done`, and open them again with
`"3 100"`. The first failure must say `back to the queue`.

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

### Tidying up the back end: good practices
Nothing here changes the game. It makes the code easier to test, to run elsewhere and to fix.

| Concept | Before | Now |
|---|---|---|
| **dependency injection**: a class receives what it needs instead of creating it | `RaceSocket` made Kafka, RabbitMQ and the queue with `new`, and others asked it for them | `MessagingConfig` declares each one as a *bean* (an object Spring creates and keeps), and the constructors receive them |
| **life cycle** | `RaceSocket` closed everything by hand | Spring closes the beans in the opposite order: first the queue, then Kafka, which the queue uses |
| **`@PostConstruct`** | the clock thread started inside the constructor, and could see the object half built | it starts right after the constructor ends |
| **never trust what comes from the network** | the order `race abc` threw an exception and ended the game | `Session.trackNumber` returns -1, and the order is ignored |
| **never swallow an error** | an error ended the game with no trace, and the screen froze | it goes to the log, and the connection is closed, so the page shows a notice |
| **logger** (SLF4J) instead of `System.err` | loose text | date, level, thread and class; the level says how serious it is |
| **`volatile`** | `RabbitPit.connection` was written by one thread and read by another with no guarantee | the thread that closes always sees the latest value |
| **no leaks** | if creating the queues failed, the open connection was forgotten, once per attempt | `connect` aborts it before passing the error on |
| **configuration outside the code** | addresses fixed in the classes | `KAFKA_SERVER` and `RABBITMQ_HOST`, with the old values as default |

**Problem found:** the first version logged an `ERROR` every time someone closed the browser. That is not
an error: leaving is normal. Now a connection that ended (`IOException`) is only a `DEBUG` line, and `ERROR`
is kept for what needs fixing. A log full of false alarms is a log nobody reads.

**To try:** run the game with `KAFKA_SERVER=localhost:1 mvn spring-boot:run`. Kafka cannot be reached. Does
the race stop? What does `/api/telemetry` count?

### Visuals: streets of Rio at night
| Part | What it does |
|---|---|
| `Track.SHORE`, `Track.UPTOWN`, `Track.EXPRESSWAY` | corners of each route; the first two follow the city blocks |
| `expressway.ts` | pillars, walls, tunnel, viaducts, the road signs of Rio, screens and the tower of the expressway |
| `elevation.ts` | how high the road is at each point; only the drawing uses it, the server is flat |
| `CityPlan` | what stands in the city: the server decides it once, for the collisions and for the drawing |
| `Car.holdAtBarrier` | keeps the nose, the middle and the tail of the car out of the walls |
| `Furniture` | what can be hit on the sidewalks, and which lampposts are on the ground |
| `streets.ts` | street grid, lanes, traffic lights and signs |
| `city.ts` | buildings with lit windows, shops and signs |
| `lampposts.ts` | the lampposts, and how they fall |
| `damage.ts` | dents, scratches and cracked glass |
| `waves.ts` | the waves, their foam and the spray |
| `scenery.ts`, `statue.ts` | sidewalk, beach, sea, hills and the statue |
| `surfaces.ts` | makes surfaces look real: photos on walls and roads, rock and forest on hills, car paint, carbon fibre and tyres |
| `cinema.ts` | works on the finished picture: soft reflections, corner shadows, haze, speed blur and film grain |
| `lights.ts` | the lamplight is painted into a picture of the ground; only nearby lampposts are real lights |
| `car-body.ts` | builds the bodywork from sections along the car, joined by a skin, and projects headlights, windows and creases on it |
| `memory.ts` | stores the menu and car pictures in the browser, so the next reload shows them at once |
| `showroom.ts` | photographs each 3D model once, for the selection list |
| `dashboard.ts` | drawings of the rev counter and the digital display |
| `garage.ts` | measurements, design and parts of each of the ten cars |

**Shader:** a small program that the graphics card runs for every dot of the screen. Three.js
writes one for each material, and `onBeforeCompile` lets us add our own lines to it. The photo
is chosen by the position in the world, so a wall of any size gets bricks of the same size.

**Reflections on the road:** from each dot of the road, the shader follows the mirrored ray over
the picture already drawn, until it meets something (*screen space reflection*). It can only
reflect what is on the screen, but it costs little. The first version looked like a mirror; real
asphalt is rough, so now the reflection is weak and blurred.

**Problem found:** the lights on the hills seemed to fly. They followed a perfect half ball, and
the hill had become irregular. Now each house takes a real point of the hill as its place, only
where the ground is not too steep, and the light is on the wall of the house.

**The open world:** before, the server had a list of where a car *could* go (streets and four entrances to
the beach) and everything else was a wall. Now it is the opposite: all the ground is open, and the list has
what stops a car. For that the server must know where each building is. They used to be placed by the
browser, which only draws, so the lot moved to Java (`CityPlan`), and `/api/city` sends the result.
There is one list, so what you see and what you hit cannot disagree.

- **Spatial grid:** there are almost a thousand buildings and as many posts, trees and parked cars. Comparing
  the car with all of them, 60 times a second for each player, would be a waste. The city is cut into squares, a `Map` says
  what each one holds, and the car only asks about its own square.
- **Pushing out:** when a point of the car is inside a wall, it goes to the closest point outside. In a corner,
  leaving one wall may mean entering another, so it tries four times; if nothing works, the car goes back to the
  last place where it fitted.
- **Each player has their own lampposts on the ground** (`Furniture`), and the plan, shared by every thread, never
  changes after it is made. The `Snapshot` sends the whole list of fallen posts, so losing a message does no harm.
- The slope down to the water exists only on the screen (`elevation.ts`).

**Problem found:** once the posts became solid, a test showed that some traffic lights had always stood on the
asphalt, where an avenue bends. As a drawing nobody noticed; now cars would crash into them in a race. The
server moves them to the side until they are off the road.

**To try:** in `CityTest`, `aCarNeverGetsStuckInTheCity` drives 60 cars at random. Change the four attempts of
`holdAtBarrier` to one. Does it still pass?

**Damage:** the server only says three things in each `Snapshot`: how many hard hits the car took, which
side the last one came from and how strong it was. A counter is safer than a "crashed now" flag: if the
page misses one message, the number in the next one still tells that something happened. The dent is
made on the screen (`damage.ts`). All cars of a model share one body, so nothing is bent for real: the
vertex shader, the part that places each point, pushes the points near the hit inwards. Each car has its
own short list of hits. In the traffic, where one order draws many cars, each car carries its dent as
an extra number beside its position (an *instanced attribute*).

**Waves:** `waves.ts` has one formula that gives the height of the sea for a place and a moment. The
vertex shader uses it for the shape and the fragment shader, which colours each dot, asks it again to
know where the foam goes. The sound reads the same clock, so a wave is heard when it breaks.

**How a wave breaks:** a real wave falls because, in shallow water, its foot slows down and its top does not. A
height for each place cannot show that: the top has to be *ahead* of the foot, with air below. So the formula
moves each point forward as well as up. It counts how far the wave has travelled since it began to break:
first the crest leans, then the lip is thrown forward and falls, and then it becomes a roll of white water that
loses strength up to the sand. The break starts at one place and runs along the crest, as on a real beach.
The spray is 16,000 dots moved by the graphics card, from the clock alone: nothing is stored about each drop.

**The surface of the water** comes from two pictures that repeat without a seam. `water-relief` holds the
slope of small ripples: thousands of little waves added up with an FFT (*fast Fourier transform*), as film
oceans are made. The shader reads it at three sizes, each moving its own way, so the eye never finds the
repetition. `foam` holds a lace and bubbles; "how much foam is here" decides how much of the lace is filled,
so the foam opens and closes instead of just fading. On the sand, a formula says how far each wave climbs at
each point, and the water beyond it is not drawn: that is the ragged edge.

**Problem found:** the edge of the sea was a perfectly straight line, because the water was a flat plate that
ended there. Now it goes on over the sand as a thin, transparent sheet.

**Problem found:** two pieces of shader used the same variable name, and the body of every car
disappeared. The build does not catch this kind of error: set `checkShaderErrors` to `true` in
`scene.ts` while editing shaders, and look at the game.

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
the speakers, like cables between boxes. `samples.ts` lists the recordings and `sound.ts` plays them.

| Sound | How it is made |
|---|---|
| engine | real engines recorded at several revs, each one a loop; the two closest to the current revs play together, slightly faster or slower |
| each car's voice | three families: old V8, turbo and exotic (V8, V10 and V12); the number of cylinders shifts the note |
| gear change | a very short cut in the power, a click, a bang in the exhaust and the turbo letting the air out |
| tyres | a recorded burnout and a squeal, higher when the car is faster |
| nitro | recorded compressed air |
| wind | the only noise still made in code, through a wide filter |
| collision | a thud, and then metal or broken glass depending on the force |
| sea | a steady roar, plus one recording of a breaking wave for each wave on the screen; both fade with distance |
| music by the sea | its own volume goes down from the avenue to the water (*ducking*, what a radio does when someone speaks); measured at the water, the sea is about 19 dB above the music |
| rivals | only the 4 closest; each on its side, changing pitch as it passes (Doppler effect) |
| street | an echo made of noise that fades away (convolution) |

A limiter at the end holds the peaks when everything sounds at once.

**Problem found:** the first version was too loud and distorted. We recorded a lap on
autopilot and measured it: the level fell from -8.5 to -19 LUFS (the unit of perceived
loudness), with no peak above the limit and still at 60 frames per second.

**Problem found:** engines made in code sounded fake. A real engine is never perfectly regular,
and that is hard to invent, so we changed to recordings. A recording of someone revving goes up
and down all the time, and a loop needs a steady note. A Python script measured the note at every
instant, stretched the recording until it was steady, and sewed the pieces where the waves fit.

**Second problem:** the first mix was too low (110 to 300 Hz), which small speakers can barely play.
We compared it with the original recordings and moved it to where they are (300 to 600 Hz).
