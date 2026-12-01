import { createServer } from 'node:http';
import { readFile, realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearAlmacen } from './almacen.mjs';
import { datos } from './http/datos.mjs';
import { documentos } from './http/documentos.mjs';
import { inteligencia } from './http/propuestas.mjs';
import { sesiones } from './http/sesiones.mjs';
import { fallo, noEncontrado, validacion } from './http/errores.mjs';
import { rutas } from './http/rutas.mjs';
import { construirOpenApi } from './openapi.mjs';
import { ejecutar, entornoProceso } from './ejecutor.mjs';
import { github } from './github.mjs';
import { agentes } from './agentes.mjs';

const raiz = dirname(dirname(fileURLToPath(import.meta.url)));
const limite = 256 * 1024;
const csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const mimes = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css' };

export function configuracion(env, archivo = {}) {
  const { IRIS_TOKEN: token } = env;
  if (typeof token !== 'string' || token.length < 32) throw new Error('IRIS_TOKEN debe tener al menos 32 caracteres');
  const numero = (dato, minimo, maximo) => {
    const n = Number(dato);
    if (!Number.isInteger(n) || n < minimo || n > maximo) throw new Error('Configuración numérica fuera de rango');
    return n;
  };
  return {
    env, token, host: env.IRIS_HOST ?? archivo.host ?? '127.0.0.1',
    puerto: numero(env.IRIS_PUERTO ?? archivo.puerto ?? 8787, 0, 65535),
    data: env.IRIS_DATA ?? archivo.data ?? join(homedir(), '.local/share/iris2'),
    origenFijo: env.IRIS_ORIGEN ?? archivo.origen,
    secure: (env.IRIS_COOKIE_SECURE ?? archivo.cookieSecure) === '1',
    gitCmd: env.IRIS_GIT_CMD ?? archivo.gitCmd ?? 'git',
    claudeCmd: env.IRIS_CLAUDE_CMD ?? archivo.claudeCmd ?? 'claude',
    codexCmd: env.IRIS_CODEX_CMD ?? archivo.codexCmd ?? 'codex',
    iaTimeout: numero(env.IRIS_IA_TIMEOUT_MS ?? archivo.iaTimeout ?? 120000, 1, 2147483647),
    agenteTimeout: numero(env.IRIS_AGENTE_TIMEOUT_MS ?? archivo.agenteTimeout ?? 1800000, 1, 2147483647),
    local: env.IRIS_REPO_PERMITIR_LOCAL === '1'
  };
}
async function cuerpoJson(req, exige) {
  if (Number(req.headers['content-length']) > limite) fallo(413,'DEMASIADO_GRANDE','El cuerpo supera 256 KB');
  const partes = [];
  let total = 0;
  for await (const parte of req.iterator({ destroyOnReturn: false })) {
    total += parte.length;
    if (total > limite) {
      req.resume();
      fallo(413,'DEMASIADO_GRANDE','El cuerpo supera 256 KB');
    }
    partes.push(parte);
  }
  if (!total && !exige) return null;
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') fallo(415,'TIPO_NO_SOPORTADO','Usa application/json');
  try { return JSON.parse(Buffer.concat(partes).toString('utf8')); }
  catch { fallo(400,'JSON_INVALIDO','El cuerpo no contiene JSON válido'); }
}
async function estatico(ruta) {
  const core = ruta.startsWith('/core/');
  const base = join(raiz, core ? 'src/core' : 'public');
  const parte = core ? ruta.slice(6) : ruta === '/' ? 'index.html' : ruta.slice(1);
  const archivo = resolve(base, parte);
  const mime = mimes[extname(archivo)];
  if (!mime || !archivo.startsWith(base + sep)) noEncontrado();
  try {
    const real = await realpath(archivo);
    if (!real.startsWith(base + sep)) noEncontrado();
    return { contenido: await readFile(real), mime };
  } catch (e) {
    if (['ENOENT','EISDIR','ENOTDIR'].includes(e.code)) noEncontrado();
    throw e;
  }
}
function enviar(res, estado, contenido, mime = 'application/json', ocultar = s => s) {
  res.statusCode = estado;
  if (estado === 204) return res.end();
  res.setHeader('Content-Type', mime + '; charset=utf-8');
  return res.end(mime === 'application/json' ? JSON.stringify(contenido, (_, v) => typeof v === 'string' ? ocultar(v) : v)
    : typeof contenido === 'string' ? ocultar(contenido) : contenido);
}
export function crearServidor(opciones = {}) {
  const config = {
    ...configuracion(opciones.env ?? process.env, opciones.config),
    ahora: opciones.ahora ?? Date.now, ejecutar: opciones.ejecutar ?? ejecutar, fetcher: opciones.fetcher
  };
  const al = crearAlmacen(config.data);
  const fecha = () => new Date(config.ahora()).toISOString();
  const d = datos(al, fecha, config.local, id => a.activo(id));
  const docs = documentos(al, d, fecha);
  const ia = inteligencia(al, docs, config, fecha);
  const listaClaves = new Set([config.token]);
  config.ocultar = texto => [...listaClaves].reduce((salida, clave) => salida.replaceAll(clave, '***'), texto);
  const entorno = async () => entornoProceso(config.env, await ia.listar());
  const a = agentes(al,d,config,entorno,fecha);
  const s = sesiones({ ...config, origen: () => config.origenFijo ?? `http://${config.host}:${servidor.address()?.port ?? config.puerto}` });
  const tabla = rutas({ sesiones:s, datos:d, docs, ia, github:github(al,d,config,entorno,a.activo), agentes:a, fecha, openapi:() => construirOpenApi(tabla) });
  const servidor = createServer(async (req,res) => {
    const inicio = config.ahora();
    let rutaLog = '(ruta desconocida)';
    const bruta = req.url.split('?')[0];
    const api = bruta.startsWith('/api/');
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    if (api) res.setHeader('Cache-Control', 'no-store');
    try {
      let ruta;
      try { ruta = decodeURIComponent(bruta); } catch { noEncontrado(); }
      if (!ruta.startsWith('/') || ruta.includes('..') || /[\\\0]/u.test(ruta) || ruta.startsWith('//') || /%2f/iu.test(bruta)) noEncontrado();
      if (!api) {
        if (req.method !== 'GET' && req.method !== 'HEAD') noEncontrado();
        const { contenido,mime } = await estatico(ruta);
        rutaLog = ruta === '/' ? '/' : '(estático)';
        enviar(res,200,req.method === 'HEAD' ? '' : contenido,mime);
        return;
      }
      const segmentos = ruta.split('/');
      const parametros = r => {
        const esperados = r.ruta.split('/');
        if (esperados.length !== segmentos.length) return null;
        const resultado = {};
        for (const [i, segmento] of esperados.entries()) {
          if (segmento.startsWith(':')) resultado[segmento.slice(1)] = segmentos[i];
          else if (segmento !== segmentos[i]) return null;
        }
        return resultado;
      };
      const candidatas = tabla.filter(r => parametros(r));
      const r = candidatas.find(r => r.metodo === req.method);
      if (!r?.publica) s.autenticar(req);
      if (!r) {
        if (!candidatas.length) noEncontrado();
        res.setHeader('Allow', candidatas.map(r => r.metodo).join(', '));
        fallo(405,'METODO_NO_PERMITIDO','El método no está permitido en esta ruta');
      }
      rutaLog = r.ruta;
      const muta = ['POST','PATCH','PUT','DELETE'].includes(req.method);
      const b = muta ? await cuerpoJson(req,!!r.cuerpo) : null;
      if (!r.cuerpo && b !== null && (typeof b !== 'object' || Array.isArray(b) || Object.keys(b).length)) {
        validacion([{ campo: 'cuerpo', mensaje: 'La operación no recibe parámetros' }]);
      }
      if (!r.publica) {
        for (const p of await ia.listar()) if (p.apiKeyEnv && config.env[p.apiKeyEnv]) listaClaves.add(config.env[p.apiKeyEnv]);
        // Recorrido iterativo con profundidad máxima: un JSON anidado 100 000 niveles no debe desbordar la pila (500).
        const contieneSecreto = raiz => {
          const pila = [[raiz, 0]];
          while (pila.length) {
            const [dato, profundidad] = pila.pop();
            if (typeof dato === 'string') { if (config.ocultar(dato) !== dato) return true; continue; }
            if (!dato || typeof dato !== 'object') continue;
            if (profundidad >= 64) validacion([{ campo: 'cuerpo', mensaje: 'El cuerpo está demasiado anidado' }]);
            for (const [k, v] of Object.entries(dato)) { if (config.ocultar(k) !== k) return true; pila.push([v, profundidad + 1]); }
          }
          return false;
        };
        if (contieneSecreto(b)) validacion([{ campo: 'cuerpo', mensaje: 'El cuerpo contiene un valor reservado' }]);
      }
      const q = new URLSearchParams(req.url.split('?').slice(1).join('?'));
      const parametrosInvalidos = [...new Set([...Object.keys(r.consulta), ...q.keys()])].filter(campo => {
        if (!Object.hasOwn(r.consulta, campo) || q.getAll(campo).length > 1) return true;
        const { pattern, enum: valores, opcional } = r.consulta[campo];
        const valor = q.get(campo);
        return valor === null ? !opcional : pattern ? !new RegExp(pattern, 'u').test(valor) : !valores.includes(valor);
      });
      if (parametrosInvalidos.length) validacion(parametrosInvalidos.map(campo => ({ campo, mensaje: 'Parámetro de consulta no válido' })));
      const resultado = await r.accion({ ...parametros(r), req,res,b,q });
      if (r.ruta.startsWith('/api/proveedores') && resultado?.apiKeyEnv && config.env[resultado.apiKeyEnv]) listaClaves.add(config.env[resultado.apiKeyEnv]);
      enviar(res,Array.isArray(r.exito) ? b.dryRun ? 200 : 202 : r.exito,resultado,r.mime,config.ocultar);
    } catch (e) {
      if (!res.headersSent) enviar(res,e.status ?? (e.codigo === 'VALIDACION' ? 400 : 500),{
        error: { codigo: e.codigo && (e.status || e.codigo === 'VALIDACION') ? e.codigo : 'ERROR_INTERNO',
          mensaje: e.status || e.codigo === 'VALIDACION' ? e.message : 'Error interno del servidor', detalles: e.detalles ?? [], ...e.extra }
      },undefined,config.ocultar);
    } finally { opciones.log?.(req.method, rutaLog, res.statusCode, config.ahora() - inicio); }
  });
  servidor.configuracion = { host: config.host, puerto: config.puerto };
  servidor.rutas = tabla;
  return servidor;
}
async function iniciar() {
  configuracion(process.env);
  const ruta = process.env.IRIS_CONFIG ?? join(homedir(), '.config/iris2/config.json');
  const real = await realpath(ruta).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
  if (real && (real === raiz || real.startsWith(raiz + sep))) throw new Error('IRIS_CONFIG debe estar fuera del repositorio');
  const config = real ? JSON.parse(await readFile(real,'utf8')) : {};
  const servidor = crearServidor({ config, log: (...campos) => console.info(...campos) });
  const { host, puerto } = servidor.configuracion;
  servidor.on('error', () => { console.error('No se pudo abrir el puerto de IRIS 2'); process.exitCode = 1; });
  servidor.listen(puerto, host, () => console.info(`IRIS 2 Studio escucha en ${host}:${servidor.address().port}`));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  iniciar().catch(() => {
    console.error('No se pudo iniciar IRIS 2. Comprueba IRIS_TOKEN (mínimo 32 caracteres) y la configuración externa.');
    process.exitCode = 1;
  });
}
