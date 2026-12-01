import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { actual } from './core/normalizar.mjs';
import { validar } from './core/validadores.mjs';
import { construirArchivos } from './core/exportacion.mjs';
import { construirPromptArranque } from './core/documento-iris.mjs';
import { comprobarOrigen, escribirArchivos, existe, git } from './github.mjs';
import { booleano, esquema, fallo, identificador, noEncontrado, puerta, uuid } from './http/errores.mjs';
import { conAprobador } from './http/documentos.mjs';

export function construirArgsAgente(agente, modo, cwd, prompt) {
  if (agente === 'claude') return ['-p', '--permission-mode', modo === 'plan' ? 'plan' : 'acceptEdits', '--output-format', 'json', '--', prompt];
  if (agente === 'codex') return ['exec', '--sandbox', modo === 'plan' ? 'read-only' : 'workspace-write', '--cd', cwd, '--skip-git-repo-check', '--json', '--', prompt];
  throw new TypeError('Agente no válido');
}
const niveles = ['N1', 'N2'];
const modos = ['plan', 'implementar'];
const validado = (tipo, doc, h) => !!doc && validar(tipo, actual(doc).contenido, h).valido;
const versiones = h => Object.fromEntries(['tarjeta', 'spec-delta'].map(tipo => [tipo, actual(h.documentos[tipo])?.n ?? null]));
function faltantes(proyecto, historia, modo) {
  const faltan = [];
  if (!validado('instrucciones', proyecto.documentos.instrucciones, historia)) faltan.push('instrucciones');
  const nivel = historia.clasificacion?.nivel;
  if (nivel === 'N0') {
    if (!validado('nota-n0', historia.documentos['nota-n0'], historia)) faltan.push('nota-n0');
    if (modo !== 'implementar') faltan.push('modo');
  } else if (niveles.includes(nivel)) {
    for (const tipo of nivel === 'N1' ? ['tarjeta'] : ['tarjeta', 'spec-delta']) {
      const d = historia.documentos[tipo];
      if (d?.estado !== 'aprobado' || !validado(tipo, d, historia)) faltan.push(tipo);
    }
    if (modo === 'implementar' && !historia.planAprobado) faltan.push('planAprobado');
  } else faltan.push('clasificacion');
  return faltan;
}

export function agentes(al, datos, config, entorno, fecha) {
  const activos = new Set();
  const idsIniciados = new Set();
  const guardar = t => al.guardar('trabajos', t.id, t);
  async function trabajo(id) {
    identificador('id', id, uuid);
    const t = await al.leer('trabajos', id) ?? noEncontrado();
    if (t.estado === 'en_curso' && !idsIniciados.has(id)) {
      t.estado = 'error';
      t.fin = fecha();
      t.salida = 'El servidor se reinició antes de registrar el resultado';
      await guardar(t);
    }
    return t;
  }
  async function listar() {
    const lista = await Promise.all((await al.nombres('trabajos')).filter(uuid).map(trabajo));
    return lista.sort((a, b) => b.inicio.localeCompare(a.inicio));
  }
  async function ejecutar(t, env) {
    try {
      const salida = await config.ejecutar(t.comando, t.args, { cwd: t.cwd, env, timeoutMs: config.agenteTimeout });
      t.codigoSalida = salida.codigoSalida;
      t.salida = Buffer.from(config.ocultar(salida.salida ?? '')).subarray(-1048576).toString();
      t.estado = salida.timeout ? 'timeout' : salida.codigoSalida === 0 ? 'ok' : 'error';
    } catch {
      t.estado = 'error';
      t.salida = 'No se pudo ejecutar el trabajo';
    }
    t.fin = fecha();
    try { await guardar(t); } finally { activos.delete(t.proyecto); }
  }
  return {
    trabajo, listar, activo: id => activos.has(id),
    async prompt(p, h, modo) {
      esquema({ modo }, { modo: m => modos.includes(m) });
      const proyecto = await datos.proyecto(p);
      const historia = await datos.historia(p, h);
      if (historia.clasificacion?.nivel === 'N0' && modo === 'plan') puerta(['modo']);
      return { prompt: construirPromptArranque(proyecto, historia, modo) };
    },
    lanzar(p, h, cuerpo) {
      esquema(cuerpo, { modo: m => modos.includes(m), agente: a => ['claude', 'codex'].includes(a), dryRun: booleano });
      return al.mutex(p, async () => {
        const proyecto = await datos.proyecto(p);
        const historia = await datos.historia(p, h);
        const { agente, modo, dryRun } = cuerpo;
        const faltan = faltantes(proyecto, historia, modo);
        if (faltan.length) puerta(faltan);
        const cwd = al.ruta(proyecto.repo ? 'repos' : 'trabajo', p);
        const prompt = construirPromptArranque(proyecto, historia, modo);
        const comando = agente === 'claude' ? config.claudeCmd : config.codexCmd;
        const args = construirArgsAgente(agente, modo, cwd, prompt);
        if (dryRun) return { agente, comando, args, cwd, prompt };
        if (activos.has(p)) fallo(409, 'TRABAJO_EN_CURSO', 'El proyecto ya tiene un trabajo en curso');
        const env = await entorno();
        const ejecutarGit = git(config, env);
        const dir = await existe(cwd);
        if (dir && !dir.isDirectory()) fallo(502, 'GIT_ERROR', 'El directorio de trabajo no es válido');
        if (!dir && proyecto.repo) {
          await mkdir(dirname(cwd), { recursive: true });
          await ejecutarGit('clone', ['clone', '--', proyecto.repo.url, cwd]);
        } else if (proyecto.repo) {
          await comprobarOrigen(ejecutarGit, cwd, proyecto.repo.url);
        } else if (!(await existe(cwd + '/.git'))) {
          await mkdir(cwd, { recursive: true });
          await ejecutarGit('init', ['-C', cwd, 'init']);
        }
        const archivos = construirArchivos(proyecto, [historia]);
        archivos[`iris/${h}-arranque.md`] = prompt;
        await escribirArchivos(cwd, archivos);
        const t = { id: randomUUID(), proyecto: p, historia: h, agente, modo, estado: 'en_curso', inicio: fecha(),
          fin: null, codigoSalida: null, salida: '', comando, args, cwd, versiones: versiones(historia) };
        idsIniciados.add(t.id);
        try { await guardar(t); }
        catch (error) { idsIniciados.delete(t.id); throw error; }
        activos.add(p);
        void ejecutar(t, env).catch(() => {});
        return { trabajoId: t.id };
      });
    },
    aprobar(p, h, cuerpo) {
      esquema(cuerpo, { ...conAprobador, trabajoId: uuid });
      return al.mutex(p, async () => {
        const historia = await datos.historia(p, h);
        const t = await trabajo(cuerpo.trabajoId);
        const actuales = versiones(historia);
        if (t.proyecto !== p || t.historia !== h || t.modo !== 'plan' || t.estado !== 'ok' ||
            Object.keys(actuales).some(tipo => actuales[tipo] !== t.versiones?.[tipo])) puerta(['trabajoId']);
        historia.planAprobado = { trabajoId: t.id, aprobador: cuerpo.aprobador, fecha: fecha(), versiones: actuales };
        await datos.guardarHistoria(p, historia);
        return historia.planAprobado;
      });
    }
  };
}
