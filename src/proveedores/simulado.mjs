import { plantilla } from '../core/plantillas.mjs';
import { derivarTests } from '../core/tests-aceptacion.mjs';
export function simulado(proveedor, { tipo, proyecto, historia, accion, contenido, usuario }) {
  const fallos = { error: 'RESPUESTA_INVALIDA', timeout: 'TIMEOUT' };
  if (Object.hasOwn(fallos, proveedor.simular)) throw Object.assign(new Error('Fallo del proveedor simulado'), { codigo: fallos[proveedor.simular] });
  if (proveedor.simular === 'vacio') return '';
  if (usuario === 'Responde solo: OK') return 'OK';
  if (accion === 'mejorar') {
    if (/^Dudas abiertas:/mu.test(contenido)) return contenido.replace(/^Dudas abiertas:.*$/mu, 'Dudas abiertas: revisar el alcance con el equipo');
    return contenido.replace(/[^\r\n]+(?=[\r\n]*$)/u, linea => linea + ' (revisado)');
  }
  return tipo === 'tests-aceptacion' ? derivarTests(historia) : plantilla(tipo, proyecto, historia);
}
