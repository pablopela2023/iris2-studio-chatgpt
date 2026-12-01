export const normalizarLineas = texto => texto.replace(/\r\n/g, '\n');
export function lineas(texto) {
  const todas = normalizarLineas(texto).split('\n');
  return todas.slice(0, todas.findLastIndex(linea => linea.trim()) + 1);
}
export const sinTildes = texto => texto.normalize('NFD').replace(/\p{M}/gu, '');
export const normalizarNombre = texto => sinTildes(texto.trim().replace(/^@+/, '').trim().toLowerCase()).replace(/\s+/g, ' ');
export const actual = documento => documento?.versiones.at(-1);
export const bytes = texto => new TextEncoder().encode(texto).length;
