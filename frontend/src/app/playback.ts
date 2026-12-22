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
    return { ...b, cars: b.cars.map((snapshot) => between(a.cars.find((f) => f.number === snapshot.number) ?? snapshot, snapshot, t)) };
  }
}

function between(a: Snapshot, b: Snapshot, t: number): Snapshot {
  const bend = Math.atan2(Math.sin(b.angle - a.angle), Math.cos(b.angle - a.angle));
  return {
    ...b, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
    angle: a.angle + bend * t, slip: a.slip + (b.slip - a.slip) * t,
  };
}
