# Blackout Run

A 3D street race in the browser, built to **study concurrency, Kafka and RabbitMQ**.
You drive against 10 bots, and everything that happens on the road becomes messages
that other programs read and handle.

![Car selection menu](docs/img/inicio.png)
![Night race through streets inspired by Rio](docs/img/corrida.png)
![Handbrake drift](docs/img/derrapagem.png)

> The game interface, the code and the documents in `docs/` and `specs/` are in Portuguese.

## What is inside

| Part | What it does | Concept |
|---|---|---|
| Race | streets of a city inspired by Rio, 10 cars, 3 laps, collisions, podium | threads, immutable state |
| Pause | freezes every bot and the race clock | `volatile` flag shared by threads |
| Telemetry | every car reports its position and speed | in-memory queue, Kafka |
| Standings | rebuilds the result by reading the history | replay |
| Referee | flags shortcuts and impossible speeds | consumer groups and offsets |
| Pit stop | requests handled by mechanics | RabbitMQ, ack, dead letter queue |
| Simulator | thousands of cars with no screen | load and measurement |
| Behind the scenes | a panel showing the path of each event | visualization |

```
Angular  <── WebSocket ──>  Spring Boot
                               │
              in-memory queue ─┼──> Kafka ──> Standings
                               │         └──> Referee
                               └──> RabbitMQ ──> Mechanics ──> reply
```

**Stack:** Java 17, Spring Boot, Angular, Three.js, Kafka, RabbitMQ and Docker.

## Requirements
- Java 17 or newer, and Maven
- Node 20.19+, 22.12+ or 24+, with npm
- Docker with Docker Compose

## Running

Use one terminal per step, starting from the project folder.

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
    mvn -q compile exec:java -Dexec.mainClass=faisca.boxes.Mecanicos

Open **http://localhost:4200**.

| Key | Action |
|---|---|
| ← → (in the menu) | choose the car |
| Enter (in the menu) | start the race |
| ↑ or W | accelerate |
| ↓ or S | brake and reverse |
| ← → or A D | steer |
| Space + steering | handbrake: drifts and fills the nitro |
| Shift or N | nitro (while accelerating) |
| Esc or P | pause: resume, restart, graphics or back to the menu |
| B | call a pit stop (stop when you complete the lap) |

**Graphics levels**, in the menu or while paused: *Bonito* (best looking, 60 fps),
*Leve* (lighter, 60 fps) and *Economia* (30 fps, for a computer that runs hot).

The first visit stores a picture of the menu in the browser, so the next reload shows it
right away while the 3D city loads behind it.

## Optional programs

They all run inside `backend/`, with `mvn -q compile exec:java -Dexec.mainClass=...`:

| Class | Purpose |
|---|---|
| `faisca.classificacao.Classificacao` | standings read from Kafka |
| `faisca.fiscal.Fiscal` | the race referee |
| `faisca.fiscal.Trapaceiro` | sends fake events for the referee to catch |
| `faisca.simulador.Simulador` | load measurement; `-Dexec.args=simples` or `kafka` |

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
| 4. Kafka down | `docker compose stop kafka` during the race | Does the race freeze? Check `/api/telemetria`. |
| 5. Late referee | close the referee, race, then open it | Where does it continue from? |
| 6. Replay | close and open the standings | Why does the result repeat? |
| 7. Load | run the simulator with no argument, with `simples` and with `kafka` | Where does each version fail? |

After mission 4: `docker compose up -d --wait`.

## Stopping
Ctrl+C in each terminal, then `docker compose stop`.

## Credits
Nine cars are original designs, made in code and inspired by the style of classics; the
project is not affiliated with any car maker. The Faísca GT and the wheels of every car
come from the "Car Concept" model (Khronos Group and authors, CC BY 4.0), modified. The
ground textures come from Poly Haven (CC0). Details in
[`frontend/public/CREDITOS.md`](frontend/public/CREDITOS.md).

## Learn more
- [`docs/entrevista.md`](docs/entrevista.md): how to explain the project
- [`docs/guia-de-estudo.md`](docs/guia-de-estudo.md): step by step, with measurements
- [`specs/`](specs/): requirements, design and tasks
