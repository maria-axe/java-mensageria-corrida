import { wavesBroken } from './waves';
import { Snapshot } from './scene';
import type { Passing } from './traffic';
import { Engine, GARAGE } from './garage';
import { revs } from './dashboard';
import { ENGINES, LOOPS, PAD, family, firing, loadSamples } from './samples';

// Real recordings (samples.ts) go through filters and volumes until the speakers, with the browser's
// Web Audio API. Only the wind and the beeps are still made in code.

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

const IDLE = 0.11;         // of the rev counter, which goes up to 8000
const NEAREST_BOTS = 4;    // each engine costs processing: only the closest ones are heard
const METER = 8;

// Distances to the water, in the units of the server. Between the avenue and the sand, the sea takes over from the music.
const SAND_STARTS = 250, MUSIC_YIELDS = 500, SEA_RULES = 170;
const MUSIC_BY_THE_SEA = 0.16; // what is left of the music there, with both volumes on High

/** A sound that never stops: only its volume and filter change. */
interface Layer { gain: GainNode; filter: BiquadFilterNode; source?: AudioBufferSourceNode }
/** One engine: all its loops play together, and only the ones close to the current revs are heard. */
interface Running { design: Engine; loops: { source: AudioBufferSourceNode; gain: GainNode; hz: number }[] }
interface Voice { running?: Running; tone: BiquadFilterNode; pan: StereoPannerNode; gain: GainNode; car: number; distance: number }

const limit = (v: number) => Math.max(0, Math.min(1, v));

/** 0 = the music as the player chose; 1 = at the edge of the water, where the sea is what one hears. */
export function seaside(toWater: number): number {
  const t = limit((MUSIC_YIELDS - toWater) / (MUSIC_YIELDS - SEA_RULES));
  return t * t * (3 - 2 * t);
}

export class Sound {
  private context?: AudioContext; // the browser only allows sound after a click or a key
  private effects!: GainNode;     // volume chosen by the player
  private world!: GainNode;       // zero while paused
  private music!: GainNode;       // volume chosen by the player
  private musicBySea!: GainNode;  // and how much of it the sea lets through
  private surf!: GainNode;        // the roar and every breaking wave
  private musicTone!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private samples = new Map<string, AudioBuffer>();
  private readonly player = new Audio();
  private song = Math.floor(Math.random() * SONGS.length);

  private engine!: { running?: Running; input: GainNode; tone: BiquadFilterNode; gain: GainNode; whistle: BiquadFilterNode; whistleGain: GainNode };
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
  private waves = 0;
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
    output.gain.value = 0.5;
    master.connect(output).connect(c.destination);
    this.effects = this.volume(master, 1);
    this.world = this.volume(this.effects, 1);

    // the street gives the sound back, a little later and duller
    const echo = c.createConvolver();
    echo.buffer = this.makeBuffer(1.1, (t) => (Math.random() * 2 - 1) * Math.exp(-t * 5));
    echo.connect(this.volume(this.effects, 0.16));
    this.world.connect(echo);

    this.music = this.volume(master, 0);
    this.musicBySea = this.volume(this.music, 1);
    this.musicTone = this.filter(this.musicBySea, 'lowpass', 20000);
    c.createMediaElementSource(this.player).connect(this.musicTone);

