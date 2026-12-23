import { Component, ElementRef, OnDestroy, afterNextRender, computed, signal, viewChild } from '@angular/core';
import { Scene3D, RaceState, Measures } from './scene';
import { remember, recall } from './memory';
import { GARAGE } from './garage';
import { ARCS, MARKS, SEGMENTS, digits, needleTransform, revs } from './dashboard';
import { SONGS, Sound, VOLUMES } from './sound';
import { route } from './gps';
import { Playback } from './playback';

const LOOSE = { accelerate: false, brake: false, left: false, right: false,
  handbrake: false, nitro: false, pit: false };

const KEYS: Record<string, keyof typeof LOOSE> = {
  Space: 'handbrake', ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyN: 'nitro',
  KeyB: 'pit',
  ArrowUp: 'accelerate', KeyW: 'accelerate',
  ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
};

// each level uses less of the graphics card than the previous one
const GRAPHICS = [
  { name: 'High', lite: false, fps: 60 },
  { name: 'Light', lite: true, fps: 60 },
  { name: 'Saver', lite: true, fps: 30 },
];
const NEIGHBORS = [-2, -1, 0, 1, 2];

interface Placement { number: number; rank: number; name: string; distance: string }

interface Step {
  number: number; time: number; tool: string; subject: string;
  title: string; explanation: string;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.css',
  host: {
    '(window:keydown)': 'onKey($event, true)',
    '(window:keyup)': 'onKey($event, false)',
    '(window:pointerdown)': 'unlockSound()',
    '(window:blur)': 'leave()',
    '(window:focus)': 'comeBack()',
    '(document:visibilitychange)': 'leave()',
    '(window:resize)': 'resize()',
  },
})
export class App implements OnDestroy {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('screen');
  private readonly controls = { ...LOOSE };
  private scene?: Scene3D;
  private socket?: WebSocket;
  private readonly playback = new Playback();
  private nextFrame = 0;
  private frame = 0;

  // signals: Angular only updates the text when the value changes
  readonly garage = GARAGE;
  readonly car = signal(0);
  readonly started = signal(false);
  readonly paused = signal(false);
  private pausedAt = 0;
  private readonly level = signal(Number(localStorage.getItem('graphics') ?? 0) % GRAPHICS.length);
  readonly graphics = computed(() => GRAPHICS[this.level()]);
  /** The five cars in the showroom, with the chosen one in the middle. The list wraps around. */
  readonly showroom = computed(() => NEIGHBORS.map((step) => {
    const index = (this.car() + step + GARAGE.length) % GARAGE.length;
    return { index, step, name: GARAGE[index].name, photo: this.thumbnails()[index] };
  }));
  readonly ready = signal(false);
  private city?: Measures;
  private stage = 0;
  /** Which race is on, or -1 in the open city. */
  readonly race = signal(-1);
  /** Which race point the car is at, or -1. */
  readonly near = signal(-1);
  readonly mapOpen = signal(false);
  readonly destination = signal(-1);
  readonly races = signal<{ name: string; wide: boolean; x: number; y: number; points: string }[]>([]);
  readonly streets = signal('');
  readonly back = signal<{ x: number; y: number } | null>(null);
  /** Where to return to the route, on the round map; far away, it stays on the rim. */
  readonly backMark = computed(() => this.back() && this.onRim(this.back()!).where);
  /** Police on the map. */
  readonly patrols = signal<{ number: number; x: number; y: number }[]>([]);
  readonly me = signal({ x: 0, y: 0, degrees: 0 });
  /** The race flags on the round map: those far away stay on the rim, showing the direction. */
  readonly flags = computed(() => this.races().map((race) => this.onRim(race)));
  readonly path = computed(() => {
    const race = this.races()[this.destination()];
    return race && this.city ? route(this.city, this.me(), race).map((p) => `${p.x.toFixed(0)},${p.y.toFixed(0)}`).join(' ') : '';
  });
  readonly thumbnails = signal<string[]>([]);
  readonly backdrop = signal(''); // the picture from the last visit, while the city loads
  private openedAt = 0;
  readonly segments = SEGMENTS;
  readonly display = computed(() => digits(this.speed()));
  readonly needle = computed(() => needleTransform(this.rpm()));
  readonly arcs = ARCS;
  readonly marks = MARKS;
  readonly mapSpin = signal('');
  readonly currentLap = signal(1);
  readonly raceLaps = signal(3);
  readonly time = signal('0:00.0');
  readonly rivals = signal<Placement[]>([]);
  private startedAt = 0;
  readonly onMap = signal<{ number: number; where: string }[]>([]);
  readonly place = signal(0);
  readonly total = signal(0);
  private messages = 0;
  readonly tyre = signal(100);
  readonly pitNotice = signal('');
  readonly panelOpen = signal(false);
  readonly panelPaused = signal(false);
  readonly steps = signal<Step[]>([]);
  private lastStep = 0;
  private fetching = false;
  private readonly clock = setInterval(() => void this.fetchSteps(), 500);
  readonly highlight = signal('');
  readonly podium = signal<Placement[]>([]);
  readonly speed = signal(0);
  readonly gear = signal('N');
  readonly rpm = signal(0);
  readonly nitro = signal(0);
  readonly nitroOn = signal(false);
  readonly drifting = signal(false);
  readonly notice = signal('Connecting...');
  readonly song = signal<typeof SONGS[number] | null>(null);
  private songTimer = 0;
  private readonly sound = new Sound((song) => {
    this.song.set(song);
    clearTimeout(this.songTimer);
    this.songTimer = window.setTimeout(() => this.song.set(null), 5000);
  });
  readonly volumes = VOLUMES;
  readonly musicVolume = signal(Number(localStorage.getItem('music') ?? 2) % VOLUMES.length);
  readonly effectsVolume = signal(Number(localStorage.getItem('effects') ?? 3) % VOLUMES.length);

