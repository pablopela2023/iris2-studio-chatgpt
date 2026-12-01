const booleanos = ['r1', 'r2', 'r3', 'r4', 'r5', 'tocaRutaProtegida', 'queClaro', 'comoClaro'];
export const motivosN0 = ['errata', 'docs', 'parche-dependencia', 'refactor'];
const reglas = {
  N2: ['REGLA-1', ['tarjeta', 'spec-delta', 'tests-aceptacion', 'evidencia'], true, true],
  N0: ['REGLA-2', ['nota-n0', 'evidencia'], false, false],
  SPIKE: ['REGLA-3', [], false, false],
  N1: ['REGLA-4', ['tarjeta', 'tests-aceptacion', 'evidencia'], true, false]
};

export function clasificar(entrada) {
  const validadores = {
    ...Object.fromEntries(booleanos.map(campo => [campo, valor => typeof valor === 'boolean'])),
    r6: valor => ['no', 'A', 'B', 'C'].includes(valor),
    motivoN0: valor => valor === null || motivosN0.includes(valor),
    testExistente: valor => typeof valor === 'string' && valor.length <= 200,
    timeboxHoras: valor => Number.isInteger(valor) && valor >= 1 && valor <= 16
  };
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) entrada = {};
  const campos = new Set([...Object.keys(validadores).filter(campo => campo !== 'timeboxHoras'), ...Object.keys(entrada)]);
  const detalles = [...campos].filter(campo => !Object.hasOwn(validadores, campo) || !validadores[campo](entrada[campo]))
    .map(campo => ({ campo, mensaje: 'Campo de clasificación no válido' }));
  if (detalles.length) throw Object.assign(new Error('Entrada de clasificación no válida'), { codigo: 'VALIDACION', detalles });

  const disparadores = booleanos.slice(0, 5).filter(campo => entrada[campo]).map(campo => campo.toUpperCase());
  if (['B', 'C'].includes(entrada.r6)) disparadores.push('R6');
  const admiteN0 = entrada.motivoN0 && entrada.testExistente.trim() && !entrada.tocaRutaProtegida;
  const nivel = disparadores.length ? 'N2' : admiteN0 ? 'N0' : entrada.queClaro ? 'N1' : 'SPIKE';
  const [regla, documentos, planMode, segundoRevisor] = reglas[nivel];
  return {
    nivel, regla, disparadores, documentosRequeridos: [...documentos], planMode,
    ejemplos: planMode && !entrada.comoClaro, segundoRevisor,
    timeboxHoras: nivel === 'SPIKE' ? entrada.timeboxHoras ?? 4 : null,
    explicacion: `${regla} asigna ${nivel} con disparadores ${disparadores.join(', ') || 'ninguno'}.`
  };
}
