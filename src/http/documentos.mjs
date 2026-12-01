import { actual, bytes, normalizarNombre } from '../core/normalizar.mjs';
import { validar, invariantes } from '../core/validadores.mjs';
import { derivarTests } from '../core/tests-aceptacion.mjs';
import { criteriosHistoria } from '../core/criterios.mjs';
import { construirEvidencia } from '../core/evidencia.mjs';
import { diff } from '../core/diff.mjs';
import { nuevaVersion } from '../almacen.mjs';
import { tiposHistoria } from './datos.mjs';
import { booleano, esquema, fallo, lista, noEncontrado, opcional, patron, puerta, texto, textoLinea, validacion } from './errores.mjs';

export const conAutor = { autor: textoLinea(60) };
export const conAprobador = { aprobador: textoLinea(60) };
const niveles = ['N1', 'N2'];
export function documentos(al, datos, fecha) {
  async function ambito(p, h, tipo) {
    if (h ? !tiposHistoria.includes(tipo) : tipo !== 'instrucciones') noEncontrado();
    const proyecto = await datos.proyecto(p);
    const historia = h ? await datos.historia(p, h) : null;
    const dueño = historia ?? proyecto;
    const doc = dueño.documentos[tipo];
    const guardar = async nuevo => {
      dueño.documentos[tipo] = nuevo;
      if (historia && ['tarjeta', 'spec-delta'].includes(tipo) && actual(doc)?.n !== actual(nuevo)?.n) historia.planAprobado = null;
      await (historia ? datos.guardarHistoria(p, historia) : datos.guardarProyecto(proyecto));
      return nuevo;
    };
    return { proyecto, historia, doc, guardar, validar: contenido => validar(tipo, contenido, historia) };
  }
  async function obtener(p, h, tipo, exigir = true) {
    const estado = await ambito(p, h, tipo);
    if (!estado.doc && exigir) noEncontrado();
    return estado;
  }
  function presentar(estado, doc, extra) {
    return { ...doc, versionActual: actual(doc), validacion: estado.validar(actual(doc).contenido), ...extra };
  }
  const version = (doc, n) => doc.versiones.find(v => String(v.n) === n) ?? noEncontrado();
  return {
    ambito, presentar,
    async consultar(p, h, tipo) {
      const estado = await obtener(p, h, tipo);
      return presentar(estado, estado.doc);
    },
    async validar(p, h, tipo, cuerpo) {
      esquema(cuerpo, { contenido: dato => typeof dato === 'string', tipo: opcional(dato => dato === tipo) });
      if (bytes(cuerpo.contenido) > 65536) fallo(413, 'DEMASIADO_GRANDE', 'El documento supera 64 KB');
      return (await ambito(p, h, tipo)).validar(cuerpo.contenido);
    },
    guardar(p, h, tipo, cuerpo) {
      esquema(cuerpo, { ...conAutor, contenido: dato => typeof dato === 'string' });
      if (bytes(cuerpo.contenido) > 65536) fallo(413, 'DEMASIADO_GRANDE', 'El documento supera 64 KB');
      if (tipo === 'evidencia') validacion([{ campo: 'tipo', mensaje: 'La evidencia procede del registro de evidencia' }]);
      return al.mutex(p, async () => {
        const estado = await ambito(p, h, tipo);
        if (actual(estado.doc)?.contenido === cuerpo.contenido) return presentar(estado, estado.doc, { sinCambios: true });
        return presentar(estado, await estado.guardar(nuevaVersion(estado.doc, tipo, cuerpo.contenido, cuerpo.autor, 'manual', fecha())));
      });
    },
    aprobar(p, h, tipo, cuerpo) {
      esquema(cuerpo, conAprobador);
      if (!['tarjeta', 'spec-delta', 'catalogo', 'instrucciones', 'nota-n0'].includes(tipo)) validacion([{ campo: 'tipo', mensaje: 'Documento no aprobable' }]);
      return al.mutex(p, async () => {
        const estado = await ambito(p, h, tipo);
        const nivel = estado.historia?.clasificacion?.nivel;
        if ((tipo === 'tarjeta' && nivel === 'SPIKE') || (tipo === 'catalogo' && !niveles.includes(nivel))) puerta(['clasificacion']);
        if (!estado.doc) noEncontrado();
        const actualDoc = actual(estado.doc);
        const { valido, errores } = estado.validar(actualDoc.contenido);
        if (!valido) fallo(422, 'DOCUMENTO_INVALIDO', 'El documento contiene errores', errores);
        if (normalizarNombre(cuerpo.aprobador) === normalizarNombre(estado.historia?.autor ?? actualDoc.autor)) fallo(422, 'APROBADOR_ES_AUTOR', 'El aprobador debe ser otra persona');
        estado.doc.aprobacion = { por: cuerpo.aprobador, fecha: fecha(), version: actualDoc.n };
        estado.doc.estado = 'aprobado';
        return presentar(estado, await estado.guardar(estado.doc));
      });
    },
    async versiones(p, h, tipo) {
      return (await obtener(p, h, tipo)).doc.versiones.map(({ contenido, ...metadatos }) => metadatos).reverse();
    },
    async version(p, h, tipo, n) { return version((await obtener(p, h, tipo)).doc, n); },
    restaurar(p, h, tipo, n, cuerpo) {
      esquema(cuerpo, conAutor);
      return al.mutex(p, async () => {
        const estado = await obtener(p, h, tipo);
        const previa = version(estado.doc, n);
        return presentar(estado, await estado.guardar(nuevaVersion(estado.doc, tipo, previa.contenido, cuerpo.autor, 'restaurado:' + n, fecha())));
      });
    },
    async diff(p, h, tipo, query) {
      const de = query.get('de');
      const a = query.get('a');
      if (!/^\d+$/u.test(de) || !/^\d+$/u.test(a)) validacion([{ campo: 'de/a', mensaje: 'Indica dos versiones' }]);
      const { doc } = await obtener(p, h, tipo);
      return { diff: diff(version(doc, de).contenido, version(doc, a).contenido) };
    },
    derivar(p, h, cuerpo) {
      esquema(cuerpo, conAutor);
      return al.mutex(p, async () => {
        const tipo = 'tests-aceptacion';
        const estado = await ambito(p, h, tipo);
        if (!niveles.includes(estado.historia.clasificacion?.nivel)) puerta(['clasificacion']);
        const contenido = derivarTests(estado.historia);
        return presentar(estado, await estado.guardar(nuevaVersion(estado.doc, tipo, contenido, cuerpo.autor, 'derivado', fecha())));
      });
    },
    evidencia(p, h, cuerpo, trabajos) {
      esquema(cuerpo, {
        commit: patron(/^[a-f0-9]{7,40}$/iu), pr: patron(/^(?:#\d+|https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+)$/u),
        ...conAutor, ...conAprobador, ciRun: opcional(textoLinea(60)), release: opcional(textoLinea(60)), agente: opcional(textoLinea(60)),
        datosPersonales: booleano, invariantes: opcional(lista(200, patron(/^INV-\d+$/u))),
        resultados: opcional(dato => dato && typeof dato === 'object' && !Array.isArray(dato) && Object.values(dato).every(v => ['ok', 'fallo'].includes(v)))
      });
      return al.mutex(p, async () => {
        const estado = await ambito(p, h, 'evidencia');
        if (normalizarNombre(cuerpo.aprobador) === normalizarNombre(cuerpo.autor)) fallo(422, 'APROBADOR_ES_AUTOR', 'El aprobador debe ser otra persona');
        const inv = new Set(invariantes(actual(estado.proyecto.documentos.instrucciones).contenido).map(i => i.id));
        if (cuerpo.invariantes?.some(id => !inv.has(id))) fallo(422, 'INVARIANTE_DESCONOCIDO', 'Un invariante no existe');
        const pruebas = new Set(criteriosHistoria(estado.historia).map(c => c.test));
        if (Object.keys(cuerpo.resultados ?? {}).some(test => !pruebas.has(test))) fallo(422, 'TEST_DESCONOCIDO', 'Un test no existe');
        const ultimo = cuerpo.agente ? null : (await trabajos()).find(t => t.proyecto === p && t.historia === h && t.estado === 'ok');
        const agente = cuerpo.agente ?? (ultimo?.agente === 'claude' ? 'Claude Code' : ultimo?.agente === 'codex' ? 'Codex' : 'agente de código');
        const e = { ...cuerpo, agente, fecha: fecha() };
        estado.historia.evidencias.push(e);
        const doc = await estado.guardar(nuevaVersion(estado.doc, 'evidencia', construirEvidencia(estado.historia), cuerpo.autor, 'evidencia', fecha()));
        return { ...e, documento: doc };
      });
    }
  };
}
