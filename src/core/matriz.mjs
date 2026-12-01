import { criteriosHistoria } from './criterios.mjs';
import { ultimoResultado } from './evidencia.mjs';
export const columnas = ['historia', 'criterio', 'test', 'commit', 'pr', 'aprobador', 'ci_run', 'release', 'estado'];

export function construirMatriz(historias) {
  const filas = [];
  const excluidas = [];
  for (const historia of [...historias].sort((a, b) => a.id.localeCompare(b.id, 'es', { numeric: true }))) {
    const nivel = historia.clasificacion?.nivel;
    if (!nivel || nivel === 'SPIKE') {
      excluidas.push({ historia: historia.id, motivo: nivel ?? 'SIN_CLASIFICAR' });
      continue;
    }
    const e = historia.evidencias.at(-1) ?? {};
    for (const { local, test } of criteriosHistoria(historia)) {
      const datos = {
        historia: historia.id, criterio: local, test, commit: e.commit ?? '', pr: e.pr ?? '',
        aprobador: e.aprobador ?? '', ci_run: e.ciRun ?? '', release: e.release ?? ''
      };
      filas.push({ ...datos, estado: Object.values(datos).every(Boolean) && ultimoResultado(historia, test) === 'ok' ? 'completo' : 'pendiente' });
    }
  }
  return { filas, excluidas };
}
function celda(valor) {
  const texto = String(valor ?? '').replace(/^[=+\-@\t\r]/u, coincidencia => "'" + coincidencia);
  return /[,"\n\r]/u.test(texto) ? '"' + texto.replaceAll('"', '""') + '"' : texto;
}
export function construirCsv(filas) {
  return [columnas.join(','), ...filas.map(fila => columnas.map(columna => celda(fila[columna])).join(',')), ''].join('\r\n');
}
