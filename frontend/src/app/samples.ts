import type { Engine } from './garage';

// Real recordings, all in the public domain (public/CREDITS.md). Each engine was cut into loops at
// several revs. "hz" is how many explosions per second one hears in that loop: the game plays the
// two closest to the revs it needs, slightly faster or slower, and blends them.

export type Family = 'muscle' | 'turbo' | 'exotic';
export const ENGINES: Record<Family, { hz: number; seconds: number }[]> = {
  muscle: [{ hz: 76.8, seconds: 2.77676 }, { hz: 85.4, seconds: 2.69277 }, { hz: 138.0, seconds: 2.65005 }, { hz: 209.4, seconds: 2.72243 }],
  turbo: [{ hz: 34.1, seconds: 2.6212 }, { hz: 72.8, seconds: 2.67313 }, { hz: 100.1, seconds: 2.71744 }, { hz: 147.5, seconds: 2.69893 }, { hz: 199.0, seconds: 2.69186 }, { hz: 250.1, seconds: 2.64383 }],
  exotic: [{ hz: 69.3, seconds: 2.63875 }, { hz: 96.3, seconds: 2.69395 }, { hz: 105.4, seconds: 2.67578 }, { hz: 196.8, seconds: 2.69546 }, { hz: 256.1, seconds: 2.62955 }, { hz: 394.5, seconds: 2.68673 }],
};
/** Explosions per second at idle and at the limit of the rev counter. */
const RANGE: Record<Family, [number, number]> = { muscle: [52, 235], turbo: [34, 265], exotic: [66, 410] };

/** Sounds that go on while something lasts, and their length in seconds. */
export const LOOPS = { burnout: 2.37172, squeal: 2.20034, road: 5.99726, air: 2.08036, sea: 10 };
export const SHOTS = ['crash-heavy', 'crash-glass', 'crash-light', 'crash-thud', 'blow-off', 'horn', 'gear', 'start', 'bang-1', 'bang-2', 'bang-3', 'bang-4', 'wave-1', 'wave-2', 'wave-3'];
/** Every loop has a little more of itself at both ends, so the file format cannot leave a gap. */
export const PAD = 0.05;

export function family(engine: Engine): Family {
  return engine.cylinders === 8 && engine.rough >= 0.5 ? 'muscle' : engine.cylinders >= 8 ? 'exotic' : 'turbo';
}

/** How the engine sings at these revs, from 0 to 1. Fewer cylinders sound a little higher and thinner. */
export function firing(engine: Engine, revs: number): number {
  const [idle, top] = RANGE[family(engine)], voice = { 4: 1.12, 6: 1, 8: 0.94, 10: 1, 12: 1.06 }[engine.cylinders] ?? 1;
  return (idle + (top - idle) * Math.max(0, (revs - 0.11) / 0.89)) * voice;
}

const files = [...Object.entries(ENGINES).flatMap(([name, loops]) => loops.map((_, i) => `${name}-${i + 1}`)), ...Object.keys(LOOPS), ...SHOTS];

/** Downloads everything at once. One that fails is simply not heard. */
export async function loadSamples(context: AudioContext): Promise<Map<string, AudioBuffer>> {
  const found = new Map<string, AudioBuffer>();
  await Promise.all(files.map(async (name) => {
    try {
      const reply = await fetch(`sounds/${name}.webm`);
      if (reply.ok) found.set(name, await context.decodeAudioData(await reply.arrayBuffer()));
    } catch { /* no sound for this one */ }
  }));
  return found;
}