    this.noise = this.makeBuffer(3, () => Math.random() * 2 - 1);
    this.wind = this.layer('bandpass', 500, 0.5);
    this.road = this.layer('lowpass', 900, 0.5, false);
    this.skid = this.layer('lowpass', 5200, 0.5, false);    // rubber dragged on the asphalt
    this.skidHigh = this.layer('highpass', 500, 0.5, false); // and the squeal
    this.nitro = this.layer('bandpass', 1400, 0.6, false);
    this.surf = this.volume(this.world, 1);
    this.sea = this.layer('lowpass', 9000, 0.3, false, this.surf);
    this.buildEngines();
    this.apply();
    this.playSong();
    void loadSamples(c).then((samples) => {
      this.samples = samples;
      for (const [layer, name] of [[this.road, 'road'], [this.skid, 'burnout'], [this.skidHigh, 'squeal'], [this.nitro, 'air'], [this.sea, 'sea']] as const) {
        layer.source = this.loopSample(name, LOOPS[name]);
        layer.source?.connect(layer.filter);
      }
      this.startEngine();
      for (const voice of this.bots) voice.car = -1; // whoever was already near gets an engine now
    });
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
    const now = this.context.currentTime, { gain, tone, running } = this.engine;
    for (const p of [gain.gain, tone.frequency]) p.cancelScheduledValues(now);
    if (!running) return;
    for (let i = 0; i <= 34; i++) { // up fast, then the engine falls back on its own weight
      const t = i * 0.05, turns = t < 0.32 ? IDLE + (0.74 - IDLE) * (t / 0.32) : IDLE + (0.74 - IDLE) * Math.exp(-(t - 0.32) * 2.6);
      this.rev(running, turns, 0.03, now + t);
    }
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.6, now + 0.12);
    gain.gain.setValueAtTime(0.6, now + 0.35);
    gain.gain.linearRampToValueAtTime(0, now + 1.7);
    tone.frequency.setValueAtTime(1500, now);
    tone.frequency.linearRampToValueAtTime(9000, now + 0.32);
    tone.frequency.exponentialRampToValueAtTime(1500, now + 1.3);
  }

  /** Out of the showroom and into the street. */
  drive(): void {
    this.racing = true;
    this.paused = false;
    this.newStage();
    if (!this.context) return;
    this.startEngine();
    this.shot('start', { gain: 0.5 });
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
    this.fade(this.sea.gain, 0.12);
    this.apply();
  }

  pause(paused: boolean): void {
    this.paused = paused;
    if (paused && this.context) this.yieldToSea(0); // the sea is silent too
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
  update(cars: Snapshot[], traffic: Passing[], accelerating: boolean, countdown: number, over: boolean, toWater: number): void {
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

    this.fade(this.wind.gain, 0.2 * ratio * ratio);
    this.wind.filter.frequency.value = 350 + 900 * ratio;
    this.fade(this.road.gain, 1.1 * ratio);
    if (this.road.source) this.glide(this.road.source.playbackRate, 0.7 + 0.6 * ratio, 0.2);
    this.playSea(toWater);
    this.playSkid(cars, me, toWater < SAND_STARTS);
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

  /** Starts every loop of an engine, all silent. */
  private run(design: Engine, target: AudioNode): Running {
    const name = family(design);
    const loops = ENGINES[name].flatMap(({ hz, seconds }, i) => {
      const source = this.loopSample(`${name}-${i + 1}`, seconds);
      if (!source) return [];
      const gain = this.volume(target, 0);
      source.connect(gain);
      return [{ source, gain, hz }];
    });
    return { design, loops };
  }

  private stop(running?: Running): void {
    for (const { source, gain } of running?.loops ?? []) {
      source.stop();
      gain.disconnect();
    }
  }

  /** Takes an engine to these revs (0 to 1): changes the speed of each loop and which ones are heard. */
  private rev({ design, loops }: Running, turns: number, time: number, when = this.context!.currentTime, shift = 1): void {
    const hz = firing(design, turns) * (1 + (Math.random() - 0.5) * 0.012); // no engine holds a perfectly still note
    let above = loops.findIndex((l) => l.hz > hz);
    if (above < 0) above = loops.length;
    const low = loops[above - 1], high = loops[above];
    const share = !low ? 1 : !high ? 0 : Math.log(hz / low.hz) / Math.log(high.hz / low.hz);
    for (const l of loops) {
      l.source.playbackRate.setTargetAtTime((hz / l.hz) * shift, when, time);
      const heard = l === low ? Math.cos((share * Math.PI) / 2) : l === high ? Math.sin((share * Math.PI) / 2) : 0;
      l.gain.gain.setTargetAtTime(heard, when, time);
    }
  }

  private buildEngines(): void {
    const c = this.context!;
    const gain = this.volume(this.world, 0);
    const tone = this.filter(gain, 'lowpass', 900, 0.8);
    const whistleGain = this.volume(this.world, 0); // the turbo
    const whistle = this.filter(whistleGain, 'bandpass', 3000, 22); // air squeezed into one note
    this.loop(this.noise).connect(whistle);
    // a little distortion holds the engine together; less boom and more rasp, or small speakers play nothing
    const drive = c.createWaveShaper();
    drive.curve = Float32Array.from({ length: 513 }, (_, i) => Math.tanh(((i - 256) / 256) * 2) / Math.tanh(2));
    drive.connect(tone);
    const rasp = this.filter(drive, 'peaking', 1900, 0.5), boom = this.filter(rasp, 'lowshelf', 130);
    rasp.gain.value = 9;
    boom.gain.value = -6;
    this.engine = { input: this.volume(boom, 1.3), tone, gain, whistle, whistleGain };
    for (let i = 0; i < NEAREST_BOTS; i++) {
      const pan = c.createStereoPanner(), volume = c.createGain();
      volume.gain.value = 0;
      volume.connect(pan).connect(this.world);
      this.bots.push({ tone: this.filter(volume, 'lowpass', 1200), pan, gain: volume, car: -1, distance: 0 });
    }
  }

  private startEngine(): void {
    this.stop(this.engine.running);
    this.engine.running = this.run(this.design.engine, this.engine.input);
    this.rev(this.engine.running, IDLE, 0.01);
  }

  private playEngine(kmh: number, accelerating: boolean, waiting: boolean): void {
    const c = this.context!, e = this.engine, { gear, rpm } = revs(kmh);
    // on the start line there is no gear in: the revs follow the pedal
    const turns = waiting ? (accelerating ? 0.62 + Math.random() * 0.03 : IDLE) : Math.max(IDLE, rpm / 100);
    if (e.running) this.rev(e.running, turns, waiting ? 0.14 : 0.05);
    // foot down, the exhaust opens up; foot off, it goes dull
    this.glide(e.tone.frequency, accelerating ? 4500 + 9000 * turns : 1300 + 2200 * turns, 0.07);
    if (c.currentTime > this.shiftEnd) this.fade(e.gain, 0.26 + 0.12 * turns + (accelerating ? 0.24 : 0), 0.06);

    const turbo = this.design.engine.turbo ?? 0;
    this.glide(e.whistle.frequency, 2600 + 5200 * turns, 0.15);
    this.fade(e.whistleGain, accelerating ? 0.5 * turbo * turns * turns : 0, 0.12);
    const shifted = gear > this.gear && this.gear > 0;
    const released = this.throttle && !accelerating && turns > 0.5;
    if (shifted) { // a short cut in the power
      this.fade(e.gain, 0.09, 0.012);
      this.shiftEnd = c.currentTime + 0.09;
      this.shot('gear', { gain: 0.12 });
      if (turns > 0.2 && accelerating) this.shot(`bang-${1 + Math.floor(Math.random() * 4)}`, { gain: 0.3, wait: 0.05, rate: 1.1 });
    }
    if ((shifted || released) && turbo) this.shot('blow-off', { gain: 0.22 * turbo, rate: 0.75 + Math.random() * 0.1 });
    if (released) { // unburnt fuel pops in the exhaust
      for (let i = 0; i < 3; i++) this.shot(`bang-${1 + Math.floor(Math.random() * 4)}`, { gain: 0.25 + 0.4 * Math.random(), rate: 0.85 + Math.random() * 0.4, wait: 0.1 + i * 0.13 + Math.random() * 0.08 });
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
        this.stop(voice.running);
        voice.running = this.run(GARAGE[f.number % GARAGE.length].engine, voice.tone);
        voice.car = f.number;
        voice.distance = meters;
      }
      const leaving = (meters - voice.distance) / 0.032; // m/s; one state in two reaches here
      voice.distance = meters;
      const side = ((f.y - me.y) * Math.cos(me.angle) - (f.x - me.x) * Math.sin(me.angle)) / METER;
      const turns = Math.max(IDLE, revs(Math.abs(f.speed) * 30).rpm / 100);
      this.rev(voice.running!, turns, 0.07, undefined, 343 / (343 + Math.max(-60, Math.min(60, leaving))));
      this.glide(voice.tone.frequency, 700 + 7000 / (1 + meters / 10), 0.1);
      this.glide(voice.pan.pan, Math.max(-0.85, Math.min(0.85, side / (meters + 3))), 0.08);
      this.fade(voice.gain, (f.number > 100 ? 0.45 : 0.95) / (1 + (meters / 9) ** 1.5), 0.08); // ordinary cars are quieter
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
        this.shot('horn', { gain: 0.6 / (1 + meters / 14), rate: v.kind === 'BUS' ? 0.6 : 0.88 + (v.number % 5) * 0.06 });
      }
      if (v.honking) this.honking.add(v.number);
      else this.honking.delete(v.number);
    }
  }

  // ---- tyres, nitro, collisions, sea and pit ----

  /** The roar is always there; each wave that breaks on the screen is heard breaking. The music makes room for them. */
  private playSea(toWater: number): void {
    const inTheAir = limit(1 - (toWater - 500) / 1200), near = inTheAir * Math.exp(-Math.max(0, toWater - 20) / 420);
    this.fade(this.sea.gain, 0.75 * near + 0.05 * inTheAir, 0.3);
    this.yieldToSea(seaside(toWater));
    const broken = wavesBroken(performance.now() + 1500); // the recording starts with the wave still rising
    if (broken === this.waves) return;
    this.waves = broken;
    if (near > 0.06) this.shot(`wave-${1 + (((broken * 7) % 3) + 3) % 3}`, { gain: 1.5 * near, rate: 0.86 + Math.random() * 0.16, into: this.surf });
  }

  /** The sea belongs to the effects: with those low, the music goes lower still, and with no effects it stays. */
  private yieldToSea(howMuch: number): void {
    const { music, effects } = this.volumes;
    const left = effects && music ? Math.min(1, (MUSIC_BY_THE_SEA * effects) / music) : 1;
    this.fade(this.musicBySea, 1 - howMuch * (1 - left), 0.5);
  }

  private playSkid(cars: Snapshot[], me: Snapshot, onSand: boolean): void {
    const sliding = (f: Snapshot) => (f.speed > 2 ? limit((Math.abs(f.slip) - 0.1) * 2.6) * limit(f.speed / 6) : 0);
    const mine = onSand ? 0 : sliding(me); // tyres do not squeal on sand
    const others = Math.max(0, ...cars.filter((f) => f.number !== 0)
      .map((f) => sliding(f) / (1 + (Math.hypot(f.x - me.x, f.y - me.y) / METER / 10) ** 2)));
    const amount = Math.max(mine, others * 0.5);
    // faster and more sideways, the rubber sings higher; it never holds one note
    const pitch = 0.82 + 0.25 * limit(me.speed / 9) + 0.12 * mine + Math.random() * 0.05;
    for (const layer of [this.skid, this.skidHigh]) if (layer.source) this.glide(layer.source.playbackRate, pitch, 0.06);
    this.fade(this.skid.gain, 0.85 * amount, 0.05);
    this.fade(this.skidHigh.gain, 0.6 * amount * amount, 0.06);
  }

  private playNitro(on: boolean): void {
    this.fade(this.nitro.gain, on ? 1 : 0, on ? 0.05 : 0.18);
    this.glide(this.nitro.filter.frequency, on ? 2300 : 700, on ? 0.5 : 0.2);
    if (on && !this.nitroOn) {
      this.shot('blow-off', { gain: 0.5, rate: 0.6 });
      this.tone(95, 42, 0.5, 0.5);
    }
    if (!on && this.nitroOn) this.shot('blow-off', { gain: 0.3 });
    this.nitroOn = on;
  }

  private crash(force: number): void {
    const f = limit(force), rate = 0.92 + Math.random() * 0.16;
    this.shot('crash-thud', { gain: 0.35 + 0.5 * f, rate });
    if (f > 0.75) this.shot('crash-glass', { gain: 0.75 * f, rate });
    if (f > 0.45) this.shot('crash-heavy', { gain: 0.9 * f, rate });
    else this.shot('crash-light', { gain: 0.25 + 0.8 * f, rate });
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
    this.fade(this.music, music * (this.paused ? 0.5 : this.racing ? 1.2 : 1.3), 0.15);
    this.glide(this.musicTone.frequency, this.paused ? 520 : 20000, 0.12); // muffled, as if from another room
    if (!music) this.player.pause();
    else if (this.player.src && this.player.paused) void this.player.play().catch(() => undefined);
  }

  // ---- building blocks ----

  private silence(): void {
    for (const { gain } of [this.wind, this.road, this.sea, this.skid, this.skidHigh, this.nitro, ...this.bots, this.engine]) {
      gain.gain.cancelScheduledValues(0);
      this.fade(gain, 0, 0.25);
    }
    this.fade(this.engine.whistleGain, 0, 0.1);
    this.yieldToSea(0);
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

  /** A recording that repeats without a seam, or nothing while it has not arrived. */
  private loopSample(name: string, seconds: number): AudioBufferSourceNode | undefined {
    const buffer = this.samples.get(name);
    if (!buffer) return undefined;
    const source = this.context!.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = PAD;
    source.loopEnd = PAD + seconds;
    source.start(0, PAD + Math.random() * seconds);
    return source;
  }

  /** A recording that plays once. */
  private shot(name: string, { gain = 1, rate = 1, wait = 0, into = this.world }: { gain?: number; rate?: number; wait?: number; into?: AudioNode }): void {
    const buffer = this.samples.get(name);
    if (!buffer) return;
    const source = this.context!.createBufferSource(), volume = this.volume(into, gain);
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(volume);
    source.onended = () => volume.disconnect();
    source.start(this.context!.currentTime + wait);
  }

  /** "noise" = made in code; otherwise a recording is connected later. */
  private layer(type: BiquadFilterType, frequency: number, q: number, noise = true, into: AudioNode = this.world): Layer {
    const gain = this.volume(into, 0), filter = this.filter(gain, type, frequency, q);
    if (noise) this.loop(this.noise).connect(filter);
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
