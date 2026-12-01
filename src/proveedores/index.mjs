import { openai } from './openai.mjs';
import { anthropic } from './anthropic.mjs';
import { gemini } from './gemini.mjs';
import { ollama } from './ollama.mjs';
import { simulado } from './simulado.mjs';

const adaptadores = { 'openai-compatible': openai, anthropic, gemini, ollama };
const error = (codigo, mensaje) => Object.assign(new Error(mensaje), { codigo });
export function limpiarRespuesta(texto) {
  const apertura = texto.match(/^\s*```[^\r\n`]*\r?\n/u);
  if (!apertura) return texto;
  const interior = texto.slice(apertura[0].length);
  const cierre = /^```[ \t]*(?:\r?$)/mu.exec(interior);
  if (!cierre || interior.slice(cierre.index + cierre[0].length).trim()) return texto;
  return interior.slice(0, cierre.index).replace(/\r?\n$/u, '');
}
export async function consultarProveedor(proveedor, peticion, { env, timeout, fetcher = fetch }) {
  const clave = proveedor.apiKeyEnv ? env[proveedor.apiKeyEnv] : undefined;
  if (proveedor.apiKeyEnv && !clave) throw error('CLAVE_AUSENTE', 'La variable de clave está vacía o ausente');
  if (proveedor.tipo === 'simulado') return simulado(proveedor, peticion);
  const convertir = adaptadores[proveedor.tipo]({
    ...peticion, modelo: proveedor.modelo, clave, maxTokens: peticion.maxTokens ?? 8192
  });
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), proveedor.timeoutMs ?? timeout);
  try {
    let respuesta;
    try {
      respuesta = await fetcher(proveedor.baseUrl.replace(/\/+$/u, '') + convertir.ruta, {
        method: 'POST', headers: { 'Content-Type': 'application/json', ...convertir.cabeceras },
        body: JSON.stringify(convertir.cuerpo), signal: control.signal, redirect: 'error'
      });
    } catch (causa) {
      if (control.signal.aborted) throw causa;
      throw error('SIN_CONEXION', 'No se pudo conectar con el proveedor');
    }
    if (!respuesta.ok) {
      await respuesta.body?.cancel();
      const codigo = [401, 403].includes(respuesta.status) ? 'NO_AUTORIZADO' : 'RESPUESTA_INVALIDA';
      throw error(codigo, 'El proveedor respondió HTTP ' + respuesta.status);
    }
    try {
      const texto = convertir.leer(JSON.parse(await leerRespuesta(respuesta)));
      if (typeof texto !== 'string') throw new TypeError();
      return clave ? texto.replaceAll(clave, '***') : texto;
    } catch (causa) {
      if (control.signal.aborted) throw causa;
      throw error('RESPUESTA_INVALIDA', 'La respuesta del proveedor no tiene el formato esperado');
    }
  } catch (causa) {
    if (control.signal.aborted) throw error('TIMEOUT', 'El proveedor superó el tiempo máximo');
    throw causa;
  } finally { clearTimeout(temporizador); }
}
async function leerRespuesta(respuesta) {
  const lector = respuesta.body.getReader();
  const decodificar = new TextDecoder();
  let resultado = '';
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await lector.read();
      if (done) return resultado + decodificar.decode();
      bytes += value.byteLength;
      if (bytes > 2 * 1024 * 1024) throw new RangeError();
      resultado += decodificar.decode(value, { stream: true });
    }
  } finally { await lector.cancel().catch(() => {}); }
}
