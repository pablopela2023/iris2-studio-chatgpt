import { actual, lineas, sinTildes } from './normalizar.mjs';

export function extraerLineas(texto, patron) {
  const criterios = [];
  let ultimo;
  for (const [indice, linea] of lineas(texto).entries()) {
    const coincidencia = linea.match(patron);
    if (coincidencia) {
      ultimo = { local: coincidencia[1], texto: coincidencia[2].trim(), linea: indice + 1 };
      criterios.push(ultimo);
    } else if (ultimo && /^\s+\S/.test(linea) && !/^\s*(?:-|E\d)/.test(linea)) {
      ultimo.texto += ' ' + linea.trim();
    } else {
      ultimo = undefined;
    }
  }
  return criterios;
}

export const tarjeta = /^\s*-\s+(CA\d+)\s+(\S.*)$/u;
export const delta = /^\s*(E\d+)\s+(\S.*)$/u;
export const catalogo = historia => new RegExp(`^\\s*-\\s+${historia}\\.(C\\d{2})\\s+(\\S.*)$`, 'u');

export function slug(texto) {
  const simple = sinTildes(texto.toLowerCase()).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  if (simple.length <= 40) return simple;
  const limite = simple.lastIndexOf('_', 40);
  return simple.slice(0, limite > 0 ? limite : 40);
}

export function criteriosHistoria(historia) {
  const nivel = historia.clasificacion?.nivel;
  if (nivel === 'N0') return [{
    id: historia.id + '.N0', local: 'N0', origen: 'nota-n0',
    texto: historia.clasificacion.entrada.testExistente,
    test: historia.clasificacion.entrada.testExistente
  }];
  if (!['N1', 'N2'].includes(nivel)) return [];
  const prefijo = historia.id.toLowerCase().replace('-', '');
  const usados = new Map();
  return [['tarjeta', tarjeta], ['catalogo', catalogo(historia.id)], ['spec-delta', delta]]
    .flatMap(([origen, patron]) => extraerLineas(actual(historia.documentos[origen])?.contenido ?? '', patron)
      .sort((a, b) => a.local.localeCompare(b.local, 'es', { numeric: true }))
      .map(({ local, texto }) => {
        const base = `test_${prefijo}_${local.toLowerCase()}_${slug(texto)}`;
        const cantidad = (usados.get(base) ?? 0) + 1;
        usados.set(base, cantidad);
        return { id: historia.id + '.' + local, local, origen, texto, test: cantidad === 1 ? base : base + '_' + cantidad };
      }));
}
