// Pruebas de refuerzo de la revisión Gemini (no renumeran la spec).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validarSpecDelta } from '../src/core/validadores.mjs';
import { construirDocumentoIris } from '../src/core/documento-iris.mjs';
import * as f from './ayudantes/iris.mjs';
import { clasificar } from '../src/core/clasificador.mjs';

const doc = contenido => ({ estado:'borrador',aprobacion:null,versiones:[{ n:1,contenido,sha256:'a'.repeat(64) }] });
const proyecto = { ...f.proyecto,creadoEn:'2026-12-01T00:00:00Z',perfilNormativo:[],rutasProtegidas:[],repo:null };
const entrada = { ...f.entrada,r1:true };
const notasDe = instrucciones => construirDocumentoIris({ ...proyecto,documentos:{ instrucciones:doc(instrucciones) } },
  { ...f.historia,id:'LEA-1',clasificacion:{ ...clasificar(entrada),entrada },documentos:{ tarjeta:doc(f.tarjeta('N2')),catalogo:doc(f.catalogo()),'spec-delta':doc(f.delta) },evidencias:[] })
  .split('\n## Notas\n\n')[1].split('\n\n').slice(1).join('\n\n');

test('R-G1a código en línea con backticks al inicio de línea no abre valla', () => {
  const t = notasDe('# P\n```comando``` y más\n## Invariantes\n- INV-1 x');
  assert.ok(t.includes('\n### Invariantes\n'));
  assert.doesNotMatch(t,/^## /mu);
});
test('R-G1b una línea ```js dentro de un bloque no lo cierra', () => {
  const t = notasDe('# P\n```\n```js\n## Dentro\n```\n## Fuera\n- INV-1 x');
  assert.ok(t.includes('```js\n## Dentro\n```'));
  assert.ok(t.includes('\n### Fuera\n'));
});
test('R-G1c cierres con espacios o \\r finales siguen cerrando; tildes y longitudes', () => {
  assert.ok(notasDe('# P\n```  \n## A\n```\t\n## B').includes('\n### B'));
  assert.ok(notasDe('# P\r\n```\r\n## A\r\n```\r\n## B').includes('\n### B'));
  assert.ok(notasDe('# P\n````\n## A\n```\n## A2\n````\n## B').includes('## A2\n````\n### B'));
  assert.ok(notasDe('# P\n~~~ info con `tick`\n## A\n~~~\n## B').includes('## A\n~~~\n### B'));
});
test('R-G2 la cabecera de la Spec Delta exige un sufijo numérico exacto', () => {
  const ctx = { nivel:'N2',historiaId:'LEA-1',disparadores:[],autor:'Luis' };
  const con = cabecera => f.delta.replace(/^# Spec Delta.*$/mu,cabecera);
  assert.equal(validarSpecDelta(f.delta,ctx).valido,true);
  for (const mala of ['# Spec Delta LEA-1 v1 texto v2','# Spec Delta LEA-1 v0','# Spec Delta LEA-1 v01','# Spec Delta LEA-1 v','# Spec Delta LEA-1 v1x']) {
    assert.equal(validarSpecDelta(con(mala),ctx).valido,false,mala);
  }
  assert.equal(validarSpecDelta(con('# Spec Delta LEA-1 v12'),ctx).valido,true);
});
test('R-G3 api() tolera respuestas sin Content-Type, HTML o JSON sin detalles',async () => {
  const js = (await readFile(new URL('../public/app.js',import.meta.url),'utf8')).replaceAll("'/core/","'" + new URL('../src/core/',import.meta.url).href);
  const { api } = await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
  const real = globalThis.fetch;
  const responder = (status,cuerpo,tipo) => { globalThis.fetch = async () => new Response(cuerpo,{ status,headers:tipo ? { 'Content-Type':tipo } : {} }); };
  try {
    responder(502,'<html>Bad Gateway</html>','text/html');
    await assert.rejects(api('/x'),e => e.message === 'Error HTTP 502' && e.status === 502);
    responder(500,'sin tipo');
    await assert.rejects(api('/x'),e => e.message === 'Error HTTP 500');
    responder(400,'{"error":{"mensaje":"mal"}}','application/json');
    await assert.rejects(api('/x'),e => e.message === 'mal' && e.status === 400);
    responder(400,'{no json','application/json');
    await assert.rejects(api('/x'),e => e.message === 'Error HTTP 400');
    responder(400,'{"error":{"mensaje":"m","detalles":[{"campo":"c"}]}}','application/json');
    await assert.rejects(api('/x'),e => e.message === 'm · c');
    responder(200,'texto');
    assert.equal(await api('/x'),'texto');
    responder(200,'{"a":1}','application/json');
    assert.deepEqual(await api('/x'),{ a:1 });
  } finally { globalThis.fetch = real; }
});
