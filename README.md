# Blackout Horizon

An open-world 3D street racing game in the browser, built to **study concurrency, Kafka and RabbitMQ**.
You drive freely around the city, find a race point and race against 10 bots. During a
race, each car's telemetry and pit stops become messages that other programs read and handle.

![Car selection menu](docs/img/menu.png)
![Free roam, with a race point ahead](docs/img/city.png)
![Driving on the beach, by the water](docs/img/beach.png)
![Raised expressway between towers, with road signs of Rio and neon](docs/img/expressway.png)
![Tunnel on the expressway](docs/img/tunnel.png)
![City traffic on the beach avenue](docs/img/traffic.png)
![City map with the route to a race](docs/img/map.png)
![Night race through streets inspired by Rio](docs/img/race.png)
![Handbrake drift](docs/img/drift.png)
![Backstage panel during a pit stop](docs/img/backstage.png)

## What is inside

| Part | What it does | Concept |
|---|---|---|
| Open city | free roam on streets, sidewalks and the whole beach, lampposts that fall when hit, race points on the street and on the map, a route to follow | queue of orders, one owner thread |
| Traffic | 240 cars, taxis, buses and police patrols that obey traffic lights and give way, plus 60 vehicles on the expressway | one thread moving many simple things |
| Races | Shore Circuit (the whole beach avenue), Uptown Circuit and Neon Expressway (six lanes raised on pillars, one way, with the road signs of Rio): 10 bots, 3 laps, collisions, podium | threads, immutable state |
| Graphics | worn asphalt, brick, concrete and rock from photos; car paint with metal flakes; dents, cracked glass and broken pieces after a crash; big waves that rise, curl over and fall into rolling white water with spray, leave a lace of foam and run up the sand; soft reflections and film look | shaders: small programs that run on the graphics card |
| Sound | engines, tyres, collisions and sea from real recordings; each wave is heard when it breaks; five rock songs, which go quiet by the water so the sea takes over | Web Audio API |
| Pause | freezes every bot and the race clock | `volatile` flag shared by threads |
| Telemetry | every car reports its position and speed | in-memory queue, Kafka |
| Standings | rebuilds the result by reading the history | replay |
| Referee | flags shortcuts and impossible speeds | consumer groups and offsets |
| Pit stop | requests handled by mechanics | RabbitMQ, ack, dead letter queue |
| Simulator | thousands of cars with no screen | load and measurement |
| Backstage | a panel showing the path of each event | visualization |

```
Angular  <── WebSocket ──>  Spring Boot
                               │
              in-memory queue ─┼──> Kafka ──> Standings
                               │         └──> Referee
                               └──> RabbitMQ ──> Mechanics ──> reply
```

**Stack:** Java 17, Spring Boot, Angular, Three.js, Kafka, RabbitMQ and Docker.

## Requirements
- Git
- Java 17 or newer, and Maven
- Node 20.19+, 22.12+ or 24+, with npm
- Docker with Docker Compose

## Running

Get the code:

    git clone https://github.com/maria-axe/java-mensageria-corrida.git
    cd java-mensageria-corrida

Then use one terminal per step, each one starting from the project folder. Leave them open while you play.

**1. Kafka and RabbitMQ**

    docker compose up -d --wait

**2. Back end (port 8080)**

    cd backend
    mvn spring-boot:run

**3. Front end (port 4200)**

    cd frontend
    npm install        # first time only
    npm start

**4. Pit mechanics** (without them, the car waits 10 s and leaves with worn tyres)

    cd backend
    mvn -q compile exec:java -Dexec.mainClass=blackout.pits.Mechanics

Open **http://localhost:4200**.

Kafka or RabbitMQ on another machine? Set the environment variables `KAFKA_SERVER` (default
`localhost:9092`) and `RABBITMQ_HOST` (default `localhost`) for the back end and the other programs.

## Playing

