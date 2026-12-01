import { normalizarLineas } from './normalizar.mjs';

// Hirschberg reconstruye la subsecuencia común con memoria lineal.
function longitudes(a, b) {
  const fila = new Uint32Array(b.length + 1);
  for (const linea of a) {
    let diagonal = 0;
    for (let j = 1; j <= b.length; j++) {
      const anterior = fila[j];
      fila[j] = linea === b[j - 1] ? diagonal + 1 : Math.max(fila[j], fila[j - 1]);
      diagonal = anterior;
    }
  }
  return fila;
}

function comunes(a, b) {
  if (!a.length || !b.length) return [];
  if (a.length === 1) return b.includes(a[0]) ? a : [];
  const mitad = Math.floor(a.length / 2);
  const izquierda = longitudes(a.slice(0, mitad), b);
  const derecha = longitudes(a.slice(mitad).reverse(), [...b].reverse());
  let corte = 0;
  for (let i = 1; i <= b.length; i++) {
    if (izquierda[i] + derecha[b.length - i] > izquierda[corte] + derecha[b.length - corte]) corte = i;
  }
  return comunes(a.slice(0, mitad), b.slice(0, corte)).concat(comunes(a.slice(mitad), b.slice(corte)));
}
export function diff(base, propuesta) {
  const separar = texto => texto ? normalizarLineas(texto).split('\n') : [];
  const a = separar(base);
  const b = separar(propuesta);
  let i = 0;
  let j = 0;
  const operaciones = [];
  while (i < a.length && j < b.length && a[i] === b[j]) {
    operaciones.push({ op: '=', texto: a[i++] });
    j++;
  }
  const bValores = new Set(b.slice(j));
  const iguales = comunes(a.slice(i).filter(linea => bValores.has(linea)), b.slice(j));
  for (const texto of iguales) {
    while (a[i] !== texto) operaciones.push({ op: '-', texto: a[i++] });
    while (b[j] !== texto) operaciones.push({ op: '+', texto: b[j++] });
    operaciones.push({ op: '=', texto });
    i++;
    j++;
  }
  while (i < a.length) operaciones.push({ op: '-', texto: a[i++] });
  while (j < b.length) operaciones.push({ op: '+', texto: b[j++] });
  return operaciones;
}