  constructor() {
    afterNextRender(() => void this.recallLastVisit().then(() => this.begin()));
  }

  private async recallLastVisit(): Promise<void> {
    const [backdrop, ...cars] = await Promise.all(
      [recall('menu'), ...GARAGE.map((design) => recall(design.name))]);
    if (!backdrop) return;
    const picture = new Image();
    picture.src = backdrop;
    await picture.decode().catch(() => undefined);
    this.backdrop.set(backdrop);
    this.thumbnails.set(cars.map((photo) => photo ?? ''));
    // building the city keeps the whole browser busy: let the picture reach the screen first
    await new Promise((ready) => setTimeout(ready, 60));
  }

  /** First drawing of the menu: replaces the old picture with the real city and stores a new one. */
  private async firstDraw(): Promise<void> {
    this.openedAt = performance.now();
    this.scene!.showCar(0);
    this.canvas().nativeElement.toBlob((photo) => { if (photo) void remember('menu', photo); }, 'image/webp', 0.85);
    this.ready.set(true);
    this.notice.set('');
    this.backdrop.set('');
    this.present(this.openedAt);
    const photos = await this.scene!.photographCars();
    this.thumbnails.set(photos.map((photo) => URL.createObjectURL(photo)));
    photos.forEach((photo, i) => void remember(GARAGE[i].name, photo));
  }

  private async begin(): Promise<void> {
    try {
      const reply = await fetch('/api/city');
      if (!reply.ok) throw new Error(String(reply.status));
      const measures: Measures = await reply.json();
      this.notice.set('Loading the city...');
      this.scene = await Scene3D.create(this.canvas().nativeElement, measures);
      this.scene.choose(0);
      this.applyGraphics();
      await this.scene.prepare();
      this.city = measures;
      this.races.set(measures.races.map(({ name, width, line }) => ({ name, wide: width > measures.asphaltWidth, ...line[0], points: line.map((p) => `${p.x},${p.y}`).join(' ') })));
      this.streets.set([...measures.streets, ...measures.ramps].map((s) => `M${s.x1} ${s.y1}L${s.x2} ${s.y2}`).join('')
        + measures.beach.entrances.map((x) => `M${x} ${this.shoreOf(measures)}V${measures.beach.y1}`).join(''));
      await this.firstDraw();
    } catch {
      this.notice.set('Server is down. Start the back end and reload the page.');
    }
  }

  /** 144 or 165 Hz screens ask for too many frames; skipping some spares the graphics card. */
  private timeToDraw(nowMs: number, fps: number): boolean {
    if (nowMs < this.nextFrame - 2) return false;
    this.nextFrame = Math.max(this.nextFrame + 1000 / fps, nowMs);
    return true;
  }

