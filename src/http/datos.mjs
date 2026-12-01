import { mkdir, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { actual } from '../core/normalizar.mjs';
import { plantilla } from '../core/plantillas.mjs';
import { clasificar } from '../core/clasificador.mjs';
import { nuevaVersion } from '../almacen.mjs';
import { esquema, fallo, historiaId, identificador, lista, noEncontrado, opcional, patron, slugId, texto, textoLinea } from './errores.mjs';

export const tiposHistoria = ['tarjeta', 'nota-n0', 'spec-delta', 'catalogo', 'tests-aceptacion', 'evidencia'];
const prefijo = patron(/^[A-Z]{2,6}$/u);
const rutaProtegida = dato => texto(200)(dato) && !/^(?:[/\\]|[A-Za-z]:)|\.\.|[\r\n\0]/u.test(dato);
export function repoValido(dato, local) {
  if (dato === null) return true;
  if (!dato || typeof dato !== 'object' || Array.isArray(dato) || Object.keys(dato).some(k => !['url', 'ramaBase'].includes(k))) return false;
  const { url, ramaBase = 'main' } = dato;
  const valida = patron(/^(?:https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+|git@github\.com:[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\.git)$/u)(url);
  const validaLocal = local && patron(/^(?:file:\/\/\/|\/)[^\r\n\0]+$/u)(url);
  return (valida || validaLocal) && !url.includes('--upload-pack') && !url.split('/').slice(-2).some(p => ['.', '..'].includes(p))
    && patron(/^(?!-)(?!.*\.\.)[A-Za-z0-9._/-]{1,100}$/u)(ramaBase);
}
const reglasHistoria = { titulo: texto(120), intencion: texto(4000), autor: textoLinea(60) };
const parciales = reglas => Object.fromEntries(Object.entries(reglas).map(([k, regla]) => [k, opcional(regla)]));
const docValido = doc => doc === null || !!(doc && ['borrador', 'aprobado'].includes(doc.estado) &&
  Array.isArray(doc.versiones) && doc.versiones.length && doc.versiones.every((v, i) => v?.n === i + 1 && typeof v.contenido === 'string' && /^[a-f0-9]{64}$/u.test(v.sha256)));

export function datos(al, fecha, local, trabajoActivo = () => false) {
  const proyectos = 'proyectos';
  const carpeta = p => proyectos + '/' + p;
  const historias = p => carpeta(p) + '/historias';
  const campos = {
    nombre: texto(80), perfilNormativo: lista(10, texto(60, 0)),
    rutasProtegidas: lista(20, rutaProtegida), repo: dato => repoValido(dato, local)
  };
  async function proyecto(p) {
    identificador('p', p, slugId);
    return await al.leer(carpeta(p), 'proyecto', d => d?.id === p && prefijo(d.prefijo) &&
      Object.entries(campos).every(([k, regla]) => regla(d[k])) && !!actual(d.documentos?.instrucciones) && docValido(d.documentos.instrucciones)) ?? noEncontrado();
  }
  async function historia(p, h) {
    identificador('p', p, slugId);
    identificador('h', h, historiaId);
    return await al.leer(historias(p), h, d => d?.id === h && Object.entries(reglasHistoria).every(([k, f]) => f(d[k])) &&
      Array.isArray(d.evidencias) && Array.isArray(d.historialClasificacion) && tiposHistoria.every(tipo => docValido(d.documentos?.[tipo]))) ?? noEncontrado();
  }
  const guardarHistoria = (p, h) => al.guardar(historias(p), h.id, h);
  const guardarProyecto = p => al.guardar(carpeta(p.id), 'proyecto', p);
  const listarHistorias = async p => Promise.all((await al.nombres(historias(p))).filter(historiaId).map(h => historia(p, h)));
  const normalizarRepo = repo => repo && { url: repo.url, ramaBase: repo.ramaBase ?? 'main' };
  return {
    proyecto, historia, guardarHistoria, guardarProyecto, listarHistorias,
    async listarProyectos() {
      return Promise.all((await al.nombres(proyectos, '')).filter(slugId).map(async p => {
        const { id, nombre, prefijo } = await proyecto(p);
        return { id, nombre, prefijo };
      }));
    },
    crearProyecto(cuerpo) {
      esquema(cuerpo, { ...parciales(campos), id: slugId, nombre: campos.nombre, prefijo });
      return al.mutex(cuerpo.id, async () => {
        if (await al.leer(carpeta(cuerpo.id), 'proyecto')) fallo(409, 'YA_EXISTE', 'El proyecto ya existe');
        const p = { perfilNormativo: [], rutasProtegidas: [], ...cuerpo, repo: normalizarRepo(cuerpo.repo ?? null), creadoEn: fecha(), documentos: {} };
        p.documentos.instrucciones = nuevaVersion(null, 'instrucciones', plantilla('instrucciones', p), 'sistema', 'plantilla', fecha());
        return guardarProyecto(p);
      });
    },
    editarProyecto(id, cuerpo) {
      esquema(cuerpo, parciales(campos));
      return al.mutex(id, async () => {
        const anterior = await proyecto(id);
        const p = { ...anterior, ...cuerpo, repo: normalizarRepo(cuerpo.repo === undefined ? anterior.repo : cuerpo.repo) };
        if (anterior.repo?.url === p.repo?.url) return guardarProyecto(p);
        if (trabajoActivo(id)) fallo(409, 'TRABAJO_EN_CURSO', 'El proyecto ya tiene un trabajo en curso');
        const clon = al.ruta('repos', id);
        const archivo = al.ruta('repos-archivados', id, randomUUID());
        let archivado = false;
        if (anterior.repo) {
          await mkdir(dirname(archivo), { recursive: true, mode: 0o700 });
          try { await rename(clon, archivo); archivado = true; }
          catch (error) { if (error.code !== 'ENOENT') throw error; }
        }
        try { return await guardarProyecto(p); }
        catch (error) {
          if (archivado) await rename(archivo, clon);
          throw error;
        }
      });
    },
    crearHistoria(id, cuerpo) {
      return al.mutex(id, async () => {
        const p = await proyecto(id);
        const formato = patron(new RegExp(`^${p.prefijo}-\\d{1,6}$`, 'u'));
        esquema(cuerpo, { ...reglasHistoria, id: opcional(formato) });
        const existentes = await al.nombres(historias(id));
        const numero = Math.max(0, ...existentes.filter(formato).map(h => Number(h.split('-')[1]))) + 1;
        const h = cuerpo.id ?? p.prefijo + '-' + numero;
        identificador('id', h, formato);
        if (existentes.includes(h)) fallo(409, 'YA_EXISTE', 'La historia ya existe');
        return guardarHistoria(id, {
          ...cuerpo, id: h, clasificacion: null, historialClasificacion: [], documentos: Object.fromEntries(tiposHistoria.map(tipo => [tipo, null])),
          evidencias: [], planAprobado: null, creadaEn: fecha()
        });
      });
    },
    editarHistoria(p, h, cuerpo) {
      esquema(cuerpo, parciales(reglasHistoria));
      return al.mutex(p, async () => guardarHistoria(p, Object.assign(await historia(p, h), cuerpo)));
    },
    clasificarHistoria(p, h, entrada) {
      const salida = clasificar(entrada);
      return al.mutex(p, async () => {
        const dato = await historia(p, h);
        if (dato.clasificacion) dato.historialClasificacion.push(dato.clasificacion);
        if (dato.clasificacion?.nivel !== salida.nivel) dato.planAprobado = null;
        dato.clasificacion = { ...salida, entrada, fecha: fecha() };
        await guardarHistoria(p, dato);
        return dato.clasificacion;
      });
    }
  };
}
