import * as THREE from 'three';
import { loadModels, createCar, parkCars, Models, Vehicle, SIZE } from './car';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { Film, WetStreet } from './cinema';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { Scenery, createScenery } from './scenery';
import { seededRandom, texture } from './shapes';
import { NearbyLights } from './lights';
import { SAND, WATER, heightAt } from './elevation';
import { Effects } from './effects';
import { Markers, createMarkers } from './markers';
import { Passing, Traffic } from './traffic';
import { photograph } from './showroom';
import { GARAGE } from './garage';

export interface Measures {
  width: number; height: number; asphaltWidth: number; streetWidth: number;
  streets: { x1: number; y1: number; x2: number; y2: number }[];
  ramps: { x1: number; y1: number; x2: number; y2: number }[]; // from the city up to the expressway
  races: { name: string; width: number; line: { x: number; y: number }[] }[];
  beach: { x1: number; y1: number; x2: number; y2: number };
  buildings: Building[]; props: Prop[];
}

/** What stands in the city, as the server decided it (CityPlan.java). */
export interface Building {
  x: number; y: number; spin: number; poles: number; rows: number; floors: number;
  seed: number; shops: boolean; front: number; dice: number;
}
export interface Prop {
  id: number; kind: 'LAMPPOST' | 'TREE' | 'PALM' | 'LIGHT' | 'SIGN' | 'PARKED' | 'PATROL'; x: number; y: number; spin: number; size: number; color: number;
}

export interface Snapshot {
  number: number; x: number; y: number; angle: number; speed: number;
  laps: number; finishOrder: number; travelledDistance: number;
  wear: number; inPit: boolean; pitRequested: boolean;
  slip: number; drifting: boolean; nitro: number; nitroOn: boolean; impact: number;
  hits: number; hitAngle: number; hitForce: number; // hard crashes: how many, and the last one
}

/** "race" and "near" are positions in the list of races, or -1. "stage" changes when the car is moved at once. */
export interface RaceState {
  stage: number; race: number; near: number; countdown: number; raceLaps: number; over: boolean; cars: Snapshot[];
  traffic: Passing[]; lights: string;
  fallen: { id: number; angle: number }[]; // lampposts on the ground, and which way they fell
  back: { x: number; y: number } | null; // where to return to the route of the race
}

// real car colors
export const COLORS = [0x12b3a4, 0xb0101c, 0xe0a100, 0x1446c4, 0x5b1fa3, 0x8f97a1,
  0x1c8a40, 0xdf4f08, 0xe6e7ea, 0x7a1230, 0x2f7fd6];

