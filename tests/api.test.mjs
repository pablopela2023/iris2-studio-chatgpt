import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { diff } from '../src/core/diff.mjs';
import { construirMatriz } from '../src/core/matriz.mjs';
import { construirDocumentoIris } from '../src/core/documento-iris.mjs';
import { reloj } from './ayudantes/reloj.mjs';
import * as f from './ayudantes/iris.mjs';

const { p,h,error,entorno } = f;
const instrucciones = p+'/documentos/instrucciones';
const td = h+'/documentos/tarjeta';
const derivar = h+'/documentos/tests-aceptacion/derivar';
const autor = { autor:'Luis' };
const n2 = { ...f.entrada,r1:true };
const agenteError = (r,codigo = 'PUERTA_CERRADA') => error(r,409,codigo);
const cerrar = r => r.headers.get('set-cookie').split(';')[0];
async function conTarjeta(t, opciones, clasificacion = f.entrada) {
  const x = await entorno(t,opciones);
  await x.preparar({ clasificacion });
  await x.doc('tarjeta',f.tarjeta(clasificacion.r1 ? 'N2' : 'N1'));
  return x;
}
test('T-CA-01 el arranque rechaza tokens ausentes y cortos sin revelarlos', () => {
  for (const token of [undefined,'x'.repeat(31)]) {
    const env = token ? { IRIS_TOKEN:token } : {};
    const r = spawnSync(process.execPath,['src/servidor.mjs'],{ env,encoding:'utf8' });
    assert.equal(r.status,1);
    assert.match(r.stderr,/IRIS_TOKEN/u);
    if (token) assert.ok(!r.stderr.includes(token));
  }
});
test('T-CA-02 exige autenticación salvo en salud y sesión',async t => {
  const x = await entorno(t);
  error(await x.req('/proyectos','GET',undefined,{ auth:false }),401,'NO_AUTENTICADO');
  assert.deepEqual(await x.ok('/proyectos'),[]);
  assert.equal((await x.req('/salud','GET',undefined,{ auth:false })).status,200);
});
test('T-CA-03 crea una cookie segura, rechaza errores y revoca al cerrar',async t => {
  const x = await entorno(t,{ env:{ IRIS_COOKIE_SECURE:'1' } });
  const r = await x.req('/sesion','POST',{ token:f.token },{ auth:false });
  assert.equal(r.status,204);
  assert.match(r.headers.get('set-cookie'),/^iris_sesion=[\w-]{43}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=43200; Secure$/u);
  const mal = await x.req('/sesion','POST',{ token:'incorrecto' },{ auth:false });
  error(mal,401,'NO_AUTENTICADO'); assert.equal(mal.headers.get('set-cookie'),null);
  const cfg = { auth:false,headers:{ Cookie:cerrar(r), Origin:x.origen } };
  assert.equal((await x.req('/proyectos','GET',undefined,cfg)).status,200);
  assert.equal((await x.req('/sesion','DELETE',undefined,cfg)).status,204);
  error(await x.req('/proyectos','GET',undefined,cfg),401,'NO_AUTENTICADO');
});
test('T-CA-04 comprueba Origin solamente con cookie en peticiones mutadoras',async t => {
  const x = await entorno(t);
  const Cookie = cerrar(await x.req('/sesion','POST',{ token:f.token }));
  for (const Origin of [undefined,'http://127.0.0.1:42']) {
    error(await x.req('/proyectos','POST',f.proyecto,{ auth:false,headers:{ Cookie,...(Origin && { Origin }) } }),403,'ORIGEN_NO_PERMITIDO');
  }
  assert.equal((await x.req('/proyectos','POST',f.proyecto,{ headers:{ Cookie } })).status,201);
});
test('T-CA-05 aplica todas las cabeceras a HTML, API y 404',async t => {
  const x = await entorno(t);
  assert.equal(x.servidor.configuracion.host,'127.0.0.1');
  for (const ruta of ['/','/salud','/desconocido']) {
    const { headers } = await x.req(ruta);
    assert.equal(headers.get('content-security-policy'),"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    for (const [k,v] of Object.entries({ 'x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','cross-origin-opener-policy':'same-origin' })) assert.equal(headers.get(k),v);
    assert.equal(headers.get('cache-control'),ruta === '/' ? null : 'no-store');
  }
});
test('T-CA-06 limita el tamaño, el formato y los intentos fallidos',async t => {
  const x = await entorno(t);
  error(await x.req('/sesion','POST',{ token:'x'.repeat(262145) }),413,'DEMASIADO_GRANDE');
  error(await x.req('/sesion','POST',{ token:'x' },{ headers:{ 'Content-Type':'text/plain' } }),415,'TIPO_NO_SOPORTADO');
  error(await x.req('/sesion','POST','{',{ crudo:true }),400,'JSON_INVALIDO');
  for (let i=0;i<10;i++) error(await x.req('/sesion','POST',{ token:'x' }),401,'NO_AUTENTICADO');
  error(await x.req('/sesion','POST',{ token:'x' }),429,'DEMASIADOS_INTENTOS');
});
test('T-CA-07 crea un proyecto con instrucciones válidas como versión 1',async t => {
  const x = await entorno(t);
  await x.ok('/proyectos','POST',f.proyecto,201);
  const doc = await x.ok(instrucciones);
  assert.equal(doc.versionActual.n,1); assert.equal(doc.versionActual.origen,'plantilla');
  assert.equal(doc.validacion.valido,true);
  error(await x.req('/proyectos','POST',f.proyecto),409,'YA_EXISTE');
});
test('T-CA-08 informa todos los campos incorrectos sin persistir',async t => {
  const x = await entorno(t);
  const e = error(await x.req('/proyectos','POST',{ id:'X',nombre:'',prefijo:'bad' }),400,'VALIDACION');
  assert.deepEqual(e.detalles.map(d => d.campo).sort(),['id','nombre','prefijo']);
  assert.deepEqual(await x.ok('/proyectos'),[]);
  assert.deepEqual(await readdir(x.base),[]);
});
test('T-CA-09 asigna el siguiente número y valida el prefijo explícito',async t => {
  const x = await entorno(t);
  await x.ok('/proyectos','POST',f.proyecto,201);
  for (const id of ['LEA-1','LEA-2','LEA-214','LEA-215']) {
    const creada = await x.ok(p+'/historias','POST',{ ...f.historia,...(id==='LEA-214' && { id }) },201);
    assert.equal(creada.id,id);
  }
  error(await x.req(p+'/historias','POST',{ ...f.historia,id:'OT-1' }),400,'VALIDACION');
  error(await x.req(p+'/historias','POST',{ ...f.historia,id:'LEA-1' }),409,'YA_EXISTE');
});
test('T-CA-10 crea una historia vacía y permite editarla',async t => {
  const x = await entorno(t);
  await x.preparar({ clasificacion:null });
  const historia = await x.ok(h);
  for (const key of ['titulo','autor','intencion']) assert.equal(historia[key],f.historia[key]);
  assert.equal(historia.clasificacion,null);
  assert.equal(Object.values(historia.documentos).length,6);
  assert.ok(Object.values(historia.documentos).every(d => d===null));
  assert.equal((await x.ok(h,'PATCH',{ titulo:'Editada' })).titulo,'Editada');
});
test('T-CA-11 conserva el proyecto y la historia al reiniciar',async t => {
  const x = await entorno(t);
  await x.preparar();
  const anterior = [await x.ok(p),await x.ok(h)];
  await x.cerrar();
  const nuevo = await entorno(t,{ base:x.base });
  assert.deepEqual([await nuevo.ok(p),await nuevo.ok(h)],anterior);
});
test('T-CA-14 el spike tiene timebox y cierra las tres puertas',async t => {
  const x = await entorno(t);
  await x.preparar({ clasificacion:f.spike });
  assert.equal((await x.ok(h)).clasificacion.timeboxHoras,4);
  agenteError(await x.req(td+'/aprobar','POST',{ aprobador:'Marta' }));
  agenteError(await x.req(derivar,'POST',autor));
  agenteError(await x.agente());
});
test('T-CA-16 valida entradas y responde determinísticamente sin proveedor',async t => {
  const x = await entorno(t,{ fetcher:() => assert.fail('Llamada al proveedor') });
  const { r3,...sinR3 } = f.entrada;
  for (const b of [sinR3,{ ...f.entrada,extra:1 },{ ...f.entrada,r6:'D' }]) error(await x.req('/clasificar','POST',b),400,'VALIDACION');
  const esperado = await x.ok('/clasificar','POST',f.entrada);
  for (let i=1;i<100;i++) assert.deepEqual(await x.ok('/clasificar','POST',f.entrada),esperado);
});
test('T-CA-17 mueve la clasificación al historial e invalida el plan al cambiar de nivel',async t => {
  const x = await conTarjeta(t);
  await x.aprobar('tarjeta');
  const plan = await x.agente('codex','plan',false);
  assert.equal((await x.esperar(plan.data.trabajoId)).estado,'ok');
  await x.ok(h+'/agente/plan/aprobar','POST',{ trabajoId:plan.data.trabajoId,aprobador:'Luis' });
  assert.ok((await x.ok(h)).planAprobado);
  await x.ok(h+'/clasificacion','PUT',n2);
  const actual = await x.ok(h);
  assert.equal(actual.clasificacion.nivel,'N2');
  assert.deepEqual(actual.historialClasificacion.map(c => c.nivel),['N1']);
  assert.equal(actual.planAprobado,null);
});
test('T-CA-27 valida sin guardar una versión',async t => {
  const x = await conTarjeta(t);
  assert.equal((await x.ok(td+'/validar','POST',{ tipo:'tarjeta',contenido:'' })).valido,false);
  assert.equal((await x.ok(td+'/versiones')).length,1);
  error(await x.req(td+'/validar','POST',{ contenido:'🧪'.repeat(16385) }),413,'DEMASIADO_GRANDE');
});
test('T-CA-28 aprueba únicamente contenido válido y con revisor independiente',async t => {
  const x = await conTarjeta(t);
  await x.doc('tarjeta','inválida');
  error(await x.req(td+'/aprobar','POST',{ aprobador:'Marta' }),422,'DOCUMENTO_INVALIDO');
  await x.doc('tarjeta',f.tarjeta());
  error(await x.req(td+'/aprobar','POST',{ aprobador:'@Lúís' }),422,'APROBADOR_ES_AUTOR');
  const doc = await x.aprobar('tarjeta');
  assert.equal(doc.estado,'aprobado'); assert.equal(doc.aprobacion.version,3);
  error(await x.req(h+'/documentos/evidencia/aprobar','POST',{ aprobador:'Marta' }),400,'VALIDACION');
});
test('T-CA-29 una versión nueva invalida aprobación y plan',async t => {
  const x = await conTarjeta(t);
  await x.aprobar('tarjeta');
  const { data } = await x.agente('codex','plan',false);
  assert.equal((await x.esperar(data.trabajoId)).estado,'ok');
  await x.ok(h+'/agente/plan/aprobar','POST',{ trabajoId:data.trabajoId,aprobador:'Luis' });
  const d = await x.doc('tarjeta',f.tarjeta().replace('ninguna','revisar'));
  assert.equal(d.estado,'borrador'); assert.equal(d.aprobacion,null);
  assert.equal(d.historialAprobaciones[0].version,1); assert.equal((await x.ok(h)).planAprobado,null);
});
test('T-CA-30 guarda borradores con hash y evita versiones idénticas',async t => {
  const x = await conTarjeta(t);
  const contenido = 'inválido 🧪';
  const d = await x.doc('tarjeta',contenido);
  assert.equal(d.versionActual.n,2); assert.equal(d.versionActual.origen,'manual');
  assert.equal(d.versionActual.sha256,createHash('sha256').update(contenido).digest('hex'));
  assert.equal(d.validacion.valido,false);
  assert.equal((await x.doc('tarjeta',contenido)).sinCambios,true);
  error(await x.req(td,'PUT',{ contenido:'x'.repeat(65537),...autor }),413,'DEMASIADO_GRANDE');
});
test('T-CA-31 lista metadatos de versiones y permite recuperar el contenido',async t => {
  const x = await conTarjeta(t);
  await x.doc('tarjeta','v2');
  const lista = await x.ok(td+'/versiones');
  assert.deepEqual(lista.map(v => v.n),[2,1]);
  assert.ok(lista.every(v => !Object.hasOwn(v,'contenido')));
  assert.equal((await x.ok(td+'/versiones/2')).contenido,'v2');
  error(await x.req(td+'/versiones/99'),404,'NO_ENCONTRADO');
});
test('T-CA-32 restaura como versión nueva sin cambiar los hashes previos',async t => {
  const x = await conTarjeta(t);
  await x.doc('tarjeta','v2');
  const antes = await x.ok(td+'/versiones');
  const nuevo = await x.ok(td+'/versiones/1/restaurar','POST',autor);
  assert.equal(nuevo.versionActual.origen,'restaurado:1'); assert.equal(nuevo.versionActual.n,3);
  assert.equal(nuevo.versionActual.contenido,f.tarjeta());
  assert.deepEqual((await x.ok(td+'/versiones')).slice(1),antes);
});
test('T-CA-33 el diff HTTP coincide con el módulo compartido',async t => {
  const x = await conTarjeta(t);
  await x.doc('tarjeta','v2');
  assert.deepEqual((await x.ok(td+'/diff?de=1&a=2')).diff,diff(f.tarjeta(),'v2'));
});
test('T-CA-41 deriva y ejecuta siete tests pendientes con sus nombres y orden',async t => {
  const x = await conTarjeta(t,{},n2);
  await x.doc('tarjeta',f.tarjeta('N2').replace('Dudas abiertas:', '  - CA3 EL SISTEMA DEBE medir\n  - CA4 EL SISTEMA DEBE mostrar\nDudas abiertas:'));
  await x.doc('spec-delta',f.delta.replace('Vuelta atrás:', '  E2 EL SISTEMA DEBE responder\n  E3 EL SISTEMA DEBE comprobar\nVuelta atrás:'));
  const d = await x.ok(derivar,'POST',autor);
  assert.equal(d.versionActual.origen,'derivado');
  assert.deepEqual([...d.versionActual.contenido.matchAll(/^test\('([^']+)/gmu)].map(m => m[1]),[
    f.test1,'test_lea1_ca2_dado_un_aviso_cuando_se_cierre_entonces','test_lea1_ca3_el_sistema_debe_medir',
    'test_lea1_ca4_el_sistema_debe_mostrar','test_lea1_e1_cuando_se_abra_el_sistema_debe_mostrar',
    'test_lea1_e2_el_sistema_debe_responder','test_lea1_e3_el_sistema_debe_comprobar'
  ]);
  assert.match(d.versionActual.contenido,/^\/\/ Dado un aviso, cuando se abra, entonces se muestra\.$/mu);
  const ruta = join(x.base,'derivado.test.mjs');
  await writeFile(ruta,d.versionActual.contenido);
  const r = spawnSync(process.execPath,['--test',ruta],{ encoding:'utf8', env: { PATH:process.env.PATH } });
  assert.equal(r.status,1); assert.match(r.stdout,/fail 7/u);
});
test('T-CA-43 no deriva en N0, SPIKE ni sin clasificar',async t => {
  const x = await entorno(t);
  await x.preparar({ clasificacion:null });
  agenteError(await x.req(derivar,'POST',autor));
  for (const c of [f.n0,f.spike]) { await x.ok(h+'/clasificacion','PUT',c); agenteError(await x.req(derivar,'POST',autor)); }
});
test('T-CA-44 registra evidencia literal y deduce el agente del último trabajo',async t => {
  const x = await conTarjeta(t,{},n2);
  const inicial = await x.ok(h+'/evidencia','POST',f.evidencia,201);
  assert.equal(inicial.agente,'agente de código');
  await x.doc('spec-delta',f.delta);
  await x.aprobar('tarjeta'); await x.aprobar('spec-delta');
  const trabajo = await x.agente('codex','plan',false);
  await x.esperar(trabajo.data.trabajoId);
  const e = await x.ok(h+'/evidencia','POST',{ ...f.evidencia,resultados:{ [f.test1]:'ok' } },201);
  assert.equal(e.agente,'Codex');
  const d = await x.ok(h+'/documentos/evidencia');
  assert.equal(d.versionActual.origen,'evidencia');
  assert.equal(d.versionActual.contenido,[
    'Historia: LEA-1 (N2) · Spec Delta: specs/LEA-1.md v1',
    'Criterios → tests: CA1 → '+f.test1+' ✅ · CA2 → test_lea1_ca2_dado_un_aviso_cuando_se_cierre_entonces ⏳ · E1 → test_lea1_e1_cuando_se_abra_el_sistema_debe_mostrar ⏳',
    'Invariantes tocados: INV-1','Datos personales: sí → revisión RGPD',
    'Agente: Codex · Autor: Luis · Revisor humano (≠ autor): Marta',
    'Commit: 9f3c2a1 · PR: #482 · CI: run-1187 · Release: v2.7.0'
  ].join('\n'));
});
test('T-CA-45 rechaza evidencia con autor, invariante o test incorrectos',async t => {
  const x = await conTarjeta(t);
  for (const [extra,codigo] of [[{ aprobador:'@Luis' },'APROBADOR_ES_AUTOR'],[{ invariantes:['INV-9'] },'INVARIANTE_DESCONOCIDO'],[{ resultados:{ x:'ok' } },'TEST_DESCONOCIDO']]) {
    error(await x.req(h+'/evidencia','POST',{ ...f.evidencia,...extra }),422,codigo);
  }
  assert.deepEqual((await x.ok(h)).evidencias,[]);
});
test('T-CA-47 genera ocho filas ordenadas con trazabilidad y estado',async t => {
  const x = await entorno(t);
  await x.ok('/proyectos','POST',f.proyecto,201);
  for (const id of ['LEA-219','LEA-214']) await x.ok(p+'/historias','POST',{ ...f.historia,id },201);
  const historia = id => p+'/historias/'+id;
  await x.ok(historia('LEA-219')+'/clasificacion','PUT',f.n0);
  const ruta = historia('LEA-214');
  await x.ok(ruta+'/clasificacion','PUT',n2);
  await x.doc('tarjeta',f.tarjeta('N2').replace('LEA-1','LEA-214').replace('Dudas abiertas:', '  - CA3 EL SISTEMA DEBE medir\n  - CA4 EL SISTEMA DEBE mostrar\nDudas abiertas:'),ruta);
  await x.doc('spec-delta',f.delta.replace('LEA-1','LEA-214').replace('Vuelta atrás:', '  E2 EL SISTEMA DEBE responder\n  E3 EL SISTEMA DEBE comprobar\nVuelta atrás:'),ruta);
  await x.ok(ruta+'/evidencia','POST',{ ...f.evidencia,resultados:{ [f.test1.replace('lea1','lea214')]:'ok' } },201);
  await x.ok(historia('LEA-219')+'/evidencia','POST',{ ...f.evidencia,resultados:{ test_existente:'ok' } },201);
  const { filas } = await x.ok(p+'/matriz.json');
  assert.deepEqual(filas.map(f => f.criterio),['CA1','CA2','CA3','CA4','E1','E2','E3','N0']);
  assert.deepEqual(filas[0],{ historia:'LEA-214',criterio:'CA1',test:f.test1.replace('lea1','lea214'),commit:'9f3c2a1',pr:'#482',aprobador:'Marta',ci_run:'run-1187',release:'v2.7.0',estado:'completo' });
  assert.equal(filas[1].estado,'pendiente');
  assert.equal(filas[7].estado,'completo');
});
test('T-CA-49 identifica SPIKE y sin clasificar como excluidas',async t => {
  const x = await entorno(t);
  await x.preparar({ clasificacion:f.spike });
  await x.ok(p+'/historias','POST',f.historia,201);
  assert.deepEqual(await x.ok(p+'/matriz.json'),{ filas:[],excluidas:[{ historia:'LEA-1',motivo:'SPIKE' },{ historia:'LEA-2',motivo:'SIN_CLASIFICAR' }] });
});
test('T-CA-50 la matriz es determinista y la API rechaza editarla',async t => {
  const x = await conTarjeta(t);
  const historias = [await x.ok(h)];
  assert.deepEqual(construirMatriz(historias),construirMatriz(structuredClone(historias)));
  for (const formato of ['json','csv']) for (const metodo of ['PUT','POST','PATCH']) error(await x.req(p+'/matriz.'+formato,metodo,{}),405,'METODO_NO_PERMITIDO');
});
test('T-CA-57 exporta el esquema, las versiones opcionales y ningún secreto',async t => {
  const x = await conTarjeta(t,{ env:{ TEST_KEY:'clave-de-exportacion' } });
  await x.simulado({ apiKeyEnv:'TEST_KEY' });
  await x.doc('tarjeta','nueva');
  const e = await x.ok(p+'/export.json');
  assert.equal(e.esquema,'iris2-export/1'); assert.match(e.generadoEn,/^\d{4}-\d{2}-\d{2}T/u);
  assert.deepEqual(e.app,{ nombre:'iris2-studio',version:'0.1.0' });
  assert.equal(e.proyecto.id,'leasba'); assert.equal(e.instrucciones.version,1);
  assert.equal(e.historias[0].documentos.tarjeta.version,2);
  assert.ok(!Object.hasOwn(e.historias[0].documentos.tarjeta,'versiones'));
  const todas = await x.ok(p+'/export.json?versiones=todas');
  assert.equal(todas.historias[0].documentos.tarjeta.versiones.length,2);
  assert.ok(!JSON.stringify(todas).includes(x.env.TEST_KEY) && !JSON.stringify(todas).includes(f.token));
});
test('T-CA-66 OpenAPI 3.1 enumera todas las rutas del router',async t => {
  const x = await entorno(t);
  const api = await x.ok('/openapi.json');
  assert.equal(api.openapi,'3.1.0');
  assert.deepEqual(api.components.securitySchemes.bearerAuth,{ type:'http',scheme:'bearer' });
  const declaradas = Object.entries(api.paths).flatMap(([ruta,ops]) => Object.keys(ops).map(m => m.toUpperCase()+' '+ruta));
  assert.deepEqual(declaradas.sort(),x.servidor.rutas.map(r => r.metodo+' '+r.ruta.replace(/:([a-z]+)/gu,'{$1}')).sort());
  assert.equal(api.paths['/api/proyectos'].post.requestBody.content['application/json'].schema.additionalProperties,false);
});
test('T-CA-71 valida catálogo y cierra la aprobación en N0',async t => {
  const x = await entorno(t);
  await x.preparar({ clasificacion:f.n0 });
  const ruta = h+'/documentos/catalogo';
  const catalogo = f.catalogo(5).replace('- LEA-1.C03','**Detalles**\n- LEA-1.C03').replace('- LEA-1.C05','**Cierre**\n- LEA-1.C05');
  assert.equal((await x.ok(ruta+'/validar','POST',{ contenido:catalogo })).valido,true);
  for (const [a,b,codigo] of [['C02','C06','CATALOGO_FORMATO'],['C01','C1','CATALOGO_FORMATO'],['CUANDO se seleccione el aviso 1, EL SISTEMA DEBE','Probar','EARS_INVALIDO'],['### Ejemplos','### Desconocida','CATALOGO_FORMATO']]) {
    const r = await x.ok(ruta+'/validar','POST',{ contenido:catalogo.replace(a,b) });
    assert.ok(r.errores.some(e => e.codigo===codigo && e.linea));
  }
  await x.doc('catalogo',catalogo);
  agenteError(await x.req(ruta+'/aprobar','POST',{ aprobador:'Marta' }));
});
test('T-CA-72 integra los criterios de catálogo en derivación, matriz, evidencia y exportación',async t => {
  const x = await conTarjeta(t,{},n2);
  await x.doc('catalogo',f.catalogo()); await x.doc('spec-delta',f.delta);
  const ids = ['CA1','CA2','C01','C02','C03','E1'];
  const d = await x.ok(derivar,'POST',autor);
  assert.deepEqual([...d.versionActual.contenido.matchAll(/PENDIENTE LEA-1\.([A-Z0-9]+)/gu)].map(m => m[1]),ids);
  assert.equal(d.validacion.valido,true);
  assert.deepEqual((await x.ok(p+'/matriz.json')).filas.map(f => f.criterio),ids);
  const e = await x.ok(p+'/export.json');
  assert.deepEqual(e.historias[0].criterios.map(c => c.origen),['tarjeta','tarjeta','catalogo','catalogo','catalogo','spec-delta']);
  const ev = await x.ok(h+'/evidencia','POST',f.evidencia,201);
  assert.match(ev.documento.versiones[0].contenido,/C01 → test_lea1_c01_/u);
});
test('T-CA-73 produce las catorce secciones en orden y sirve Markdown idéntico',async t => {
  const x = await conTarjeta(t,{},n2);
  await x.doc('spec-delta',f.delta); await x.doc('catalogo',f.catalogo());
  const r = await x.req(h+'/iris.md');
  assert.match(r.headers.get('content-type'),/^text\/markdown/u);
  const pro = await x.ok(p); const his = await x.ok(h);
  assert.equal(r.data,construirDocumentoIris(pro,his));
  const titulos = r.data.split('\n## Notas')[0].split('\n').filter(l => /^#{1,3} /u.test(l) && !l.startsWith('# Spec Delta'));
  assert.deepEqual(titulos,[
    '# Documento IRIS 2 — LEA-1 · Aviso','## 1. Intención','## 2. Evaluación R1–R6','## 3. Tarjeta de Intención',
    '## 4. Spec Delta y criterios de aceptación','### 4.1 Spec Delta','### 4.2 Catálogo de criterios','### 4.3 Ejemplos',
    '### 4.4 Orden de implementación','## 5. Invariantes','## 6. Tests de aceptación: criterio → test','## 7. Matriz de trazabilidad','## 8. Evidencia'
  ]);
  assert.match(r.data,/^## Notas$/mu); assert.equal((await x.req(h+'/iris.md')).data,r.data);
  await x.ok(h+'/clasificacion','PUT',f.entrada);
  assert.match(await x.ok(h+'/iris.md'),/No aplica \(N1\)\./u);
  await x.ok(h+'/clasificacion','PUT',f.n0);
  assert.match(await x.ok(h+'/iris.md'),/^## 3\. Nota N0$/mu);
});
test('L-08 conserva Unicode y emoji al guardar, exportar y citar',async t => {
  const x = await entorno(t);
  const intencion = 'Niña 🧭\nSegunda línea con áé';
  await x.preparar({ datosHistoria:{ ...f.historia,intencion } });
  const tarjeta = f.tarjeta()+'\nOperación 🧪';
  await x.doc('tarjeta',tarjeta);
  assert.equal((await x.ok(h)).intencion,intencion);
  assert.equal((await x.ok(p+'/export.json')).historias[0].documentos.tarjeta.contenido,tarjeta);
  const iris = await x.ok(h+'/iris.md');
  assert.ok(iris.includes('> Niña 🧭\n> Segunda línea con áé')); assert.ok(iris.includes(tarjeta));
});
test('L-10 rechaza traversal en IDs y estáticos',async t => {
  const x = await entorno(t);
  error(await x.req('/proyectos','POST',{ ...f.proyecto,id:'../x' }),400,'VALIDACION');
  error(await x.req(p+'/historias/LEA-1%2F..'),404,'NO_ENCONTRADO');
  assert.equal((await x.req('/core/..%2f..%2fpackage.json')).status,404);
  assert.deepEqual(await readdir(x.base),[]);
});
test('L-12 rechaza ramas con metacaracteres o con prefijo de opción',async t => {
  const x = await entorno(t);
  for (const ramaBase of ['main;ls','-x']) error(await x.req('/proyectos','POST',{ ...f.proyecto,repo:{ url:'https://github.com/o/r',ramaBase } }),400,'VALIDACION');
});
test('L-13 rechaza un Bearer vacío o de otra longitud',async t => {
  const x = await entorno(t);
  for (const Authorization of ['Bearer','Bearer x']) error(await x.req('/proyectos','GET',undefined,{ headers:{ Authorization } }),401,'NO_AUTENTICADO');
});
test('L-14 caduca la cookie tras doce horas',async t => {
  const r = reloj();
  const x = await entorno(t,r);
  const cookie = cerrar(await x.req('/sesion','POST',{ token:f.token }));
  r.avanzar(43201000);
  error(await x.req('/proyectos','GET',undefined,{ auth:false,headers:{ Cookie:cookie } }),401,'NO_AUTENTICADO');
});
test('L-15 serializa veinte escrituras concurrentes sin perder versiones',async t => {
  const x = await conTarjeta(t);
  await Promise.all(Array.from({ length:20 },(_,i) => x.doc('tarjeta','cambio '+i)));
  const versiones = await x.ok(td+'/versiones');
  assert.deepEqual(versiones.map(v => v.n),Array.from({ length:21 },(_,i) => 21-i));
  const contenidos = await Promise.all(versiones.slice(0,20).map(v => x.ok(td+'/versiones/'+v.n)));
  assert.deepEqual(new Set(contenidos.map(v => v.contenido)),new Set(Array.from({ length:20 },(_,i) => 'cambio '+i)));
});
test('L-16 ignora un archivo temporal tras interrumpir una escritura',async t => {
  const x = await entorno(t);
  await x.preparar();
  const antes = await x.ok(h);
  await writeFile(join(x.env.IRIS_DATA,'proyectos/leasba/historias/LEA-1.json.parcial.tmp'),'{');
  assert.deepEqual(await x.ok(h),antes);
  assert.equal((await x.ok(p+'/historias')).length,1);
});
test('L-17 aísla un archivo corrupto y mantiene accesibles otras historias',async t => {
  const x = await entorno(t);
  await x.preparar();
  await x.ok(p+'/historias','POST',f.historia,201);
  await writeFile(join(x.env.IRIS_DATA,'proyectos/leasba/historias/LEA-1.json'),'{');
  error(await x.req(h),500,'DATOS_CORRUPTOS');
  assert.equal((await x.ok(p+'/historias/LEA-2')).titulo,f.historia.titulo);
});
test('L-24 exige SHA hexadecimal y PR con formato',async t => {
  const x = await entorno(t);
  await x.preparar();
  for (const extra of [{ commit:'XYZ' },{ pr:'482' }]) error(await x.req(h+'/evidencia','POST',{ ...f.evidencia,...extra }),400,'VALIDACION');
});
test('L-26 responde 404 JSON y 405 con Allow',async t => {
  const x = await entorno(t);
  error(await x.req('/desconocido'),404,'NO_ENCONTRADO');
  const r = await x.req(p,'DELETE');
  error(r,405,'METODO_NO_PERMITIDO');
  assert.equal(r.headers.get('allow'),'GET, PATCH');
  error(await x.req('/proyectos/INVALIDO/historias/LEA-1','PATCH',{ titulo:'Cambio' }),400,'VALIDACION');
  error(await x.req(p+'/export.json?secreto=1'),400,'VALIDACION');
  error(await x.req(p+'/export.json?versiones=todas&versiones=todas'),400,'VALIDACION');
});
test('L-29 distingue ID de trabajo incorrecto e inexistente',async t => {
  const x = await entorno(t);
  error(await x.req('/trabajos/x'),400,'VALIDACION');
  error(await x.req('/trabajos/'+randomUUID()),404,'NO_ENCONTRADO');
});
test('L-30 salud solo revela estado y versión',async t => {
  const x = await entorno(t);
  assert.deepEqual((await x.req('/salud','GET',undefined,{ auth:false })).data,{ ok:true,version:'0.1.0' });
});
