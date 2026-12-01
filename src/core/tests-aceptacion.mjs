import { criteriosHistoria } from './criterios.mjs';
export function derivarTests(historia) {
  const pruebas = criteriosHistoria(historia).map(({ texto, test, id }) =>
    `// ${texto.replace(/[\r\u2028\u2029]/gu, "\n// ")}\ntest('${test}', () => { assert.fail('PENDIENTE ${id}'); });`);
  return ["import test from 'node:test';", "import assert from 'node:assert/strict';", '', pruebas.join('\n\n'), ''].join('\n');
}