  private present(time: number): void {
    // with another window in front, half the pace is enough
    if (this.timeToDraw(time, document.hasFocus() ? this.graphics().fps : 30)) this.scene?.showCar(time - this.openedAt);
    this.frame = requestAnimationFrame((t) => this.present(t));
  }

  /** The placements, with the distance to you in metres (8 units = 1 metre). */
  private placements(state: RaceState): Placement[] {
    const me = state.cars.find((f) => f.number === 0)!;
    return state.cars.map((f, i) => {
      const meters = Math.round((f.travelledDistance - me.travelledDistance) / 8);
      return { number: f.number, rank: i + 1,
        name: f.number === 0 ? 'You' : `Bot ${f.number}`,
        distance: f.number === 0 ? '' : `${meters > 0 ? '+' : ''}${meters} m` };
    });
  }

  /** Goes to the next car (1) or to the previous one (-1). */
  changeCar(step: number): void {
    if (this.started() || !this.ready()) return;
    this.car.update((c) => (c + step + GARAGE.length) % GARAGE.length);
    this.scene?.choose(this.car());
    this.sound.choose(this.car());
  }

  /** Leaves the showroom and goes out into the city. */
  start(): void {
    if (this.started() || !this.ready()) return;
    this.started.set(true);
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame((t) => this.draw(t));
    this.notice.set('Connecting...');
    this.sound.drive();
    this.connect();
  }

  private connect(): void {
    this.socket = new WebSocket(`ws://${location.host}/ws/race`);
    this.socket.onopen = () => this.notice.set('');
    this.socket.onclose = () => this.notice.set('Connection lost. Reload the page.');
    this.socket.onmessage = (message) => {
      const state: RaceState = JSON.parse(message.data);
      if (state.stage !== this.stage) this.newStage(state);
      this.playback.receive(state);
      const index = state.cars.findIndex((photo) => photo.number === 0);
      const me = state.cars[index];
      const hasMoved = this.place() !== index + 1;
      this.place.set(index + 1);
      this.total.set(state.cars.length);
      if (this.messages % 2 === 0) { // the map spins with the car, always with the front facing up
        const degrees = -90 - (me.angle * 180) / Math.PI;
        this.me.set({ x: me.x, y: me.y, degrees });
        this.mapSpin.set(`rotate(${degrees.toFixed(1)}) translate(${-me.x.toFixed(0)} ${-me.y.toFixed(0)})`);
        this.patrols.set(state.traffic.filter((v) => v.kind === 'POLICE').map((v) => ({ number: v.number, x: Math.round(v.x), y: Math.round(v.y) })));
        this.onMap.set(state.cars.filter((f) => f.number !== 0)
          .map((f) => ({ number: f.number,
            where: `translate(${Math.round(f.x)} ${Math.round(f.y)}) rotate(${Math.round(90 + (f.angle * 180) / Math.PI)})` })));
      }
      if (this.messages++ % 12 === 0 || hasMoved) { // five lines, always with you in the middle
        const from = Math.max(0, Math.min(index - 2, state.cars.length - 5));
        this.rivals.set(this.placements(state).slice(from, from + 5));
      }
      if (this.destination() >= 0 && state.near === this.destination()) this.destination.set(-1); // arrived
      this.near.set(state.near);
      this.raceLaps.set(state.raceLaps);
      this.currentLap.set(Math.min(me.laps + 1, state.raceLaps));
      if (state.race >= 0 && state.countdown === 0 && !state.over) {
        this.startedAt ||= performance.now();
        const s = (performance.now() - this.startedAt) / 1000;
        this.time.set(`${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`);
      }
      const kmh = Math.round(Math.abs(me.speed) * 30);
      this.speed.set(kmh);
      const { gear, rpm } = revs(kmh);
      this.gear.set(me.speed < -0.1 ? 'R' : kmh === 0 ? 'N' : String(gear));
      this.rpm.set(Math.round(rpm));
      if (this.messages % 2 === 0) {
        const toWater = this.city!.beach.y2 - me.y; // the beach is at the bottom of the map
        this.sound.update(state.cars, state.traffic, this.controls.accelerate, state.countdown, state.over, toWater);
      }
      this.nitro.set(Math.round(me.nitro * 100));
      this.nitroOn.set(me.nitroOn);
      this.drifting.set(me.drifting);
      this.tyre.set(Math.round((1 - me.wear) * 100));
      this.back.set(state.back);
      this.pitNotice.set(state.back ? 'Off the route: go back to the red mark on the map' : me.inPit ? 'In the pit: changing tyres...'
        : me.pitRequested ? 'Pit called: stop when you complete the lap' : '');
      if (state.countdown > 0) this.highlight.set(String(state.countdown));
      else this.highlight.set(state.race >= 0 && !state.over && performance.now() - this.startedAt < 900 ? 'Go!' : '');
      // the result does not change after the end: building the list once is enough
      if (state.over && this.podium().length === 0) {
        this.podium.set(this.placements(state));
      }
    };
  }

