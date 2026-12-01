import { mkdir, readFile, readdir, rename, writeFile, rm } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { actual } from './core/normalizar.mjs';
import { fallo } from './http/errores.mjs';

export function crearAlmacen(base) {
  const raiz = resolve(base);
  const candados = new Map();
  function ruta(...segmentos) {
    const destino = resolve(raiz, ...segmentos);
    if (!destino.startsWith(raiz + sep)) fallo(400, 'VALIDACION', 'Ruta de datos no válida');
    return destino;
  }
  async function leer(carpeta, nombre, verificar = dato => dato && typeof dato === 'object') {
    try {
      const dato = JSON.parse(await readFile(ruta(carpeta, nombre + '.json'), 'utf8'));
      if (!verificar(dato)) throw new SyntaxError();
      return dato;
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      if (error instanceof SyntaxError) fallo(500, 'DATOS_CORRUPTOS', 'El archivo de datos no es válido');
      throw error;
    }
  }
  async function guardar(carpeta, nombre, datos) {
    await mkdir(carpeta ? ruta(carpeta) : raiz, { recursive: true, mode: 0o700 });
    const final = ruta(carpeta, nombre + '.json');
    const temporal = final + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporal, JSON.stringify(datos, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
      await rename(temporal, final);
    } finally { await rm(temporal, { force: true }); }
    return datos;
  }
  async function nombres(carpeta, sufijo = '.json') {
    const entradas = await readdir(ruta(carpeta), { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    return entradas.filter(e => sufijo ? e.isFile() && e.name.endsWith(sufijo) : e.isDirectory())
      .map(e => sufijo ? e.name.slice(0, -sufijo.length) : e.name).sort();
  }
  async function mutex(clave, operar) {
    const anterior = candados.get(clave) ?? Promise.resolve();
    const tarea = anterior.catch(() => {}).then(operar);
    candados.set(clave, tarea);
    try { return await tarea; } finally { if (candados.get(clave) === tarea) candados.delete(clave); }
  }
  return { ruta, leer, guardar, nombres, mutex };
}

export function nuevaVersion(doc, tipo, contenido, autor, origen, fecha, proveedor = null, modelo = null) {
  const anterior = actual(doc);
  const version = {
    n: (anterior?.n ?? 0) + 1, contenido, sha256: createHash('sha256').update(contenido).digest('hex'),
    origen, autor, fecha, proveedor, modelo
  };
  return {
    tipo, estado: 'borrador', aprobacion: null, versiones: [...(doc?.versiones ?? []), version],
    ...(doc?.aprobacion || doc?.historialAprobaciones ? {
      historialAprobaciones: [...(doc.historialAprobaciones ?? []), ...(doc.aprobacion ? [doc.aprobacion] : [])]
    } : {})
  };
}
