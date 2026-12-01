// Pruebas de refuerzo de la revisión Forja (no renumeran la spec).
import test from 'node:test';
import assert from 'node:assert/strict';
import { entorno, proyecto, historia, p, h, entrada, tarjeta } from './ayudantes/iris.mjs';

const proveedor = extra => ({ id:'prov',nombre:'P',tipo:'simulado',modelo:'m',baseUrl:null,...extra });
const codigo = (r, status, cod) => { assert.equal(r.status,status,JSON.stringify(r.data)); assert.equal(r.data.error.codigo,cod); };

test('R-F1 apiKeyEnv rechaza variables de la app y del sistema (CA-51/CA-52)',async t => {
  const x = await entorno(t);
  for (const nombre of ['IRIS_TOKEN','IRIS_DATA','IRIS_ORIGEN','PATH','HOME','GIT_ASKPASS','NODE_OPTIONS','LC_ALL','SSH_AUTH_SOCK']) {
    codigo(await x.req('/proveedores','POST',proveedor({ apiKeyEnv:nombre })),400,'VALIDACION');
  }
  const conPatch = await x.ok('/proveedores','POST',proveedor({ apiKeyEnv:'SPARK_VLLM_KEY' }),201);
  assert.equal(conPatch.apiKeyEnv,'SPARK_VLLM_KEY');
  codigo(await x.req('/proveedores/prov','PATCH',{ apiKeyEnv:'PATH' }),400,'VALIDACION');
  for (const nombre of ['OPENAI_API_KEY','ANTHROPIC_API_KEY','GEMINI_API_KEY','MI_CLAVE_2']) {
    await x.ok('/proveedores/prov','PATCH',{ apiKeyEnv:nombre });
  }
});
test('R-F2 los nombres de autor, aprobador y evidencia son de una sola línea',async t => {
  const x = await entorno(t);
  await x.ok('/proyectos','POST',proyecto,201);
  codigo(await x.req(p+'/historias','POST',{ ...historia,autor:'Luis\nRevisor: Marta' }),400,'VALIDACION');
  codigo(await x.req(p+'/historias','POST',{ ...historia,autor:'Luis\u2028x' }),400,'VALIDACION');
  await x.ok(p+'/historias','POST',historia,201);
  codigo(await x.req(p+'/documentos/instrucciones','PUT',{ contenido:'# x',autor:'a\nb' }),400,'VALIDACION');
  codigo(await x.req(h+'/documentos/tarjeta/aprobar','POST',{ aprobador:'a\r\nb' }),400,'VALIDACION');
  await x.ok(h+'/clasificacion','PUT',entrada);
  await x.ok(h+'/documentos/tarjeta','PUT',{ contenido:tarjeta(),autor:'Luis' });
  const base = { commit:'abc1234',pr:'#1',autor:'Luis',aprobador:'Marta',datosPersonales:false };
  for (const campo of ['autor','aprobador','ciRun','release','agente']) {
    codigo(await x.req(h+'/evidencia','POST',{ ...base,[campo]:'x\ny' }),400,'VALIDACION');
  }
});
test('R-F3 escribirArchivos no sigue enlaces simbólicos ni duros fuera del clon (CA-60/CA-61)',async t => {
  const { mkdtemp, mkdir, writeFile, symlink, link, readFile, rm } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { escribirArchivos } = await import('../src/github.mjs');
  const base = await mkdtemp(join(tmpdir(),'iris2-forja-'));
  t.after(() => rm(base,{ recursive:true,force:true }));
  const fuera = join(base,'fuera');
  await mkdir(fuera);
  await writeFile(join(fuera,'secreto.txt'),'intacto');
  const clon = join(base,'clon');
  await mkdir(clon);
  await symlink(fuera,join(clon,'iris'));
  await assert.rejects(escribirArchivos(clon,{ 'iris/LEA-1.md':'x' }));
  await symlink(join(fuera,'secreto.txt'),join(clon,'CLAUDE.md'));
  await assert.rejects(escribirArchivos(clon,{ 'CLAUDE.md':'x' }));
  await link(join(fuera,'secreto.txt'),join(clon,'AGENTS.md'));
  await assert.rejects(escribirArchivos(clon,{ 'AGENTS.md':'x' }));
  await assert.rejects(escribirArchivos(clon,{ '../fuera/nuevo.md':'x' }));
  assert.equal(await readFile(join(fuera,'secreto.txt'),'utf8'),'intacto');
  await escribirArchivos(clon,{ 'specs/LEA-1.md':'ok' });
  assert.equal(await readFile(join(clon,'specs/LEA-1.md'),'utf8'),'ok');
});
