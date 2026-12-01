import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { construirArgsAgente } from '../src/agentes.mjs';
import { ejecutar } from '../src/ejecutor.mjs';
import { repoBare } from './ayudantes/repo-bare.mjs';
import { reloj } from './ayudantes/reloj.mjs';
import * as f from './ayudantes/iris.mjs';

const { p,h,entorno,error } = f;
const exp = p+'/exportar/github';
const aprobarPlan = h+'/agente/plan/aprobar';
const n2 = { ...f.entrada,r1:true };
const plan = trabajoId => ({ trabajoId,aprobador:'Luis' });
async function listo(t, opciones = {}, clasificacion = f.entrada, datosHistoria) {
  const x = await entorno(t,opciones);
  await x.preparar({ clasificacion, datosHistoria });
  if (clasificacion === f.n0) await x.doc('nota-n0',f.nota);
  else {
    await x.doc('tarjeta',f.tarjeta(clasificacion.r1 ? 'N2' : 'N1')); await x.aprobar('tarjeta');
    if (clasificacion.r1) { await x.doc('spec-delta',f.delta); await x.aprobar('spec-delta'); }
  }
  return x;
}
async function aprobar(x, agente = 'codex') {
  const r = await x.agente(agente,'plan',false);
  assert.equal(r.status,202);
  assert.equal((await x.esperar(r.data.trabajoId)).estado,'ok');
  return x.ok(aprobarPlan,'POST',plan(r.data.trabajoId));
}
test('T-CA-59 la exportación en seco calcula comandos sin ejecutar ni escribir',async t => {
  const x = await entorno(t,{ ...reloj(),ejecutar:() => assert.fail('Ejecutor invocado') });
  const url = 'https://github.com/o/r.git';
  await x.preparar({ datosProyecto:{ ...f.proyecto,repo:{ url } } });
  const r = await x.ok(exp,'POST',{ dryRun:true });
  const cwd = join(x.env.IRIS_DATA,'repos/leasba');
  const rama = 'iris/export-20261201-100000';
  assert.equal(r.rama,rama);
  assert.deepEqual(r.archivos,['AGENTS.md','CLAUDE.md','iris/LEA-1-arranque.md','iris/LEA-1.md','iris/export.json','trazabilidad/matriz.csv']);
  assert.deepEqual(r.comandos,[
    ['git','clone','--',url,cwd],['git','-C',cwd,'fetch','origin'],
    ['git','-C',cwd,'switch','-C',rama,'origin/main'],
    ['git','-C',cwd,'add','--',...r.archivos],['git','-C',cwd,'commit','-m','LEA-1: exporta documentos IRIS 2'],
    ['git','-C',cwd,'push','-u','origin',rama]
  ]);
  assert.deepEqual(await readdir(x.env.IRIS_DATA),['proyectos']);
});
test('T-CA-60 exporta contra un bare local y comunica falta de repo o fallo de push',async t => {
  const r = reloj();
  const x = await entorno(t,{ ...r,env:{ IRIS_REPO_PERMITIR_LOCAL:'1' } });
  await x.preparar();
  error(await x.req(exp,'POST',{ dryRun:false }),409,'SIN_REPO');
  const { repo,git } = await repoBare(x.base);
  await x.ok(p,'PATCH',{ repo:{ url:repo } });
  const exportado = await x.ok(exp,'POST',{ dryRun:false });
  assert.equal(await git('-C',repo,'rev-parse',exportado.rama),exportado.commit);
  assert.match(await git('-C',repo,'log','-1','--format=%s',exportado.rama),/^LEA-1: exporta documentos IRIS 2$/u);
  assert.match(await git('-C',repo,'show',exportado.rama+':iris/LEA-1.md'),/^# Documento IRIS 2/u);
  await git('-C',repo,'config','receive.denyNonFastForwards','true');
  const segundo = await x.ok(exp,'POST',{ dryRun:false });
  assert.notEqual(segundo.rama,exportado.rama);
  await writeFile(join(repo,'hooks/pre-receive'),'#!/bin/sh\necho fallo controlado >&2\nexit 1\n',{ mode:0o755 });
  r.avanzar(1000);
  const e = error(await x.req(exp,'POST',{ dryRun:false }),502,'GIT_ERROR');
  assert.equal(e.detalles[0].paso,'push');
  assert.match(e.detalles[0].stderr,/fallo controlado/u);
  const nuevo = join(x.base,'otro.git');
  await git('init','--bare','--initial-branch=main',nuevo);
  await git('-C',join(x.base,'origen'),'push',nuevo,'main');
  await x.ok(p,'PATCH',{ repo:{ url:nuevo } });
  assert.equal((await x.ok(exp,'POST',{ dryRun:true })).comandos[0][3],nuevo);
  const cambiado = await x.ok(exp,'POST',{ dryRun:false });
  assert.equal(await git('-C',nuevo,'rev-parse',cambiado.rama),cambiado.commit);
  assert.equal((await readdir(join(x.env.IRIS_DATA,'repos-archivados/leasba'))).length,1);
});
test('T-CA-61 valida las URL y quita las claves del entorno de procesos',async t => {
  const llamadas = [];
  const x = await entorno(t,{ env:{ TEST_KEY:'clave-ficticia-de-git' },ejecutar:(cmd,args,opts) => {
    llamadas.push({ args,env:opts.env,timeout:opts.timeoutMs });
    return { codigoSalida:0,stdout:'a'.repeat(40) };
  } });
  for (const url of ['-ufoo','--upload-pack=x','https://evil.com/x']) {
    error(await x.req('/proyectos','POST',{ ...f.proyecto,repo:{ url } }),400,'VALIDACION');
  }
  assert.equal(llamadas.length,0);
  await x.preparar({ datosProyecto:{ ...f.proyecto,repo:{ url:'https://github.com/o/r' } } });
  await x.simulado({ apiKeyEnv:'TEST_KEY' });
  assert.equal((await x.req(exp,'POST',{ dryRun:false })).status,502);
  assert.ok(llamadas.length >= 3);
  assert.ok(llamadas.every(l => l.timeout === 120000 && !Object.hasOwn(l.env,'IRIS_TOKEN') && !Object.hasOwn(l.env,'TEST_KEY')));
});
test('T-CA-62 devuelve los argumentos exactos de los dos modos y agentes',async t => {
  const x = await listo(t);
  await aprobar(x);
  for (const modo of ['plan','implementar']) {
    const claude = await x.agente('claude',modo); const codex = await x.agente('codex',modo);
    assert.equal(claude.status,200); assert.equal(codex.status,200);
    const { prompt,cwd } = claude.data;
    assert.equal(prompt,codex.data.prompt);
    assert.deepEqual(claude.data.args,['-p','--permission-mode',modo==='plan'?'plan':'acceptEdits','--output-format','json','--',prompt]);
    assert.deepEqual(codex.data.args,['exec','--sandbox',modo==='plan'?'read-only':'workspace-write','--cd',cwd,'--skip-git-repo-check','--json','--',prompt]);
    assert.equal(claude.data.comando,x.env.IRIS_CLAUDE_CMD); assert.equal(codex.data.comando,x.env.IRIS_CODEX_CMD);
  }
});
test('T-CA-63 informa lo que falta para cada nivel y modo',async t => {
  const x = await entorno(t);
  await x.preparar({ clasificacion:null });
  for (const [clasificacion,modo,faltan] of [
    [null,'plan',['clasificacion']],[f.spike,'plan',['clasificacion']],[f.n0,'implementar',['nota-n0']],
    [f.entrada,'plan',['tarjeta']],[n2,'plan',['tarjeta','spec-delta']],[n2,'implementar',['tarjeta','spec-delta','planAprobado']]
  ]) {
    if (clasificacion) await x.ok(h+'/clasificacion','PUT',clasificacion);
    assert.deepEqual(error(await x.agente('codex',modo),409,'PUERTA_CERRADA').faltan,faltan);
  }
  await x.doc('instrucciones','sin invariantes',p);
  assert.equal(error(await x.agente(),409,'PUERTA_CERRADA').faltan[0],'instrucciones');
});
test('T-CA-64 lanza ambos falsos, serializa los trabajos y termina por timeout',async t => {
  const x = await entorno(t,{ env:{ IRIS_DORMIR_FALSO:'500', IRIS_REPO_PERMITIR_LOCAL:'1' } });
  const { repo } = await repoBare(x.base);
  await x.preparar({ clasificacion:f.n0,datosProyecto:{ ...f.proyecto,repo:{ url:repo } } });
  await x.doc('nota-n0',f.nota);
  const a = await x.agente('claude','implementar',false);
  assert.equal(a.status,202);
  error(await x.agente('codex','implementar',false),409,'TRABAJO_EN_CURSO');
  error(await x.req(exp,'POST',{ dryRun:false }),409,'TRABAJO_EN_CURSO');
  const t1 = await x.esperar(a.data.trabajoId);
  assert.equal(t1.estado,'ok'); assert.equal(JSON.parse(t1.salida).agente,'claude');
  const b = await x.agente('codex','implementar',false);
  assert.equal(b.status,202);
  const t2 = await x.esperar(b.data.trabajoId);
  assert.equal(t2.estado,'ok'); assert.equal(JSON.parse(t2.salida).agente,'codex');
  const lento = await listo(t,{ env:{ IRIS_DORMIR_FALSO:'3000',IRIS_AGENTE_TIMEOUT_MS:'300' } },f.n0);
  const c = await lento.agente('codex','implementar',false);
  assert.equal(c.status,202);
  assert.equal((await lento.esperar(c.data.trabajoId)).estado,'timeout');
});
test('T-CA-65 aprueba solo un plan exitoso de la misma historia',async t => {
  let fallar = true;
  const x = await listo(t,{ ejecutar:(cmd,args,opts) => fallar && cmd.endsWith('codex-falso.mjs') ?
    Promise.resolve({ codigoSalida:1,salida:'fallo' }) : ejecutar(cmd,args,opts) });
  const intentar = async () => {
    const r = await x.agente('codex','plan',false);
    assert.equal(r.status,202);
    return x.esperar(r.data.trabajoId);
  };
  let trabajo = await intentar();
  error(await x.req(aprobarPlan,'POST',plan(trabajo.id)),409,'PUERTA_CERRADA');
  fallar = false;
  trabajo = await intentar();
  const b = await x.ok(aprobarPlan,'POST',plan(trabajo.id));
  assert.deepEqual(b.versiones,{ tarjeta:1,'spec-delta':null });
  assert.equal(b.aprobador,'Luis');
  await x.ok(p+'/historias','POST',f.historia,201);
  error(await x.req(aprobarPlan.replace('LEA-1','LEA-2'),'POST',plan(trabajo.id)),409,'PUERTA_CERRADA');
  const r = await x.agente('codex','implementar',false);
  const impl = await x.esperar(r.data.trabajoId);
  error(await x.req(aprobarPlan,'POST',plan(impl.id)),409,'PUERTA_CERRADA');
});
test('T-CA-76 escribe los dos archivos de instrucciones con los mismos bytes',async t => {
  const x = await entorno(t,{ env:{ IRIS_REPO_PERMITIR_LOCAL:'1' } });
  const { repo,git } = await repoBare(x.base);
  await x.preparar({ clasificacion:f.n0,datosProyecto:{ ...f.proyecto,repo:{ url:repo } } });
  await x.doc('instrucciones',f.instrucciones,p);
  await x.doc('nota-n0',f.nota);
  const { rama } = await x.ok(exp,'POST',{ dryRun:false });
  const esperado = Buffer.from(f.instrucciones+'\n');
  for (const archivo of ['CLAUDE.md','AGENTS.md']) {
    const oid = await git('-C',repo,'rev-parse',rama+':'+archivo);
    const local = Buffer.from((await git('-C',repo,'cat-file','blob',oid))+'\n');
    assert.ok(local.equals(esperado));
  }
  const r = await x.agente('codex','implementar',false);
  const trabajo = await x.esperar(r.data.trabajoId);
  for (const archivo of ['CLAUDE.md','AGENTS.md']) assert.ok((await readFile(join(trabajo.cwd,archivo))).equals(esperado));
});
test('T-CA-77 comparte el prompt entre consulta, agentes y exportación y cierra N0 plan',async t => {
  const x = await listo(t);
  await aprobar(x);
  for (const modo of ['plan','implementar']) {
    const { prompt } = await x.ok(h+'/arranque?modo='+modo);
    assert.equal((await x.agente('claude',modo)).data.prompt,prompt);
    assert.equal((await x.agente('codex',modo)).data.prompt,prompt);
    assert.match(prompt,/iris\/LEA-1\.md/u);
    assert.match(prompt,modo==='plan'?/trabaja en modo plan/u:/escribe primero un test por criterio/u);
  }
  const { prompt } = await x.ok(h+'/arranque?modo=plan');
  const trabajo = await x.agente('claude','plan',false);
  const t1 = await x.esperar(trabajo.data.trabajoId);
  assert.equal(await readFile(join(t1.cwd,'iris/LEA-1-arranque.md'),'utf8'),prompt);
  await x.ok(h+'/clasificacion','PUT',f.n0);
  error(await x.req(h+'/arranque?modo=plan'),409,'PUERTA_CERRADA');
});
test('T-CA-78 valida el agente y comparte las puertas entre ambos',async t => {
  const x = await entorno(t);
  await x.preparar();
  error(await x.agente('gpt'),400,'VALIDACION');
  for (const dryRun of [true,false]) {
    const a = error(await x.agente('claude','plan',dryRun),409,'PUERTA_CERRADA');
    const b = error(await x.agente('codex','plan',dryRun),409,'PUERTA_CERRADA');
    assert.deepEqual(a.faltan,b.faltan);
  }
});
test('T-CA-79 pasa el texto en un argumento final y excluye claves en ambos procesos',async t => {
  const intencion = '--dangerously-skip-permissions ; echo texto | cat';
  const x = await listo(t,{ env:{ TEST_KEY:'clave-del-agente-ficticia' } },f.n0,{ ...f.historia,intencion });
  await x.simulado({ apiKeyEnv:'TEST_KEY' });
  for (const agente of ['claude','codex']) {
    const seco = (await x.agente(agente,'implementar')).data;
    assert.deepEqual(construirArgsAgente(agente,'implementar',seco.cwd,seco.prompt),seco.args);
    assert.equal(seco.args.at(-2),'--');
    assert.ok(seco.args.at(-1).includes(intencion));
    assert.ok(seco.args.slice(0,-1).every(a => !a.includes(intencion)));
    const real = await x.agente(agente,'implementar',false);
    const salida = JSON.parse((await x.esperar(real.data.trabajoId)).salida);
    assert.deepEqual(salida.args,seco.args);
    assert.equal(salida.token,null); assert.equal(salida.clave,null);
  }
});
test('L-11 conserva metacaracteres literales sin crear archivos',async t => {
  const intencion = '; touch pwned; $(touch pwned2) `id` && echo x | cat';
  const x = await listo(t,{},f.n0,{ ...f.historia,intencion });
  for (const agente of ['claude','codex']) {
    const r = await x.agente(agente,'implementar',false);
    const trabajo = await x.esperar(r.data.trabajoId);
    assert.ok(JSON.parse(trabajo.salida).args.at(-1).includes(intencion));
    const archivos = await readdir(trabajo.cwd);
    assert.ok(!archivos.includes('pwned') && !archivos.includes('pwned2'));
  }
});
test('L-25 informa las historias que no existen al exportar',async t => {
  const x = await entorno(t);
  await x.preparar({ datosProyecto:{ ...f.proyecto,repo:{ url:'https://github.com/o/r' } } });
  const e = error(await x.req(exp,'POST',{ dryRun:true,historias:['LEA-9','LEA-10'] }),400,'VALIDACION');
  assert.deepEqual(e.detalles.map(l => l.mensaje),['No existe LEA-9','No existe LEA-10']);
});
