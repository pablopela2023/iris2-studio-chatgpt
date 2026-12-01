import test from 'node:test';
import assert from 'node:assert/strict';
import { clasificar } from '../src/core/clasificador.mjs';

const base = {
  r1: false, r2: false, r3: false, r4: false, r5: false, r6: 'no',
  motivoN0: null, testExistente: '', tocaRutaProtegida: false,
  queClaro: true, comoClaro: true
};

test('T-CA-12 cada disparador prevalece sobre N0 y se ordena', () => {
  for (const [campo, valor] of Object.entries({ r1: true, r2: true, r3: true, r4: true, r5: true, r6: 'C' })) {
    const salida = clasificar({ ...base, [campo]: valor, motivoN0: 'docs', testExistente: 'vigente' });
    assert.equal(salida.nivel, 'N2');
    assert.equal(salida.regla, 'REGLA-1');
    assert.deepEqual(salida.disparadores, [campo.toUpperCase()]);
    assert.deepEqual(salida.documentosRequeridos, ['tarjeta', 'spec-delta', 'tests-aceptacion', 'evidencia']);
    assert.equal(salida.planMode, true);
    assert.equal(salida.segundoRevisor, true);
  }
  assert.deepEqual(clasificar({ ...base, r4: true, r1: true, r6: 'B' }).disparadores, ['R1', 'R4', 'R6']);
});
