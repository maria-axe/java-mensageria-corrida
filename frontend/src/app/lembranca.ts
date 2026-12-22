/**
 * O que a primeira visita deixou pronto, guardado no navegador (Cache API).
 * Serve só para mostrar algo na hora no próximo F5: as imagens são sempre refeitas em seguida.
 */
const GAVETA = 'blackout-run';

export async function lembrar(nome: string): Promise<string | undefined> {
  try {
    const resposta = await (await caches.open(GAVETA)).match(`/lembranca/${nome}`);
    return resposta && URL.createObjectURL(await resposta.blob());
  } catch {
    return undefined; // navegação privada ou sem espaço: carrega como na primeira vez
  }
}

export async function guardar(nome: string, imagem: Blob): Promise<void> {
  try {
    await (await caches.open(GAVETA)).put(`/lembranca/${nome}`, new Response(imagem));
  } catch { /* sem espaço: o jogo funciona igual */ }
}
