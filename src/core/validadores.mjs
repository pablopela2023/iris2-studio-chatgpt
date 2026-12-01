import { bytes, lineas, normalizarNombre } from './normalizar.mjs';
import { catalogo, criteriosHistoria, delta, extraerLineas, tarjeta } from './criterios.mjs';
import { validarEars } from './ears.mjs';
import { motivosN0 } from './clasificador.mjs';

export const resultado = (errores = [], avisos = []) => ({ valido: errores.length === 0, errores, avisos });
const error = (codigo, mensaje, detalles = {}) => ({ codigo, mensaje, ...detalles });
function campos(lineasTexto, etiquetas, errores) {
  return etiquetas.map(([campo, requiereTexto]) => {
    const indice = lineasTexto.findIndex(linea => linea.startsWith(campo));
    const valor = lineasTexto[indice]?.slice(campo.length).trim() ?? '';
    if (indice < 0 || (requiereTexto && !valor)) errores.push(error('CAMPO_FALTA', `Falta ${campo}`, { campo, ...(indice >= 0 && { linea: indice + 1 }) }));
    return valor;
  });
}
function numeracion(criterios, formato, errores, codigo) {
  const vistos = new Set();
  for (const [indice, { local, linea }] of criterios.entries()) {
    if (vistos.has(local)) errores.push(error(codigo ?? 'CRITERIO_DUPLICADO', `${local} está repetido`, { linea }));
    if (local !== formato(indice + 1)) errores.push(error(codigo ?? 'CRITERIOS_NO_CONSECUTIVOS', `Se esperaba ${formato(indice + 1)}`, { linea }));
    vistos.add(local);
  }
}
function comprobarEars(criterios, errores) {
  for (const { local, texto, linea } of criterios) {
    const { valido, patron } = validarEars(texto);
    if (!valido) errores.push(error('EARS_INVALIDO', `${local} no cumple el patrón ${patron}`, { id: local, linea, patron }));
  }
}
export function validarTarjeta(texto, contexto = {}) {
  const ls = lineas(texto);
  const errores = [];
  if (ls.length > 15) errores.push(error('TARJETA_LARGA', `${ls.length}/15 líneas`, { lineas: ls.length, maximo: 15 }));
  const [id] = campos(ls, ['ID:', 'Para quién y por qué:', 'Resultado esperado:', 'Debe seguir igual:', 'Fuera de alcance:', 'Criterios:', 'Dudas abiertas:', 'Aprobado por:']
    .map((campo, i) => [campo, i < 5]), errores);
  if (id) {
    const [historia, nivel, disparadores] = id.split(/\s*·\s*/u);
    if (!ls[0].startsWith('ID:') || historia !== contexto.historiaId) errores.push(error('ID_NO_COINCIDE', 'El ID debe coincidir y aparecer en la primera línea', { linea: 1 }));
    if (nivel !== 'Nivel: ' + contexto.nivel) errores.push(error('NIVEL_NO_COINCIDE', 'El nivel no coincide', { linea: 1 }));
    const esperados = contexto.disparadores?.join(',') || 'ninguno';
    if (disparadores?.replace(/\s/g, '') !== 'Disparadores:' + esperados) errores.push(error('DISPARADORES_NO_COINCIDEN', 'Los disparadores no coinciden', { linea: 1 }));
  }
  const criterios = extraerLineas(texto, tarjeta);
  if (criterios.length < 2 || criterios.length > 5) errores.push(error('CRITERIOS_NUMERO', 'Se necesitan entre 2 y 5 criterios'));
  numeracion(criterios, n => 'CA' + n, errores);
  let ejemplos = 0;
  for (const { local, texto: criterio, linea } of criterios) {
    if (/^dado\b.*\bcuando\b.*\bentonces\b/iu.test(criterio)) ejemplos++;
    if (!(/\bcuando\b/iu.test(criterio) && /\bentonces\b/iu.test(criterio)) && !/\bEL SISTEMA (?:NO )?DEBE\b/u.test(criterio)) {
      errores.push(error('CRITERIO_NO_VERIFICABLE', `${local} necesita condiciones verificables`, { id: local, linea }));
    }
  }
  if (contexto.ejemplos && ejemplos < 2) errores.push(error('FALTAN_EJEMPLOS', 'Se necesitan dos ejemplos Dado/Cuando/Entonces'));
  return resultado(errores);
}
export function validarNotaN0(texto, contexto = {}) {
  const ls = lineas(texto);
  const errores = [];
  const avisos = [];
  const motivo = ls[1]?.match(/^Motivo N0: (.+)$/u)?.[1];
  const test = ls[3]?.match(/^Test que ya lo cubre: (\S.*)$/u)?.[1].trim();
  const validas = [ls[0] === 'N0 · ' + contexto.historiaId, motivosN0.includes(motivo) || motivo === 'parche de dependencia',
    /^Por qué no cambia el comportamiento: \S/u.test(ls[2] ?? ''), !!test, ls.length === 4];
  validas.forEach((valida, i) => { if (!valida) errores.push(error('NOTA_N0_FORMATO', 'La Nota N0 debe seguir la plantilla de cuatro líneas', { linea: i + 1 })); });
  if (test && contexto.testExistente !== undefined && test !== contexto.testExistente.trim()) avisos.push(error('TEST_DISTINTO_CLASIFICACION', 'El test difiere de la clasificación', { linea: 4 }));
  return resultado(errores, avisos);
}
export function validarSpecDelta(texto, contexto = {}) {
  const ls = lineas(texto);
  const errores = [];
  const palabras = texto.trim() ? texto.trim().split(/\s+/u).length : 0;
  if (ls.length > 60 || palabras > 600) errores.push(error('SPEC_LARGA', `${ls.length}/60 líneas y ${palabras}/600 palabras`, { lineas: ls.length, palabras }));
  const prefijo = '# Spec Delta ' + contexto.historiaId + ' v';
  if (!ls[0]?.startsWith(prefijo) || !/^[1-9]\d*$/u.test(ls[0].slice(prefijo.length))) {
    errores.push(error('CAMPO_FALTA', 'Falta la cabecera de la Spec Delta', { linea: 1 }));
  }
  const etiquetas = ['Requisito o norma:', 'Riesgo y control:', 'Contratos y datos:', 'Decisión técnica:', 'Requisitos (EARS):', 'Vuelta atrás:', 'Segundo revisor:'];
  const revisor = campos(ls, etiquetas.map((campo, i) => [campo, i !== 4]), errores).at(-1);
  if (revisor && contexto.autor && normalizarNombre(revisor) === normalizarNombre(contexto.autor)) errores.push(error('SEGUNDO_REVISOR_ES_AUTOR', 'El segundo revisor coincide con el autor'));
  const requisitos = extraerLineas(texto, delta);
  if (!requisitos.length) errores.push(error('CAMPO_FALTA', 'Faltan requisitos EARS', { campo: etiquetas[4] }));
  numeracion(requisitos, n => 'E' + n, errores);
  comprobarEars(requisitos, errores);
  return resultado(errores);
}
export function invariantes(texto) {
  const ls = lineas(texto);
  const inicio = ls.findIndex(linea => /^## Invariantes\b/u.test(linea));
  if (inicio < 0) return [];
  const siguiente = ls.findIndex((linea, i) => i > inicio && /^#{1,2}\s/u.test(linea));
  return ls.slice(inicio + 1, siguiente < 0 ? undefined : siguiente)
    .flatMap((linea, i) => {
      const match = linea.match(/^\s*- (INV-\d+)\s+(\S.*)$/u);
      return match ? [{ id: match[1], texto: match[2], linea: inicio + i + 2 }] : [];
    });
}
export function validarInstrucciones(texto) {
  const errores = [];
  const cantidad = lineas(texto).length;
  if (cantidad > 199) errores.push(error('INSTRUCCIONES_LARGAS', `${cantidad}/199 líneas`, { lineas: cantidad, maximo: 199 }));
  const lista = invariantes(texto);
  if (!lista.length) errores.push(error('SIN_INVARIANTES', 'Falta al menos un invariante en su sección'));
  const ids = new Set();
  for (const { id, linea } of lista) {
    if (ids.has(id)) errores.push(error('INVARIANTE_DUPLICADO', `${id} está repetido`, { linea }));
    ids.add(id);
  }
  return resultado(errores);
}
export function validarCatalogo(texto, contexto = {}) {
  const ls = lineas(texto);
  const errores = [];
  const formato = (mensaje, linea) => errores.push(error('CATALOGO_FORMATO', mensaje, { linea }));
  const patron = catalogo(contexto.historiaId);
  const criterios = extraerLineas(texto, patron);
  if (ls[0] !== '# Catálogo de criterios ' + contexto.historiaId) formato('Cabecera del catálogo incorrecta', 1);
  if (ls.length > 400 || bytes(texto) > 65536) formato('El catálogo supera su límite', Math.min(401, ls.length));
  if (criterios.length < 1 || criterios.length > 99) formato('Se necesitan entre 1 y 99 criterios', 1);
  let seccion = 0;
  let continuacion = false;
  for (const [i, linea] of ls.slice(1).entries()) {
    if (!linea.trim()) { continuacion = false; continue; }
    if (/^\s*#/u.test(linea)) {
      const nueva = ['### Ejemplos', '### Orden de implementación'].indexOf(linea) + 1;
      if (nueva <= seccion) formato('Subsección desconocida, repetida o fuera de orden', i + 2);
      else seccion = nueva;
    } else if (seccion === 0) {
      if (patron.test(linea)) continuacion = true;
      else if (/^\*\*\S.*\*\*$/u.test(linea)) continuacion = false;
      else if (!continuacion || !/^\s+[^\s-]/u.test(linea)) formato('Línea de catálogo no válida', i + 2);
    } else if (/^\s*-\s+\S+\.C\d+/u.test(linea)) formato('Criterio después de subsección', i + 2);
  }
  numeracion(criterios, n => 'C' + String(n).padStart(2, '0'), errores, 'CATALOGO_FORMATO');
  comprobarEars(criterios, errores);
  return resultado(errores);
}
export function validarTests(texto, historia) {
  const errores = [];
  const avisos = [];
  const prefijo = historia.id.toLowerCase().replace('-', '');
  // Se consumen primero los comentarios y literales para que sus ejemplos no cuenten.
  const tokens = /\/\/[^\r\n\u2028\u2029]*|\/\*[\s\S]*?(?:\*\/|$)|(?<![\w$.])test\s*\(\s*(['"`])(test_[a-z0-9_]+)\1(?!\s*\+)|(['"`])(?:\\[\s\S]|(?!\3)[^\\])*\3/gu;
  const nombres = [...texto.matchAll(tokens)].flatMap(match => match[2] ? [match[2]] : []);
  const ids = new Set(criteriosHistoria(historia).map(c => c.local));
  for (const id of ids) {
    const cantidad = nombres.filter(nombre => nombre.startsWith(`test_${prefijo}_${id.toLowerCase()}_`)).length;
    if (cantidad !== 1) errores.push(error(`TEST_${cantidad ? 'DUPLICADO' : 'FALTA'}:${id}`, `Se esperaba un test para ${id}`));
  }
  for (const nombre of nombres) {
    const id = nombre.match(/^test_[a-z]+\d+_(ca\d+|e\d+|c\d+)_/u)?.[1]?.toUpperCase();
    if (id && (!nombre.startsWith(`test_${prefijo}_`) || !ids.has(id))) avisos.push(error('TEST_HUERFANO', `${nombre} carece de criterio`));
  }
  return resultado(errores, avisos);
}
export function validar(tipo, texto, historia) {
  const contexto = { ...historia?.clasificacion, historiaId: historia?.id, autor: historia?.autor, testExistente: historia?.clasificacion?.entrada?.testExistente };
  const funcion = { tarjeta: validarTarjeta, 'nota-n0': validarNotaN0, 'spec-delta': validarSpecDelta, catalogo: validarCatalogo, instrucciones: validarInstrucciones }[tipo];
  if (tipo === 'tests-aceptacion' && historia) return validarTests(texto, historia);
  return funcion ? funcion(texto, contexto) : resultado();
}
