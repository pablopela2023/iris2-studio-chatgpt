export function fallo(status, codigo, mensaje, detalles = [], extra = {}) {
  throw Object.assign(new Error(mensaje), { status, codigo, detalles, extra });
}
export const noEncontrado = () => fallo(404, 'NO_ENCONTRADO', 'Recurso no encontrado');
export const validacion = detalles => fallo(400, 'VALIDACION', 'Revisa los campos indicados', detalles);
export const puerta = faltan => fallo(409, 'PUERTA_CERRADA', 'Faltan requisitos para continuar', [], { faltan });
export const texto = (max, min = 1) => dato => typeof dato === 'string' && dato.length <= max && dato.trim().length >= min;
export const patron = regex => dato => typeof dato === 'string' && regex.test(dato);
export const textoLinea = (max, min = 1) => dato => texto(max, min)(dato) && !/[\r\n\u2028\u2029\0]/u.test(dato);
export const lista = (max, regla) => dato => Array.isArray(dato) && dato.length <= max && dato.every(regla);
export const slugId = patron(/^[a-z0-9][a-z0-9-]{1,39}$/u);
export const historiaId = patron(/^[A-Z]{2,6}-\d{1,6}$/u);
export const uuid = patron(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu);
export const opcional = regla => dato => dato === undefined || regla(dato);
export const booleano = dato => typeof dato === 'boolean';
export function esquema(cuerpo, reglas) {
  if (!cuerpo || typeof cuerpo !== 'object' || Array.isArray(cuerpo)) validacion([{ campo: 'cuerpo', mensaje: 'Se espera un objeto JSON' }]);
  const campos = new Set([...Object.keys(reglas), ...Object.keys(cuerpo)]);
  const detalles = [...campos].filter(campo => !Object.hasOwn(reglas, campo) || !reglas[campo](cuerpo[campo]))
    .map(campo => ({ campo, mensaje: 'Campo desconocido, obligatorio o con valor no válido' }));
  if (detalles.length) validacion(detalles);
  return cuerpo;
}
export function identificador(campo, valor, regla) {
  if (!regla(valor)) validacion([{ campo, mensaje: 'Identificador no válido' }]);
}
