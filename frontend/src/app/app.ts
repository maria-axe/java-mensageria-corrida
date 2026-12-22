import { Component, ElementRef, OnDestroy, afterNextRender, computed, signal, viewChild } from '@angular/core';
import { Scene3D, RaceState, Measures } from './scene';
import { remember, recall } from './memory';
import { GARAGE } from './garage';
import { ARCS, MARKS, SEGMENTS, digits, needleTransform, revs } from './dashboard';
import { SONGS, Sound, VOLUMES } from './sound';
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
  readonly layout = signal('');
  readonly thumbnails = signal<string[]>([]);
  readonly backdrop = signal(''); // the picture from the last visit, while the city loads
  private openedAt = 0;
  readonly segments = SEGMENTS;
  readonly display = computed(() => digits(this.speed()));
  readonly needle = computed(() => needleTransform(this.rpm()));
  readonly arcs = ARCS;
  readonly marks = MARKS;
  readonly startLine = signal({ x: 0, y: 0 });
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
  private shore = 0;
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
      const reply = await fetch('/api/track');
      if (!reply.ok) throw new Error(String(reply.status));
      const measures: Measures = await reply.json();
      this.notice.set('Loading the track...');
      this.scene = await Scene3D.create(this.canvas().nativeElement, measures);
      this.scene.choose(0);
      this.applyGraphics();
      await this.scene.prepare();
      this.layout.set(measures.line.map((p) => `${p.x},${p.y}`).join(' '));
      this.startLine.set(measures.line[0]);
      this.shore = Math.max(...measures.line.map((p) => p.y));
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

  /** The race (and the countdown) only starts when the player clicks Start. */
  startRace(): void {
    if (this.started() || !this.ready()) return;
    this.started.set(true);
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame((t) => this.draw(t));
    this.notice.set('Connecting...');
    this.sound.startRace();
    this.connect();
  }

  private connect(): void {
    this.socket = new WebSocket(`ws://${location.host}/ws/race`);
    this.socket.onopen = () => this.notice.set('');
    this.socket.onclose = () => this.notice.set('Connection lost. Reload the page.');
    this.socket.onmessage = (message) => {
      const state: RaceState = JSON.parse(message.data);
      this.playback.receive(state);
      const index = state.cars.findIndex((photo) => photo.number === 0);
      const me = state.cars[index];
      const hasMoved = this.place() !== index + 1;
      this.place.set(index + 1);
      this.total.set(state.cars.length);
      if (this.messages % 2 === 0) { // the map spins with the car, always with the front facing up
        const degrees = -90 - (me.angle * 180) / Math.PI;
        this.mapSpin.set(`rotate(${degrees.toFixed(1)}) translate(${-me.x.toFixed(0)} ${-me.y.toFixed(0)})`);
        this.onMap.set(state.cars.filter((f) => f.number !== 0)
          .map((f) => ({ number: f.number,
            where: `translate(${Math.round(f.x)} ${Math.round(f.y)}) rotate(${Math.round(90 + (f.angle * 180) / Math.PI)})` })));
      }
      if (this.messages++ % 12 === 0 || hasMoved) { // five lines, always with you in the middle
        const from = Math.max(0, Math.min(index - 2, state.cars.length - 5));
        this.rivals.set(this.placements(state).slice(from, from + 5));
      }
      this.raceLaps.set(state.raceLaps);
      this.currentLap.set(Math.min(me.laps + 1, state.raceLaps));
      if (state.countdown === 0 && !state.over) {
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
        const nearSea = Math.max(0, 1 - (this.shore - me.y) / 1200); // the beach is at the bottom of the map
        this.sound.update(state.cars, this.controls.accelerate, state.countdown, state.over, nearSea);
      }
      this.nitro.set(Math.round(me.nitro * 100));
      this.nitroOn.set(me.nitroOn);
      this.drifting.set(me.drifting);
      this.tyre.set(Math.round((1 - me.wear) * 100));
      this.pitNotice.set(me.inPit ? 'In the pit: changing tyres...'
        : me.pitRequested ? 'Pit called: stop when you complete the lap' : '');
      if (state.countdown > 0) this.highlight.set(String(state.countdown));
      else this.highlight.set(!state.over && performance.now() - this.startedAt < 900 ? 'Go!' : '');
      // the result does not change after the end: building the list once is enough
      if (state.over && this.podium().length === 0) {
        this.podium.set(this.placements(state));
      }
    };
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
    if (pressed && code === 'Enter' && !this.started()) {
      event.preventDefault(); // otherwise the focused button would be clicked too
      this.startRace();
    }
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
    this.sound.pause(false);
    this.socket?.send('resume');
    this.frame = requestAnimationFrame((t) => this.draw(t));
  }

  /** Ends the race, on the server too, and goes back to the showroom without reloading the page. */
  backToMenu(): void {
    cancelAnimationFrame(this.frame);
    if (this.socket) {
      this.socket.onmessage = this.socket.onclose = this.socket.onopen = null;
      this.socket.close(); // Java ends the bot threads
      this.socket = undefined;
    }
    Object.assign(this.controls, LOOSE);
    this.playback.clear();
    this.startedAt = this.messages = 0;
    this.time.set('0:00.0');
    this.podium.set([]);
    this.rivals.set([]);
    this.onMap.set([]);
    for (const text of [this.highlight, this.pitNotice, this.notice]) text.set('');
    for (const flag of [this.paused, this.panelOpen, this.nitroOn, this.drifting, this.started]) flag.set(false);
    this.scene?.reset();
    this.sound.backToMenu();
    this.present(performance.now());
  }

  raceAgain(): void {
    this.backToMenu();
    this.startRace();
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
