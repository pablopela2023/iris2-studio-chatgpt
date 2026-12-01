import { mkdir, lstat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { construirArchivos } from './core/exportacion.mjs';
import { esquema, booleano, fallo, historiaId, lista, opcional, validacion } from './http/errores.mjs';

export const existe = async ruta => lstat(ruta).catch(e => {
  if (e.code === 'ENOENT') return null;
  throw e;
});
export async function escribirArchivos(cwd, archivos) {
  const raiz = resolve(cwd);
  if (!(await existe(raiz))?.isDirectory()) throw new Error('El destino debe ser un directorio');
  for (const [ruta, contenido] of Object.entries(archivos)) {
    const destino = resolve(raiz, ruta);
    if (!destino.startsWith(raiz + sep)) throw new Error('Ruta de exportación no válida');
    for (let carpeta = dirname(destino); carpeta !== raiz; carpeta = dirname(carpeta)) {
      const dato = await existe(carpeta);
      if (dato && !dato.isDirectory()) throw new Error('Ruta de exportación no permitida');
    }
    const existente = await existe(destino);
    if (existente && (!existente.isFile() || existente.nlink > 1)) throw new Error('Archivo de exportación no permitido');
    await mkdir(dirname(destino), { recursive: true });
    await writeFile(destino, contenido, 'utf8');
  }
}
export function git(config, env) {
  return async (paso, args) => {
    const e = await config.ejecutar(config.gitCmd, args, { env: { ...env, GIT_TERMINAL_PROMPT: '0' }, timeoutMs: 120000 });
    if (e.timeout || e.codigoSalida !== 0) fallo(502, 'GIT_ERROR', `Falló el paso ${paso}`, [{ paso, stderr: config.ocultar(e.stderr?.slice(-2048) ?? '') }]);
    return e.stdout ?? e.salida ?? '';
  };
}
export async function comprobarOrigen(ejecutar, cwd, url) {
  const origen = (await ejecutar('comprobar origen', ['-C', cwd, 'config', '--local', '--get', 'remote.origin.url'])).trim();
  if (origen !== url) fallo(409, 'PUERTA_CERRADA', 'El clon conserva otra URL de origen. Restaura la URL anterior o mueve el clon antes de continuar', [], { faltan: ['repo'] });
}

export function github(al, datos, config, entorno, trabajoActivo) {
  const ultimaRama = new Map();
  return async (id, cuerpo) => {
    esquema(cuerpo, { dryRun: booleano, historias: opcional(lista(10000, historiaId)) });
    return al.mutex(id, async () => {
      const proyecto = await datos.proyecto(id);
      if (!proyecto.repo) fallo(409, 'SIN_REPO', 'Configura un repositorio para exportar');
      const historias = await datos.listarHistorias(id);
      const faltan = (cuerpo.historias ?? []).filter(h => !historias.some(d => d.id === h));
      if (faltan.length) validacion(faltan.map(h => ({ campo: 'historias', mensaje: 'No existe ' + h })));
      const elegidas = cuerpo.historias ? historias.filter(h => cuerpo.historias.includes(h.id)) : historias;
      const fecha = new Date(config.ahora()).toISOString();
      let instante = Math.floor(Date.parse(fecha) / 1000) * 1000;
      const nombreRama = tiempo => 'iris/export-' + new Date(tiempo).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
      const cwd = al.ruta('repos', id);
      const archivos = construirArchivos(proyecto, elegidas, fecha);
      const rutas = Object.keys(archivos);
      const clon = await existe(cwd);
      if (clon && !clon.isDirectory()) fallo(502, 'GIT_ERROR', 'La ruta del clon no es un directorio');
      instante = Math.max(instante, (ultimaRama.get(id) ?? -Infinity) + 1000);
      while (clon && await existe(join(cwd, '.git', 'refs', 'heads', nombreRama(instante)))) instante += 1000;
      const rama = nombreRama(instante);
      const pasos = [
        ...(!clon ? [['clone', ['clone', '--', proyecto.repo.url, cwd]]] : []),
        ['fetch', ['-C', cwd, 'fetch', 'origin']],
        ['switch', ['-C', cwd, 'switch', '-C', rama, 'origin/' + proyecto.repo.ramaBase]],
        ['add', ['-C', cwd, 'add', '--', ...rutas]],
        ['commit', ['-C', cwd, 'commit', '-m', elegidas.map(h => h.id).join(', ') + ': exporta documentos IRIS 2']],
        ['push', ['-C', cwd, 'push', '-u', 'origin', rama]]
      ];
      if (cuerpo.dryRun) return { rama, comandos: pasos.map(([, args]) => [config.gitCmd, ...args]), archivos: rutas };
      const ejecutar = git(config, await entorno());
      if (trabajoActivo(id)) fallo(409, 'TRABAJO_EN_CURSO', 'El proyecto ya tiene un trabajo en curso');
      if (!clon) await mkdir(dirname(cwd), { recursive: true });
      else {
        await comprobarOrigen(ejecutar, cwd, proyecto.repo.url);
        const staged = await ejecutar('comprobar índice', ['-C', cwd, 'diff', '--cached', '--name-only']);
        if (staged.trim()) fallo(409, 'PUERTA_CERRADA', 'El clon tiene cambios en el índice. Retíralos del índice antes de exportar', [], { faltan: ['indiceLimpio'] });
      }
      ultimaRama.set(id, instante);
      for (const [paso, args] of pasos) {
        if (paso === 'add') {
          try { await escribirArchivos(cwd, archivos); }
          catch { fallo(502, 'GIT_ERROR', 'Falló el paso de escritura de archivos', [{ paso: 'escribir' }]); }
        }
        await ejecutar(paso, paso === 'commit' ? [...args, '--only', '--', ...rutas] : args);
      }
      const commit = (await ejecutar('rev-parse', ['-C', cwd, 'rev-parse', 'HEAD'])).trim();
      const base = proyecto.repo.url.replace(/^git@github\.com:/u, 'https://github.com/').replace(/\.git$/u, '');
      const urlComparar = base.startsWith('https://github.com/') ? `${base}/compare/${proyecto.repo.ramaBase}...${rama}` : null;
      return { rama, commit, urlComparar };
    });
  };
}
