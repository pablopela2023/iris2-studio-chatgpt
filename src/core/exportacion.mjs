import { actual } from './normalizar.mjs';
import { criteriosHistoria } from './criterios.mjs';
import { construirMatriz, construirCsv } from './matriz.mjs';
import { construirDocumentoIris, construirPromptArranque } from './documento-iris.mjs';

function resumir(doc, todas) {
  if (!doc) return null;
  const { n, sha256, contenido } = actual(doc);
  return { estado: doc.estado, version: n, sha256, contenido, aprobacion: doc.aprobacion, ...(todas && { versiones: doc.versiones }) };
}
export function construirExportacion(proyecto, historias, opciones = {}) {
  const { id, nombre, prefijo, perfilNormativo, rutasProtegidas, repo } = proyecto;
  const { filas, excluidas } = construirMatriz(historias);
  return {
    esquema: 'iris2-export/1', generadoEn: opciones.fecha ?? new Date().toISOString(),
    app: { nombre: 'iris2-studio', version: '0.1.0' },
    proyecto: { id, nombre, prefijo, perfilNormativo, rutasProtegidas, repo },
    instrucciones: resumir(proyecto.documentos.instrucciones, opciones.todas),
    historias: historias.map(h => ({
      id: h.id, titulo: h.titulo, intencion: h.intencion, autor: h.autor, creadaEn: h.creadaEn,
      clasificacion: h.clasificacion,
      documentos: Object.fromEntries(Object.entries(h.documentos).map(([tipo, doc]) => [tipo, resumir(doc, opciones.todas)])),
      criterios: criteriosHistoria(h), evidencias: h.evidencias, planAprobado: h.planAprobado
    })),
    matriz: filas, excluidas
  };
}
export function construirArchivos(proyecto, historias, fecha = proyecto.creadoEn) {
  const archivos = {};
  const instrucciones = actual(proyecto.documentos.instrucciones);
  if (instrucciones) archivos['CLAUDE.md'] = archivos['AGENTS.md'] = instrucciones.contenido.replace(/(?:\r?\n)+$/u, '') + '\n';
  for (const historia of historias) {
    const id = historia.id;
    archivos[`iris/${id}.md`] = construirDocumentoIris(proyecto, historia);
    archivos[`iris/${id}-arranque.md`] = construirPromptArranque(proyecto, historia, ['N1', 'N2'].includes(historia.clasificacion?.nivel) ? 'plan' : 'implementar');
    const rutas = {
      tarjeta: `intencion/${id}.md`, 'nota-n0': `intencion/${id}-n0.md`, 'spec-delta': `specs/${id}.md`,
      catalogo: `catalogo/${id}.md`, 'tests-aceptacion': `tests/aceptacion/${id.toLowerCase()}.test.mjs`, evidencia: `evidencia/${id}.md`
    };
    for (const [tipo, ruta] of Object.entries(rutas)) {
      const doc = historia.documentos[tipo];
      if (!doc) continue;
      const version = actual(doc);
      const meta = `iris2 proyecto=${proyecto.id} historia=${id} tipo=${tipo} version=${version.n} estado=${doc.estado} sha256=${version.sha256}`;
      archivos[ruta] = (tipo === 'tests-aceptacion' ? '// ' + meta : '<!-- ' + meta + ' -->') + '\n' + version.contenido;
    }
  }
  archivos['trazabilidad/matriz.csv'] = construirCsv(construirMatriz(historias).filas);
  archivos['iris/export.json'] = JSON.stringify(construirExportacion(proyecto, historias, { fecha }), null, 2) + '\n';
  return Object.fromEntries(Object.entries(archivos).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
}