/** The 3D world. Java's (x, y) plane becomes the (x, z) ground here. */
export class Scene3D {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(55, 1, 10, 14000);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly cars = new Map<number, Vehicle>();
  private readonly moon = new THREE.DirectionalLight(0x9db4e0, 0.7); // the moon
  private readonly moonDirection = new THREE.Vector3(0.75, 0.6, 0.45).normalize();
  private readonly scenery: Scenery;
  private readonly nearbyLights: NearbyLights;
  private readonly markers: Markers;
  private readonly headlight = new THREE.SpotLight(0xf2f6ff, 420, 620, 0.5, 0.7, 1.1);
  private readonly composer: EffectComposer;
  private readonly glow = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 1);
  private readonly wetStreet = new WetStreet(this.camera);
  private readonly film = new Film();
  private readonly effects = new Effects(this.scene);
  private models!: Models;
  private traffic!: Traffic;
  private passing: (Passing & { z: number })[] = []; // in the measures of the screen
  private showParked!: (x: number, z: number) => void;
  private readonly hitsSeen = new Map<number, number>();
  private chosen = 0;
  private lite = false;
  private sharpness = 1;
  private pace = 16;         // average time between frames, in ms
  private slowFrames = 0;
  limit = 23;                // above this, in ms, the frame is slow
  private before = 0;
  private heading?: number;      // where the camera looks
  private fieldOfView = 55;
  private distance = 78;

  /** Loads the cars before showing anything. */
  static async create(canvas: HTMLCanvasElement, measures: Measures): Promise<Scene3D> {
    await document.fonts.load('50px Brand', 'AÇÃ').catch(() => []); // the signs are drawn with it
    const scene = new Scene3D(canvas, measures, await new HDRLoader().loadAsync('textures/night-city.hdr'));
    scene.models = await loadModels();
    scene.showParked = parkCars(scene.scene, scene.models, scene.scenery.parkingSpots);
    scene.traffic = new Traffic(scene.scene, scene.models, scene.scenery.patrols);
    return scene;
  }

  /**
   * Asks for every shader at once, and the graphics card compiles them at the same time.
   * Without this, the first frame would ask for them one by one, with the screen frozen.
   */
  async prepare(): Promise<void> {
    this.renderer.setRenderTarget(this.composer.renderTarget1); // the same target as the game
    const ready = this.renderer.compileAsync(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    await ready;

    // the first drawing keeps the graphics card busy; meanwhile,
    // the processor builds the car bodies, and changing cars in the menu becomes instant
    this.placeShowroom(0);
    this.renderer.setRenderTarget(this.composer.renderTarget1);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.getContext().flush();
    for (const design of GARAGE) {
      for (const mine of [true, false]) createCar(this.models, design.color, mine, design);
    }
  }

  photographCars(): Promise<Blob[]> {
    return photograph(this.models);
  }

  private constructor(canvas: HTMLCanvasElement, private readonly measures: Measures, night: THREE.Texture) {
    this.renderer = new THREE.WebGLRenderer({ canvas });
    this.renderer.debug.checkShaderErrors = false; // checking each one freezes the screen; turn it on when editing shaders
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    this.moon.shadow.bias = -0.0004;
    this.moon.shadow.normalBias = 0.3;
    const area = this.moon.shadow.camera;
    area.left = area.bottom = -420;
    area.right = area.top = 420;
    area.far = 2200;
    this.scene.add(this.moon, this.moon.target);
    this.scenery = createScenery(this.scene, measures);
    this.markers = createMarkers(this.scene, measures);
    this.nearbyLights = new NearbyLights(this.scene, this.scenery.lamps, () => this.scenery.lampposts.down);
    this.createSky(night);
    // the glow rising from the city
    this.scene.add(new THREE.HemisphereLight(0x5b6c9c, 0xff9c55, 0.55), this.headlight, this.headlight.target);

    // the image goes through a filter that makes strong lights glow around them
    const screen = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.composer = new EffectComposer(this.renderer, screen);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(this.wetStreet);
    this.composer.addPass(this.glow);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.film);
  }

  /** Drawn sky: deep blue, stars, moon and the city glow on the horizon. */
  private createSky(night: THREE.Texture): void {
    const sky = texture(4096, 2048, (c) => {
      const gradient = c.createLinearGradient(0, 0, 0, 1024);
      [[0, '#02040b'], [0.5, '#050b1d'], [0.8, '#0d1a38'], [0.93, '#24294a'], [1, '#4a3a4a']]
        .forEach(([t, color]) => gradient.addColorStop(t as number, color as string));
      c.fillStyle = gradient;
      c.fillRect(0, 0, 4096, 1024);
      c.fillStyle = '#0b1122';
      c.fillRect(0, 1024, 4096, 1024);
      for (let i = 0; i < 1500; i++) {
        const y = seededRandom(i + 0.2) * 900;
        c.fillStyle = `rgba(225,232,255,${seededRandom(i + 0.6) ** 3 * (1 - y / 1000)})`;
        c.beginPath();
        c.arc(seededRandom(i) * 4096, y, 0.6 + seededRandom(i + 0.4) * 1.1, 0, Math.PI * 2);
        c.fill();
      }
      const lx = 2048 + 4096 * 0.075, ly = 1024 - 2048 * 0.115; // over the sea, to the right of the straight
      const halo = c.createRadialGradient(lx, ly, 10, lx, ly, 190);
      halo.addColorStop(0, 'rgba(190,208,255,.5)');
      halo.addColorStop(0.25, 'rgba(120,145,210,.16)');
      halo.addColorStop(1, 'rgba(90,110,180,0)');
      c.fillStyle = halo;
      c.fillRect(lx - 190, ly - 190, 380, 380);
      c.fillStyle = '#f6f3e6';
      c.beginPath();
      c.arc(lx, ly, 19, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(150,150,150,.35)'; // spots
      for (const [x, y, r] of [[-6, -5, 5], [5, 2, 4], [-3, 7, 3.5]]) {
        c.beginPath();
        c.arc(lx + x, ly + y, r, 0, Math.PI * 2);
        c.fill();
      }
    });
    sky.generateMipmaps = false; // the sky is always seen up close: smaller copies would only slow the loading
    sky.minFilter = THREE.LinearFilter;
    sky.mapping = THREE.EquirectangularReflectionMapping;
    this.scene.background = sky;
    this.scene.fog = new THREE.Fog(0x10172b, 900, 9000);

    // reflections: a photo of a real square at night, all around, plus our own rows of lampposts
    const street = new THREE.Scene();
    const around = new THREE.MeshBasicMaterial({ map: night, side: THREE.BackSide });
    around.color.setScalar(1.5);
    street.add(new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), around));
    for (let i = -3; i <= 3; i++) for (const [color, force, shift, z] of [[0xffb765, 20, 0, 7], [0xffe2bd, 17, 4, -7]]) {
      const mat = new THREE.MeshBasicMaterial({ color });
      mat.color.multiplyScalar(force);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(3, 0.4, 1), mat);
      lamp.position.set(i * 9 + shift, 12, z);
      street.add(lamp);
    }
    const generator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = generator.fromScene(street, 0.015).texture;
    this.scene.environmentIntensity = 0.5;
    generator.dispose();
  }

  // shadows are only computed near where the camera looks
  private lightArea(x: number, z: number): void {
    this.moon.target.position.set(x, heightAt(z), z);
    this.moon.position.set(x, heightAt(z), z).addScaledVector(this.moonDirection, 1000);
  }

  draw(state: RaceState, nowMs: number): void {
    this.easeLoad(nowMs - this.before);
    const seconds = Math.min(nowMs - this.before, 50) / 1000;
    this.before = nowMs;
    const steps = seconds / 0.016;
    for (const snapshot of state.cars) {
      let car = this.cars.get(snapshot.number);
      if (!car) {
        car = createCar(this.models, COLORS[snapshot.number % COLORS.length], snapshot.number === 0,
          GARAGE[snapshot.number === 0 ? this.chosen : snapshot.number % GARAGE.length]);
        this.cars.set(snapshot.number, car);
        this.scene.add(car.group);
      }
      car.group.visible = true;
      const x = snapshot.x - this.measures.width / 2, z = snapshot.y - this.measures.height / 2;
      car.move(x, z, snapshot, steps);
      this.emitEffects(snapshot, x, z);
      this.wreck(car, snapshot, x, z);
    }
    this.effects.animate(seconds);

    const me = state.cars.find((snapshot) => snapshot.number === 0);
    if (!me) return;
    this.follow(me, steps);
    this.glow.strength = 0.24;
    this.film.show(this.lite ? 0 : Math.max(0, Math.min(1, Math.abs(me.speed) / 11 - 0.35)) + (me.nitroOn ? 0.35 : 0), nowMs);
    this.scenery.animate(nowMs);
    this.scenery.lights.show(state.lights, nowMs);
    this.scenery.lampposts.show(state.fallen, seconds);
    this.drawTraffic(state.traffic, nowMs);
    this.markers.animate(nowMs);
    this.composer.render();
  }

  private drawTraffic(traffic: Passing[], nowMs: number): void {
    const { width, height } = this.measures, look = this.camera.getWorldDirection(new THREE.Vector3());
    this.passing = traffic.map((v) => ({ ...v, x: v.x - width / 2, z: v.y - height / 2 }));
    this.traffic.draw(this.passing,
      this.camera.position.x, this.camera.position.z, look.x, look.z, nowMs);
  }

  /** Computer cannot keep up? Lowers the sharpness gradually instead of stuttering. */
  private easeLoad(interval: number): void {
    if (interval > 200) return; // the tab was hidden
    this.pace += (interval - this.pace) * 0.05;
    this.slowFrames = this.pace > this.limit ? this.slowFrames + 1 : 0;
    if (this.slowFrames < 60 || this.sharpness <= 0.6) return;
    this.slowFrames = 0;
    this.sharpness = Math.max(0.6, this.sharpness * 0.85);
    const size = this.renderer.getSize(new THREE.Vector2());
    this.renderer.setPixelRatio(this.sharpness);
    this.resize(size.x, size.y);
  }

  /** Light graphics: no moon shadow (the spot under the car stays), no mirrored street and less sharpness. */
  adjust(lite: boolean): void {
    this.lite = lite;
    this.moon.castShadow = this.wetStreet.enabled = !lite;
    this.sharpness = Math.min(window.devicePixelRatio, 1.25) * (lite ? 0.75 : 1);
    this.slowFrames = 0;
    this.pace = 16;
    this.renderer.setPixelRatio(this.sharpness);
  }

  /** Back to the showroom: removes the bots and cleans the street. */
  reset(): void {
    this.enter(-1);
    this.markers.show(-2);
    this.choose(this.chosen);
  }

  /** Another stage: a race, with its arrows, or free roam (-1). */
  enter(race: number): void {
    this.cars.forEach((car, number) => (car.group.visible = number === 0));
    this.effects.clear();
    this.traffic.repair();
    this.heading = undefined;
    this.markers.show(race);
  }

  /** Dents where the car was hit. The pit repairs them, and so does a new race. */
  private wreck(car: Vehicle, snapshot: Snapshot, x: number, z: number): void {
    const seen = this.hitsSeen.get(snapshot.number) ?? 0;
    this.hitsSeen.set(snapshot.number, snapshot.hits);
    if (snapshot.inPit || snapshot.hits < seen || !snapshot.hits) return void (car.damage.total && car.damage.repair());
    const c = Math.cos(snapshot.angle), s = Math.sin(snapshot.angle);
    if (snapshot.hits > seen) {
      const at = car.damage.hit(snapshot.hitAngle, snapshot.hitForce);
      const px = x + (at.x * c - at.z * s) * SIZE, pz = z + (at.x * s + at.z * c) * SIZE, out = snapshot.angle + snapshot.hitAngle;
      const design = GARAGE[snapshot.number === 0 ? this.chosen : snapshot.number % GARAGE.length];
      this.effects.shatter(px, pz, Math.cos(out), Math.sin(out), snapshot.hitForce, snapshot.number === 0 ? design.color : COLORS[snapshot.number % COLORS.length]);
      if (snapshot.number === 0) this.traffic.hit(this.passing, px, pz, snapshot.hitForce);
      for (let i = 0; i < 4 + 10 * snapshot.hitForce; i++) this.effects.emitSpark(px, pz);
      for (let i = 0; i < 5 * snapshot.hitForce; i++) this.effects.emitSmoke(px, pz, 0x77726b, 5);
    }
    if (car.damage.total > 1.6 && Math.random() < Math.min(0.5, car.damage.total * 0.09)) { // the engine is suffering
      this.effects.emitSmoke(x + c * 12, z + s * 12, car.damage.total > 4 ? 0x2b2a2a : 0x8d8a88, 8);
    }
  }

  private emitEffects(snapshot: Snapshot, x: number, z: number): void {
    const c = Math.cos(snapshot.angle), s = Math.sin(snapshot.angle);
    const onSand = z > SAND + 10 && Math.abs(snapshot.speed) > 0.5; // sand keeps every track, and flies
    if (onSand || Math.abs(snapshot.slip) > 0.14 && snapshot.speed > 2.5) {
      for (const side of [-7.8, 7.8]) { // the two rear wheels
        const rx = x - c * 10.5 - s * side, rz = z - s * 10.5 + c * side;
        this.effects.markSkid(`${snapshot.number}:${side}`, rx, rz);
        if (Math.random() < (onSand ? snapshot.speed / 12 : 0.7)) this.effects.emitSmoke(rx, rz, z > WATER - 30 ? 0xa9bcc6 : onSand ? 0x6e5f47 : undefined);
      }
    }
    if (snapshot.impact > 0.35 && z < WATER - 30) for (let i = 0; i < 3; i++) this.effects.emitSpark(x + c * 12, z + s * 12);
  }

  // The camera looks where the car is going, not where it points: when drifting, the car
  // shows its side. With speed it moves away and widens, and nitro widens it more.
  private follow(me: Snapshot, steps: number): void {
    const x = me.x - this.measures.width / 2, z = me.y - this.measures.height / 2;
    const smooth = (howMuch: number) => 1 - Math.pow(1 - howMuch, steps);
    const target = me.angle + me.slip * 0.8;
    this.heading ??= target;
    this.heading += Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading)) * smooth(0.13);
    const speedRatio = Math.min(Math.abs(me.speed) / 9, 1.33);
    this.fieldOfView += (54 + 14 * speedRatio * speedRatio + (me.nitroOn ? 9 : 0) - this.fieldOfView) * smooth(0.06);
    this.distance += (66 + 8 * speedRatio + (me.nitroOn ? 8 : 0) - this.distance) * smooth(0.06);
    if (Math.abs(this.camera.fov - this.fieldOfView) > 0.01) {
      this.camera.fov = this.fieldOfView;
      this.camera.updateProjectionMatrix();
    }
    const tremble = Math.max(0, speedRatio - 0.85) * 0.5 + (me.nitroOn ? 0.25 : 0) + me.impact * 2.5;
    const shake = () => (Math.random() - 0.5) * tremble;
    const fx = Math.cos(this.heading), fz = Math.sin(this.heading);
    const back = z - fz * this.distance; // on a ramp, the camera must stay above the road behind the car
    this.camera.position.set(x - fx * this.distance + shake(), Math.max(heightAt(back), heightAt(z) - 6) + 23 - 3 * speedRatio + shake(),
      back + shake());
    this.camera.lookAt(x + fx * 60, heightAt(z + fz * 60) + 9, z + fz * 60);
    this.showParked(x + fx * 700, z + fz * 700);
    this.lightArea(x + fx * 200, z + fz * 200);
    this.nearbyLights.follow(x + fx * 60, z + fz * 60);
    const c = Math.cos(me.angle), s = Math.sin(me.angle);
    this.headlight.position.set(x + c * 14, heightAt(z) + 9, z + s * 14);
    this.headlight.target.position.set(x + c * 220, heightAt(z + s * 220) - 6, z + s * 220);
  }

  /** Changes the car in the showroom, which is also the one you will drive. */
  choose(which: number): void {
    this.chosen = which;
    const old = this.cars.get(0);
    if (old) this.scene.remove(old.group);
    this.cars.set(0, createCar(this.models, GARAGE[which].color, true, GARAGE[which]));
    this.scene.add(this.cars.get(0)!.group);
  }

  /** Start screen: the camera wanders around the car, on the beach avenue. */
  showCar(timeMs: number): void {
    this.placeShowroom(timeMs);
    this.film.show(0, timeMs);
    this.glow.strength = 0.12; // up close, the glare would hide the car
    this.scenery.animate(timeMs);
    this.scenery.lights.show('', timeMs);
    this.drawTraffic([], timeMs);
    this.composer.render();
  }

  private placeShowroom(timeMs: number): void {
    const x = -760, z = this.measures.races[0].line[0].y - this.measures.height / 2;
    const car = this.cars.get(0);
    if (!car) return;
    car.group.position.set(x, 0, z);
    const front = 2; // three-quarter view to the camera
    car.group.rotation.y = -front;
    const spin = 2.75 + Math.sin(timeMs / 6000) * 0.35;
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(x + Math.cos(spin) * 53, 13, z + Math.sin(spin) * 53);
    // looking below the car places it above the selection strip
    const side = this.camera.aspect > 1.2 ? 9 : 0; // the spec sheet takes the right side
    this.camera.lookAt(x + Math.sin(spin) * side, 1.5, z - Math.cos(spin) * side);
    this.showParked(x, z);
    this.lightArea(x, z);
    this.nearbyLights.lightShowroom(x, z, this.camera.position);
    this.headlight.position.set(x + Math.cos(front) * 14, 9, z + Math.sin(front) * 14);
    this.headlight.target.position.set(x + Math.cos(front) * 220, -6, z + Math.sin(front) * 220);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  destroy(): void {
    this.renderer.dispose();
  }
}
