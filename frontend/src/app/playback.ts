import { RaceState, Snapshot } from './scene';

const STEP_MS = 16; // the server sends one state per step

/**
 * Messages arrive at irregular intervals and the screen has its own pace.
 * We keep the latest states and draw one instant behind, between two of them.
 */
export class Playback {
  private readonly states: RaceState[] = [];
  private first = 0; // the number of the state at states[0]
  private position = 0;
  private before = 0;

  clear(): void {
    this.states.length = 0;
    this.first = this.position = 0;
  }

  receive(state: RaceState): void {
    this.states.push(state);
    if (this.states.length > 30) {
      this.states.shift();
      this.first++;
    }
  }

  at(nowMs: number): RaceState | undefined {
    if (!this.states.length) return undefined;
    const last = this.first + this.states.length - 1;
    this.position += Math.min(nowMs - this.before, 100) / STEP_MS;
    this.before = nowMs;
    const ideal = last - 2; // corrects gradually to avoid jolts
    this.position += (ideal - this.position) * (Math.abs(ideal - this.position) > 8 ? 1 : 0.05);
    this.position = Math.max(this.first, Math.min(this.position, last));

    const i = Math.floor(this.position) - this.first;
    const a = this.states[i], b = this.states[Math.min(i + 1, this.states.length - 1)];
    const t = this.position % 1;
    const before = new Map(a.traffic.map((v) => [v.number, v]));
    const traffic = b.traffic.map((v) => {
      const old = before.get(v.number);
      return old && Math.hypot(v.x - old.x, v.y - old.y) < 60 ? { ...v, ...glide(old, v, t) } : v;
    });
    return { ...b, traffic, cars: b.cars.map((snapshot) => between(a.cars.find((f) => f.number === snapshot.number) ?? snapshot, snapshot, t)) };
  }
}

function between(a: Snapshot, b: Snapshot, t: number): Snapshot {
  return { ...b, ...glide(a, b, t), slip: a.slip + (b.slip - a.slip) * t };
}

interface Placed { x: number; y: number; angle: number }
function glide(a: Placed, b: Placed, t: number): Placed {
  const bend = Math.atan2(Math.sin(b.angle - a.angle), Math.cos(b.angle - a.angle));
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: a.angle + bend * t };
}