1. Choose a car and press Enter: you are in the city, free to go anywhere. There is traffic:
   it stops behind you, honks if you block the way, and gets pushed if you hit it.
   Only what is built stops you: drive on the sidewalks, between the buildings, or cross to the
   beach anywhere. Trees hold, but lampposts fall when you hit them.
2. Look for the beams of light, or press **M** and click a race to see the way there.
3. Inside the ring, press Enter to race. Light arrows show each turn. No street is
   closed: the traffic keeps to the other streets, and if you leave the route, a red mark on
   the map shows where to come back.
4. At the end, race again or go back to the city, from the place where you stopped.

| Key | Action |
|---|---|
| ← → (in the menu) | choose the car |
| Enter | go out into the city (menu); start the race (at a race point) |
| M | city map, in free roam; the flashing dots are police patrols |
| ↑ or W | accelerate |
| ↓ or S | brake and reverse |
| ← → or A D | steer |
| Space + steering | handbrake: drifts and fills the nitro |
| Shift or N | nitro (while accelerating) |
| T | next song |
| Esc or P | pause: resume, restart or leave the race, volumes, graphics or back to the menu |
| B | call a pit stop, in a race (stop when you complete the lap) |

**Graphics levels**, in the menu or while paused: *High* (best looking, 60 fps),
*Light* (no reflections, soft shadows or speed blur, 60 fps) and *Saver* (30 fps, for a computer that runs hot).

**Sound** starts after the first click or key, because browsers do not allow it before.
Music and effects have separate volumes, in the menu or while paused.

The first visit stores a picture of the menu in the browser, so the next reload shows it
right away while the 3D city loads behind it.

## Optional programs

They all run inside `backend/`, with `mvn -q compile exec:java -Dexec.mainClass=...`:

| Class | Purpose |
|---|---|
| `blackout.standings.Standings` | standings read from Kafka |
| `blackout.referee.Referee` | the race referee |
| `blackout.referee.Cheater` | sends fake events for the referee to catch |
| `blackout.simulator.Simulator` | load measurement; `-Dexec.args=simple` or `kafka` |

RabbitMQ dashboard: http://localhost:15672 (user and password `guest`, local use only).

## Tests

    cd backend
    mvn test

## Study missions

| Mission | Do this | Observe and answer |
|---|---|---|
| 1. Pit queue | run the mechanics with `-Dexec.args="1 0"` | How many requests wait? How many cars give up? Why? |
| 2. Dead letters | `-Dexec.args="3 100"` | How many attempts did each request get? |
| 3. Vanishing mechanic | close the mechanics during a tyre change and open them again | What happens to the request with no ack? |
| 4. Kafka down | `docker compose stop kafka` during the race | Does the race freeze? Check `/api/telemetry`. |
| 5. Late referee | close the referee, race, then open it | Where does it continue from? |
| 6. Replay | close and open the standings | Why does the result repeat? |
| 7. Load | run the simulator with no argument, with `simple` and with `kafka` | Where does each version fail? |

After mission 4: `docker compose up -d --wait`.

## Stopping
Ctrl+C in each terminal, then `docker compose stop`.

## Credits
Nine cars are original designs, made in code and inspired by the style of classics; the
project is not affiliated with any car maker. The Ember GT and the wheels of every car
come from the "Car Concept" model (Khronos Group and authors, CC BY 4.0), modified. The
photos of ground, walls, rock and trees, and the night photo that lights the cars, come from
Poly Haven (CC0). The car sounds are public domain
recordings (CC0), mostly from Freesound. The songs are by Zander Noriega
(CC BY 3.0) and Marcelo Fernandez (CC BY 4.0). Details in
[`frontend/public/CREDITS.md`](frontend/public/CREDITS.md).

## Learn more
- [`docs/interview.md`](docs/interview.md): how to explain the project
- [`docs/study-guide.md`](docs/study-guide.md): step by step, with measurements
- [`specs/`](specs/): requirements, design and tasks
