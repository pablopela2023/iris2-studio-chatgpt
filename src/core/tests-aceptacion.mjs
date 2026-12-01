import { criteriosHistoria } from './criterios.mjs';
export function derivarTests(historia) {
  const pruebas = criteriosHistoria(historia).map(({ texto, test, id }) =>
    `// ${texto}\ntest('${test}', () => { assert.fail('PENDIENTE ${id}'); });`);
  return ["import test from 'node:test';", "import assert from 'node:assert/strict';", '', pruebas.join('\n\n'), ''].join('\n');
}
