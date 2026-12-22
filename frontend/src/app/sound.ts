import { Snapshot } from './scene';
import type { Passing } from './traffic';
import { Engine, GARAGE } from './garage';
import { revs } from './dashboard';

// All the effects are made in code with the browser's Web Audio API: sources (an engine, noise)
// go through filters and volumes until the speakers. Only the songs are files (public/CREDITS.md).

export const VOLUMES = [
  { name: 'Off', gain: 0 }, { name: 'Low', gain: 0.3 }, { name: 'Medium', gain: 0.6 }, { name: 'High', gain: 1 },
];

export const SONGS = [
  { file: 'fight-them-until-we-cant', title: "Fight Them Until We Can't", artist: 'Zander Noriega' },
  { file: 'black-rock', title: 'Black Rock', artist: 'Marcelo Fernandez' },
  { file: 'the-recon-mission', title: 'The Recon Mission', artist: 'Zander Noriega' },
  { file: 'abelian', title: 'Abelian', artist: 'Zander Noriega' },
  { file: 'dragged-through-hellfire', title: 'Dragged Through Hellfire', artist: 'Zander Noriega' },
];

const RECORDED_RPM = 3000; // speed at which the engine loops are written
const IDLE = 0.11;         // of the rev counter, which goes up to 8000
const NEAREST_BOTS = 4;    // each engine costs processing: only the closest ones are heard
const METER = 8;

/** A sound that never stops: only its volume and filter change. */
interface Layer { gain: GainNode; filter: BiquadFilterNode }
interface Voice { source?: AudioBufferSourceNode; tone: BiquadFilterNode; pan: StereoPannerNode; gain: GainNode; car: number; distance: number }

const limit = (v: number) => Math.max(0, Math.min(1, v));

export class Sound {
  private context?: AudioContext; // the browser only allows sound after a click or a key
  private effects!: GainNode;     // volume chosen by the player
  private world!: GainNode;       // zero while paused
  private music!: GainNode;
  private musicTone!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private readonly loops = new Map<Engine, AudioBuffer>();
  private readonly player = new Audio();
  private song = Math.floor(Math.random() * SONGS.length);

  private engine!: { source?: AudioBufferSourceNode; tone: BiquadFilterNode; gain: GainNode; whistle: OscillatorNode; whistleGain: GainNode };
  private bots: Voice[] = [];
  private wind!: Layer;
  private road!: Layer;
  private skid!: Layer;
  private skidHigh!: Layer;
  private nitro!: Layer;
  private sea!: Layer;

  private volumes = { music: 1, effects: 1 };
  private design = GARAGE[0];
  private readonly honking = new Set<number>();
  private racing = false;
  private paused = false;
  private gear = 0;
  private shiftEnd = 0;
  private throttle = false;
  private nitroOn = false;
  private impact = 0;
  private nextCrash = 0;
  private nextWrench = 0;
  private countdown = 0;

  /** Called with each new song, to show its name. */
  constructor(private readonly onSong: (song: typeof SONGS[number]) => void) {
    this.player.onended = () => this.nextSong();
  }

  /** First click or key: builds everything and starts the music. */
  unlock(): void {
    if (this.context) return;
    const c = this.context = new AudioContext({ latencyHint: 'interactive' });
    const master = c.createDynamicsCompressor(); // holds the peaks when everything sounds together
    master.threshold.value = -12;
    master.ratio.value = 12;
    master.attack.value = 0.002;
    const output = c.createGain();
    output.gain.value = 0.55;
    master.connect(output).connect(c.destination);
    this.effects = this.volume(master, 1);
    this.world = this.volume(this.effects, 1);

    // the street gives the sound back, a little later and duller
    const echo = c.createConvolver();
    echo.buffer = this.makeBuffer(1.1, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 5));
    echo.connect(this.volume(this.effects, 0.16));
    this.world.connect(echo);

    this.music = this.volume(master, 0);
    this.musicTone = this.filter(this.music, 'lowpass', 20000);
    c.createMediaElementSource(this.player).connect(this.musicTone);

