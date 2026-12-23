// The server's world is flat: it only knows x and y. The expressway stands on pillars only here,
// on the screen. It never passes over a street one can drive on, so the height depends just on
// how far north a place is: the city is at zero, the ramps climb and the expressway is at the top.
// South of the promenade, the sand goes down to the water.

export const DECK = 84; // 10.5 metres
export const FOOT = -2940, CREST = -3545; // where the ramps start to climb and where they arrive

export const SAND = 1140, WATER = 1400; // where the beach starts and where the car stops, in the water
export const SEA_LEVEL = -7.2;

export function heightAt(z: number): number {
  if (z > SAND) return -9 * Math.min(1, (z - SAND) / (WATER - SAND)) ** 2; // the beach goes down to the sea
  const t = Math.max(0, Math.min(1, (FOOT - z) / (FOOT - CREST)));
  return DECK * (0.55 * t + 0.45 * t * t * (3 - 2 * t)); // almost straight, softer at both ends
}

/** How much the nose of a car goes up, in radians, when it drives in the direction "angle". */
export function slopeAt(z: number, angle: number): number {
  return Math.atan(((heightAt(z + 5) - heightAt(z - 5)) / 10) * Math.sin(angle));
}