  private shoreOf(m: Measures): number {
    return Math.max(...m.streets.map((s) => s.y2));
  }

  /** The server moved the car: into a race or back to the city. */
  private newStage(state: RaceState): void {
    this.stage = state.stage;
    this.race.set(state.race);
    this.clearRace();
    this.scene?.enter(state.race);
    this.sound.newStage();
  }

  private clearRace(): void {
    this.back.set(null);
    this.playback.clear();
    this.startedAt = this.messages = 0;
    this.time.set('0:00.0');
    for (const list of [this.podium, this.rivals, this.onMap, this.patrols]) list.set([]);
    for (const text of [this.highlight, this.pitNotice, this.notice]) text.set('');
  }

  /** At a race point: starts that race. Inside a race: starts it again. */
  enterRace(which: number): void {
    if (which < 0) return;
    this.resume();
    this.order(`race ${which}`);
  }

  leaveRace(): void {
    this.resume();
    this.order('roam');
  }

  private order(text: string): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(text);
  }

  toggleMap(): void {
    if (this.mapOpen()) this.resume();
    else if (this.race() < 0) {
      this.pause();
      this.mapOpen.set(this.paused());
    }
  }

  /** Marks (or unmarks) the way on the map. */
  goTo(which: number): void {
    this.destination.update((old) => (old === which ? -1 : which));
  }

  private onRim(p: { x: number; y: number }): { where: string; meters: number } {
    const { x, y, degrees } = this.me(), turn = (degrees * Math.PI) / 180;
    const dx = p.x - x, dy = p.y - y, distant = Math.hypot(dx, dy), scale = Math.min(1, 760 / (distant || 1));
    return { where: `translate(${((dx * Math.cos(turn) - dy * Math.sin(turn)) * scale).toFixed(0)} ${((dx * Math.sin(turn) + dy * Math.cos(turn)) * scale).toFixed(0)})`,
      meters: Math.round(distant / 8) };
  }

  private draw(nowMs: number): void {
    if (this.timeToDraw(nowMs, this.graphics().fps)) {
      const state = this.playback.at(nowMs);
      if (state) this.scene?.draw(state, nowMs);
    }
    this.frame = requestAnimationFrame((t) => this.draw(t));
  }

  onKey(event: Event, pressed: boolean): void {
    const code = (event as KeyboardEvent).code;
    if (pressed) this.unlockSound();
    if (pressed && code === 'KeyT' && !(event as KeyboardEvent).repeat) this.sound.nextSong();
    if (pressed && code === 'Enter' && (!this.started() || (this.near() >= 0 && !this.paused()))) {
      event.preventDefault(); // otherwise the focused button would be clicked too
      if (this.started()) this.enterRace(this.near());
      else this.start();
    }
    if (pressed && code === 'KeyM' && this.started() && !(event as KeyboardEvent).repeat) this.toggleMap();
    if (pressed && (code === 'Escape' || code === 'KeyP') && !(event as KeyboardEvent).repeat) this.togglePause();
    if (this.paused()) return;
    const control = KEYS[(event as KeyboardEvent).code];
    if (!control) return;
    if (!this.started()) { // before the start, the arrows choose the car
      if (pressed && control === 'left') this.changeCar(-1);
      if (pressed && control === 'right') this.changeCar(1);
      return;
    }
    event.preventDefault();
    if (this.controls[control] !== pressed) {
      this.controls[control] = pressed;
      this.send();
    }
  }

  togglePanel(button: HTMLElement): void {
    this.panelOpen.update((isOpen) => !isOpen);
    button.blur(); // gives the keyboard back to the race
  }

  togglePanelPause(button: HTMLElement): void {
    this.panelPaused.update((p) => !p);
    button.blur();
  }

  private async fetchSteps(): Promise<void> {
    if (!this.panelOpen() || this.panelPaused() || this.fetching) return;
    this.fetching = true;
    try {
      const reply = await fetch(`/api/backstage?since=${this.lastStep}`);
      const newest: Step[] = reply.ok ? await reply.json() : [];
      if (newest.length && !this.panelPaused()) {
        this.lastStep = newest[newest.length - 1].number;
        // newest on top
        this.steps.update((older) => [...newest.reverse(), ...older].slice(0, 40));
      }
    } catch {
      // server down: the connection notice is already on screen
    } finally {
      this.fetching = false;
    }
  }

  togglePause(): void {
    if (this.paused()) this.resume();
    else this.pause();
  }

  /** Stops the server and the screen. The last frame stays visible, at no cost. */
  pause(): void {
    if (!this.started() || this.paused() || this.podium().length || this.socket?.readyState !== WebSocket.OPEN) return;
    this.releaseAll();
    this.socket.send('pause');
    this.pausedAt = performance.now();
    this.paused.set(true);
    this.sound.pause(true);
    cancelAnimationFrame(this.frame);
  }

  resume(): void {
    if (!this.paused()) return;
    if (this.startedAt) this.startedAt += performance.now() - this.pausedAt; // the stopwatch stopped too
    this.paused.set(false);
    this.mapOpen.set(false);
    this.sound.pause(false);
    this.socket?.send('resume');
    this.frame = requestAnimationFrame((t) => this.draw(t));
  }

  /** Ends the session, on the server too, and goes back to the showroom without reloading the page. */
  backToMenu(): void {
    cancelAnimationFrame(this.frame);
    if (this.socket) {
      this.socket.onmessage = this.socket.onclose = this.socket.onopen = null;
      this.socket.close(); // Java ends the bot threads
      this.socket = undefined;
    }
    Object.assign(this.controls, LOOSE);
    this.clearRace();
    this.race.set(-1);
    this.near.set(-1);
    this.destination.set(-1);
    this.stage = 0;
    for (const flag of [this.paused, this.mapOpen, this.panelOpen, this.nitroOn, this.drifting, this.started]) flag.set(false);
    this.scene?.reset();
    this.sound.backToMenu();
    this.present(performance.now());
  }

  changeGraphics(): void {
    this.level.update((n) => (n + 1) % GRAPHICS.length);
    localStorage.setItem('graphics', String(this.level()));
    this.applyGraphics();
  }

  /** Browsers only allow sound after the first click or key. */
  unlockSound(): void {
    this.sound.setVolumes(VOLUMES[this.musicVolume()].gain, VOLUMES[this.effectsVolume()].gain);
    this.sound.unlock();
  }

  changeVolume(which: 'music' | 'effects'): void {
    const volume = which === 'music' ? this.musicVolume : this.effectsVolume;
    volume.update((n) => (n + 1) % VOLUMES.length);
    localStorage.setItem(which, String(volume()));
    this.unlockSound();
  }

  private applyGraphics(): void {
    if (!this.scene) return;
    this.scene.adjust(this.graphics().lite);
    this.scene.limit = 1400 / this.graphics().fps;
    this.resize();
  }

  /** Switched window or tab: the race waits. */
  leave(): void {
    this.releaseAll();
    if (!document.hidden && document.hasFocus()) return;
    this.pause();
    this.sound.sleep(true);
  }

  comeBack(): void {
    this.sound.sleep(false);
  }

  releaseAll(): void {
    Object.assign(this.controls, LOOSE);
    this.send();
  }

  resize(): void {
    this.scene?.resize(window.innerWidth, window.innerHeight);
    if (!this.paused()) return;
    const state = this.playback.at(performance.now()); // resizing erases the still picture
    if (state) this.scene?.draw(state, performance.now());
  }

  private send(): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(this.controls));
    }
  }

  ngOnDestroy(): void {
    clearInterval(this.clock);
    cancelAnimationFrame(this.frame);
    this.socket?.close();
    this.scene?.destroy();
    this.sound.destroy();
  }
}