    this.noise = this.makeBuffer(3, () => Math.random() * 2 - 1);
    this.wind = this.layer('bandpass', 500, 0.5);
    this.road = this.layer('lowpass', 160, 0.7);
    this.skid = this.layer('bandpass', 900, 9);
    this.skidHigh = this.layer('bandpass', 1900, 14);
    this.nitro = this.layer('bandpass', 1400, 0.6);
    this.sea = this.layer('lowpass', 420, 0.3);
    this.swell();
    this.buildEngines();
    this.startEngine();
    this.apply();
    this.playSong();
  }

  setVolumes(music: number, effects: number): void {
    this.volumes = { music, effects };
    this.apply();
  }

  nextSong(): void {
    this.song = (this.song + 1) % SONGS.length;
    if (this.context) this.playSong();
  }

  /** Showroom: the chosen car revs once. */
  choose(car: number): void {
    this.design = GARAGE[car];
    if (!this.context) return;
    this.startEngine();
    const now = this.context.currentTime, { gain, tone, source } = this.engine;
    const rate = source!.playbackRate, base = 8000 / RECORDED_RPM;
    for (const p of [rate, gain.gain, tone.frequency]) p.cancelScheduledValues(now);
    rate.setValueAtTime(IDLE * base, now);
    rate.linearRampToValueAtTime(0.72 * base, now + 0.32);
    rate.exponentialRampToValueAtTime(IDLE * base, now + 1.5);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.12);
    gain.gain.setValueAtTime(0.24, now + 0.35);
    gain.gain.linearRampToValueAtTime(0, now + 1.7);
    tone.frequency.setValueAtTime(700, now);
    tone.frequency.linearRampToValueAtTime(5200, now + 0.32);
    tone.frequency.exponentialRampToValueAtTime(500, now + 1.3);
  }

  /** Out of the showroom and into the street. */
  drive(): void {
    this.racing = true;
    this.paused = false;
    this.newStage();
    if (!this.context) return;
    this.startEngine();
    this.engine.gain.gain.cancelScheduledValues(0);
    this.engine.tone.frequency.cancelScheduledValues(0);
    this.apply();
  }

  /** Entered or left a race: nothing from before counts. */
  newStage(): void {
    this.gear = this.shiftEnd = this.impact = this.countdown = 0;
    this.throttle = this.nitroOn = false;
  }

  backToMenu(): void {
    this.racing = this.paused = false;
    if (!this.context) return;
    this.silence();
    this.fade(this.sea.gain, 0.05);
    this.apply();
  }

  pause(paused: boolean): void {
    this.paused = paused;
    this.apply();
  }

  /** Another window in front: total silence, and no work for the processor. */
  sleep(asleep: boolean): void {
    if (!this.context) return;
    if (asleep) {
      this.player.pause();
      void this.context.suspend();
    } else {
      void this.context.resume();
      if (this.volumes.music) void this.player.play().catch(() => undefined);
    }
  }

  /** Follows the race: called with each state the server sends. */
  update(cars: Snapshot[], traffic: Passing[], accelerating: boolean, countdown: number, over: boolean, nearSea: number): void {
    if (!this.context || !this.racing) return;
    const me = cars.find((f) => f.number === 0)!;
    this.countDown(countdown);
    if (over) {
      this.silence();
      return;
    }
    const kmh = Math.abs(me.speed) * 30, ratio = limit(kmh / 330);
    this.playEngine(kmh, accelerating && !me.inPit, countdown > 0);
    this.playBots([...cars.filter((f) => f.number !== 0 && !f.inPit), ...traffic.map((v) => ({ ...v, number: v.number + 100 }))], me);
    this.playHorns(traffic, me);

    this.fade(this.wind.gain, 0.34 * ratio * ratio);
    this.wind.filter.frequency.value = 350 + 900 * ratio;
    this.fade(this.road.gain, 0.5 * ratio);
    this.fade(this.sea.gain, 0.09 * nearSea);
    this.playSkid(cars, me);
    this.playNitro(me.nitroOn);
    const now = this.context.currentTime;
    if (me.impact > this.impact + 0.08 && now > this.nextCrash) {
      this.nextCrash = now + 0.14;
      this.crash(me.impact);
    }
    this.impact = me.impact;
    if (me.inPit && now > this.nextWrench) {
      this.nextWrench = now + 0.75;
      this.wrench(now);
    }
  }

  destroy(): void {
    this.player.pause();
    void this.context?.close();
  }

  // ---- engines ----

  /**
   * Writes the sound of an engine as it is born: one small explosion per cylinder, in order.
   * More cylinders, more explosions per turn, higher pitch. When they are not all equal, the
   * engine "gallops", like an old V8. The loop plays faster or slower according to the revs.
   */
  private engineLoop(engine: Engine): AudioBuffer {
    const known = this.loops.get(engine);
    if (known) return known;
    const rate = this.context!.sampleRate, cycles = 10;
    const cycle = Math.round((rate * 120) / RECORDED_RPM); // every cylinder fires once in two turns
    const buffer = this.context!.createBuffer(1, cycle * cycles, rate);
    const data = buffer.getChannelData(0), gap = cycle / engine.cylinders;
    for (let n = 0; n < cycles * engine.cylinders; n++) {
      const k = n % engine.cylinders;
      const strength = 1 - (0.3 + 0.7 * engine.rough) * [0, 0.55, 0.1, 0.3, 0.6, 0, 0.45, 0.2][k % 8] + (Math.random() - 0.5) * 0.3;
      const start = Math.round((n + engine.rough * [0, 0.2, 0, -0.16, 0.12, 0, -0.2, 0][k % 8]) * gap) + data.length;
      for (let i = 0; i < gap * 4; i++) {
        const t = i / gap;
        // a sharp crack, the pipe ringing after it, and the hiss of the gas
        data[(start + i) % data.length] += strength * (Math.exp(-t * 9) + 0.45 * Math.exp(-t * 3) * Math.sin(2 * Math.PI * t * 2.3)
          + 0.5 * Math.exp(-t * 4) * (Math.random() * 2 - 1));
      }
    }
    const mean = data.reduce((s, v) => s + v, 0) / data.length;
    const level = Math.sqrt(data.reduce((s, v) => s + (v - mean) ** 2, 0) / data.length);
    for (let i = 0; i < data.length; i++) data[i] = ((data[i] - mean) / level) * 0.25;
    this.loops.set(engine, buffer);
    return buffer;
  }

  private buildEngines(): void {
    const c = this.context!;
    const gain = this.volume(this.world, 0);
    const tone = this.filter(gain, 'lowpass', 900, 0.8);
    const whistleGain = this.volume(this.world, 0); // the turbo
    const whistle = c.createOscillator();
    whistle.connect(whistleGain);
    whistle.start();
    this.engine = { tone, gain, whistle, whistleGain };
    for (let i = 0; i < NEAREST_BOTS; i++) {
      const pan = c.createStereoPanner(), volume = c.createGain();
      volume.gain.value = 0;
      volume.connect(pan).connect(this.world);
      this.bots.push({ tone: this.filter(volume, 'lowpass', 1200), pan, gain: volume, car: -1, distance: 0 });
    }
  }

  private startEngine(): void {
    this.engine.source?.stop();
    const c = this.context!, source = this.loop(this.engineLoop(this.design.engine));
    // the exhaust: a deep body, a growl in the middle, and some distortion
    const drive = c.createWaveShaper();
    drive.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh(((i - 256) / 256) * 3.2 + 0.25) - Math.tanh(0.25));
    drive.connect(this.engine.tone);
    const growl = this.filter(drive, 'peaking', 480, 1.1);
    growl.gain.value = 5;
    const body = this.filter(growl, 'peaking', 110, 0.9);
    body.gain.value = 3 + 4 * this.design.engine.rough;
    source.connect(body);
    this.engine.source = source;
  }

  private playEngine(kmh: number, accelerating: boolean, waiting: boolean): void {
    const c = this.context!, e = this.engine, { gear, rpm } = revs(kmh);
    // on the start line there is no gear in: the revs follow the pedal
    const turns = waiting ? (accelerating ? 0.62 + Math.random() * 0.03 : IDLE) : Math.max(IDLE, rpm / 100);
    this.glide(e.source!.playbackRate, (turns * 8000) / RECORDED_RPM, waiting ? 0.14 : 0.045);
    this.glide(e.tone.frequency, 450 + 1900 * turns + (accelerating ? 3200 * turns + 500 : 0), 0.06);
    if (c.currentTime > this.shiftEnd) this.fade(e.gain, 0.1 + 0.07 * turns + (accelerating ? 0.09 : 0), 0.05);

    const turbo = this.design.engine.turbo ?? 0;
    this.glide(e.whistle.frequency, 2600 + 5200 * turns, 0.15);
    this.fade(e.whistleGain, accelerating ? 0.012 * turbo * turns * turns : 0, 0.12);
    const shifted = gear > this.gear && this.gear > 0;
    const released = this.throttle && !accelerating && turns > 0.5;
    if (shifted) { // a short cut in the power
      this.fade(e.gain, 0.04, 0.012);
      this.shiftEnd = c.currentTime + 0.08;
    }
    if ((shifted || released) && turbo) this.burst({ from: 5200, to: 1500, time: 0.32, gain: 0.2 * turbo, q: 1.2 });
    if (released) { // unburnt fuel pops in the exhaust
      for (let i = 0; i < 4; i++) this.burst({ from: 420, to: 130, time: 0.07, gain: 0.5 * Math.random(), q: 1.5, wait: 0.12 + i * 0.09 + Math.random() * 0.06 });
    }
    this.gear = gear;
    this.throttle = accelerating;
  }

  /** The closest rivals: each one comes from its side, and changes pitch when passing by. */
  private playBots(others: { number: number; x: number; y: number; speed: number }[], me: Snapshot): void {
    const near = others
      .map((f) => ({ f, meters: Math.hypot(f.x - me.x, f.y - me.y) / METER }))
      .filter((b) => b.meters < 90).sort((a, b) => a.meters - b.meters).slice(0, NEAREST_BOTS);
    const free = this.bots.filter((voice) => !near.some((b) => b.f.number === voice.car));
    for (const { f, meters } of near) {
      let voice = this.bots.find((v) => v.car === f.number);
      if (!voice) {
        voice = free.pop()!;
        voice.source?.stop();
        voice.source = this.loop(this.engineLoop(GARAGE[f.number % GARAGE.length].engine));
        voice.source.connect(voice.tone);
        voice.car = f.number;
        voice.distance = meters;
      }
      const leaving = (meters - voice.distance) / 0.032; // m/s; one state in two reaches here
      voice.distance = meters;
      const side = ((f.y - me.y) * Math.cos(me.angle) - (f.x - me.x) * Math.sin(me.angle)) / METER;
      const turns = Math.max(IDLE, revs(Math.abs(f.speed) * 30).rpm / 100);
      this.glide(voice.source!.playbackRate, ((turns * 8000) / RECORDED_RPM) * (343 / (343 + Math.max(-60, Math.min(60, leaving)))), 0.07);
      this.glide(voice.tone.frequency, 500 + 3200 / (1 + meters / 12), 0.1);
      this.glide(voice.pan.pan, Math.max(-0.85, Math.min(0.85, side / (meters + 3))), 0.08);
      this.fade(voice.gain, 0.3 / (1 + (meters / 9) ** 1.5), 0.08);
    }
    for (const voice of free) {
      this.fade(voice.gain, 0, 0.1);
      voice.car = -1;
    }
  }

  /** Someone is tired of waiting behind you. */
  private playHorns(traffic: Passing[], me: Snapshot): void {
    for (const v of traffic) {
      const meters = Math.hypot(v.x - me.x, v.y - me.y) / METER;
      if (v.honking && !this.honking.has(v.number) && meters < 60) {
        const pitch = v.kind === 'BUS' ? 0.62 : 0.92 + (v.number % 5) * 0.05, gain = 0.16 / (1 + meters / 14);
        for (const note of [420, 528]) this.tone(note * pitch, note * pitch, 0.42, gain, 'sawtooth');
      }
      if (v.honking) this.honking.add(v.number);
      else this.honking.delete(v.number);
    }
  }

  // ---- tyres, nitro, collisions and pit ----

  private playSkid(cars: Snapshot[], me: Snapshot): void {
    const sliding = (f: Snapshot) => (f.speed > 2 ? limit((Math.abs(f.slip) - 0.1) * 2.6) * limit(f.speed / 6) : 0);
    const mine = sliding(me);
    const others = Math.max(0, ...cars.filter((f) => f.number !== 0)
      .map((f) => sliding(f) / (1 + (Math.hypot(f.x - me.x, f.y - me.y) / METER / 10) ** 2)));
    const amount = Math.max(mine, others * 0.5);
    const pitch = 760 + 260 * limit(me.speed / 9) + 130 * mine + Math.random() * 60; // rubber never screeches in one note
    this.glide(this.skid.filter.frequency, pitch, 0.05);
    this.glide(this.skidHigh.filter.frequency, pitch * 2.07, 0.05);
    this.fade(this.skid.gain, 1.5 * amount, 0.05);
    this.fade(this.skidHigh.gain, 0.8 * amount * amount, 0.05);
  }

  private playNitro(on: boolean): void {
    this.fade(this.nitro.gain, on ? 0.42 : 0, on ? 0.05 : 0.18);
    this.glide(this.nitro.filter.frequency, on ? 2300 : 700, on ? 0.5 : 0.2);
    if (on && !this.nitroOn) {
      this.burst({ from: 7000, to: 2500, time: 0.55, gain: 0.5, q: 0.7 });
      this.tone(95, 42, 0.5, 0.5);
    }
    if (!on && this.nitroOn) this.burst({ from: 3800, to: 900, time: 0.4, gain: 0.16, q: 0.8 });
    this.nitroOn = on;
  }

  private crash(force: number): void {
    const f = 0.35 + 0.65 * limit(force);
    this.tone(120, 38, 0.28, 0.9 * f);
    this.burst({ from: 1600, to: 220, time: 0.3, gain: 0.95 * f, q: 0.5 });
    for (const metal of [730, 1270, 2140]) { // bodywork rings in notes that do not match
      this.burst({ from: metal * (0.92 + Math.random() * 0.16), time: 0.3, gain: 1.6 * f * f, q: 28 });
    }
  }

  /** The air wrench: a fast rattle, one burst per bolt. */
  private wrench(start: number): void {
    for (let i = 0; i < 11; i++) this.burst({ from: 2300, to: 1500, time: 0.035, gain: 0.5, q: 2.5, wait: i * 0.036 });
    this.tone(170, 120, 0.4, 0.07, 'sawtooth', start);
  }

  private countDown(countdown: number): void {
    if (countdown === this.countdown) return;
    if (countdown > 0) this.tone(440, 440, 0.16, 0.22, 'square');
    else this.tone(880, 880, 0.5, 0.26, 'square');
    this.countdown = countdown;
  }

  // ---- music ----

  private playSong(): void {
    const song = SONGS[this.song];
    this.player.src = `music/${song.file}.webm`;
    if (!this.volumes.music) return; // nobody is listening: does not even download it
    void this.player.play().then(() => this.onSong(song)).catch(() => undefined);
  }

  /** The three volumes in one place: the player's choice, the race and the pause. */
  private apply(): void {
    if (!this.context) return;
    const { music, effects } = this.volumes;
    this.fade(this.effects, effects, 0.03);
    this.fade(this.world, this.paused ? 0 : 1, 0.04);
    this.fade(this.music, music * (this.paused ? 0.5 : this.racing ? 0.9 : 1.3), 0.15);
    this.glide(this.musicTone.frequency, this.paused ? 520 : 20000, 0.12); // muffled, as if from another room
    if (!music) this.player.pause();
    else if (this.player.src && this.player.paused) void this.player.play().catch(() => undefined);
  }

  // ---- building blocks ----

  private silence(): void {
    for (const { gain } of [this.wind, this.road, this.skid, this.skidHigh, this.nitro, ...this.bots, this.engine]) {
      gain.gain.cancelScheduledValues(0);
      this.fade(gain, 0, 0.25);
    }
    this.fade(this.engine.whistleGain, 0, 0.1);
  }

  /** Waves come and go: a very slow oscillator moves the volume of the sea. */
  private swell(): void {
    const c = this.context!, slow = c.createOscillator(), depth = c.createGain();
    const wave = this.volume(this.sea.gain, 0.8);
    this.sea.filter.disconnect();
    this.sea.filter.connect(wave);
    slow.frequency.value = 0.13;
    depth.gain.value = 0.6;
    slow.connect(depth).connect(wave.gain);
    slow.start();
    this.sea.gain.gain.value = 0.05;
  }

  private makeBuffer(seconds: number, wave: (t: number) => number): AudioBuffer {
    const rate = this.context!.sampleRate, buffer = this.context!.createBuffer(1, seconds * rate, rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = wave(i / rate);
    return buffer;
  }

  private volume(target: AudioNode, value: number): GainNode {
    const gain = this.context!.createGain();
    gain.gain.value = value;
    gain.connect(target);
    return gain;
  }

  private filter(target: AudioNode, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode {
    const filter = this.context!.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    filter.connect(target);
    return filter;
  }

  private loop(buffer: AudioBuffer): AudioBufferSourceNode {
    const source = this.context!.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.start(0, Math.random() * buffer.duration);
    return source;
  }

  private layer(type: BiquadFilterType, frequency: number, q: number): Layer {
    const gain = this.volume(this.world, 0), filter = this.filter(gain, type, frequency, q);
    this.loop(this.noise).connect(filter);
    return { gain, filter };
  }

  private glide(value: AudioParam, target: number, time: number): void {
    value.setTargetAtTime(target, this.context!.currentTime, time);
  }

  private fade(node: GainNode, target: number, time = 0.08): void {
    this.glide(node.gain, target, time);
  }

  /** A short piece of noise that fades away: hisses, pops, blows. */
  private burst(b: { from: number; to?: number; time: number; gain: number; q: number; wait?: number }): void {
    const c = this.context!, start = c.currentTime + (b.wait ?? 0);
    const gain = this.volume(this.world, 0), filter = this.filter(gain, 'bandpass', b.from, b.q);
    filter.frequency.setValueAtTime(b.from, start);
    filter.frequency.exponentialRampToValueAtTime(b.to ?? b.from, start + b.time);
    this.playOnce(c.createBufferSource(), filter, gain, b.gain, start, b.time);
  }

  /** A note that falls (or not) and fades away: thumps and beeps. */
  private tone(from: number, to: number, time: number, volume: number, type: OscillatorType = 'sine', start = this.context!.currentTime): void {
    const note = this.context!.createOscillator(), gain = this.volume(this.world, 0);
    note.type = type;
    note.frequency.setValueAtTime(from, start);
    note.frequency.exponentialRampToValueAtTime(to, start + time);
    this.playOnce(note, gain, gain, volume, start, time);
  }

  private playOnce(source: AudioBufferSourceNode | OscillatorNode, target: AudioNode, gain: GainNode, volume: number, start: number, time: number): void {
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.006, time / 4));
    gain.gain.exponentialRampToValueAtTime(0.0008, start + time);
    source.connect(target);
    source.onended = () => gain.disconnect(); // lets the browser throw it away
    if (source instanceof AudioBufferSourceNode) {
      source.buffer = this.noise;
      source.start(start, Math.random() * 2, time);
    } else {
      source.start(start);
      source.stop(start + time);
    }
  }
}
