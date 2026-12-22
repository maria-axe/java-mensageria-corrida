/**
 * What the first visit left ready, stored in the browser (Cache API).
 * It only serves to show something right away on the next reload: the pictures are always remade afterwards.
 */
const STORE = 'blackout-run';

export async function recall(name: string): Promise<string | undefined> {
  try {
    const reply = await (await caches.open(STORE)).match(`/memory/${name}`);
    return reply && URL.createObjectURL(await reply.blob());
  } catch {
    return undefined; // private browsing or no space: loads as if it were the first time
  }
}

export async function remember(name: string, picture: Blob): Promise<void> {
  try {
    await (await caches.open(STORE)).put(`/memory/${name}`, new Response(picture));
  } catch { /* no space: the game works just the same */ }
}
