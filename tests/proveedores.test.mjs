import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { consultarProveedor } from '../src/proveedores/index.mjs';
import { servidorIaFalso } from './ayudantes/servidor-ia-falso.mjs';
import * as f from './ayudantes/iris.mjs';

const { h,p,error,entorno } = f;
const td = h+'/documentos/tarjeta';
const autor = { autor:'Luis' };
const gen = { proveedorId:'sim' };
const env = { TEST_KEY:'clave-ficticia-para-la-suite' };
const n2 = { ...f.entrada,r1:true };
const proveedor = (baseUrl,extra = {}) => ({ id:'falso',nombre:'Falso',tipo:'openai-compatible',modelo:'modelo',baseUrl,...extra });
const respuesta = texto => ({ cuerpo:{ choices:[{ message:{ content:texto } }] } });
async function falso(t,x,responder,extra) {
  const servidor = await servidorIaFalso(t,responder);
  await x.ok('/proveedores','POST',proveedor(servidor.url,extra),201);
  return servidor;
}
test('T-CA-34 propone sin crear versión y envía la plantilla, intención e invariantes',async t => {
  const x = await entorno(t);
  await x.preparar({ datosProyecto:{ ...f.proyecto,perfilNormativo:['RGPD'] } });
  await x.simulado();
  const propuesta = await x.ok(td+'/generar','POST',gen,201);
  assert.equal(propuesta.validacion.valido,true);
  assert.equal(propuesta.versionBase,0);
  assert.equal((await x.ok(h)).documentos.tarjeta,null);
  const servidor = await falso(t,x,() => respuesta(f.tarjeta()));
  await x.ok(td+'/generar','POST',{ proveedorId:'falso',instrucciones:'Conservar el aviso' },201);
  const { messages } = servidor.peticiones[0].cuerpo;
  assert.match(messages[0].content,/solo con el documento, en español/u);
  const prompt = JSON.parse(messages[1].content);
  assert.equal(prompt.intencion,f.historia.intencion);
  assert.equal(prompt.titulo,f.historia.titulo);
  assert.deepEqual(prompt.perfilNormativo,['RGPD']);
  assert.match(prompt.plantilla,/^ID: LEA-1/u);
  assert.equal(prompt.invariantes[0].id,'INV-1');
});
test('T-CA-35 mejora una línea y exige contenido previo',async t => {
  const x = await entorno(t);
  await x.preparar(); await x.simulado();
  const b = { ...gen,instrucciones:'Revisar' };
  error(await x.req(td+'/mejorar','POST',b),409,'SIN_CONTENIDO');
  await x.doc('tarjeta',f.tarjeta());
  const r = await x.ok(td+'/mejorar','POST',b,201);
  assert.deepEqual(r.diff.filter(l => l.op !== '=').map(l => l.op),['-','+']);
  assert.match(r.contenidoPropuesto,/Dudas abiertas: revisar el alcance/u);
});
test('T-CA-36 acepta una vez, conserva procedencia y detecta obsolescencia',async t => {
  const x = await entorno(t);
  await x.preparar(); await x.simulado(); await x.doc('tarjeta',f.tarjeta());
  const mejorar = () => x.ok(td+'/mejorar','POST',{ ...gen,instrucciones:'Revisar' },201);
  const p = await mejorar();
  const ruta = id => '/propuestas/'+id;
  const d = await x.ok(ruta(p.id)+'/aceptar','POST',autor);
  assert.equal(d.versionActual.origen,'ia-mejorar'); assert.equal(d.versionActual.proveedor,'sim');
  assert.equal(d.versionActual.modelo,'determinista');
  error(await x.req(ruta(p.id)+'/aceptar','POST',autor),409,'PROPUESTA_CERRADA');
  const q = await mejorar();
  await x.doc('tarjeta','Cambió la base');
  error(await x.req(ruta(q.id)+'/aceptar','POST',autor),409,'PROPUESTA_OBSOLETA');
  assert.equal((await x.ok(ruta(q.id)+'/rechazar','POST')).estado,'rechazada');
  error(await x.req(ruta(q.id)+'/rechazar','POST'),409,'PROPUESTA_CERRADA');
});
test('T-CA-38 quita una valla exterior y rechaza respuestas vacías o grandes',async t => {
  const x = await entorno(t);
  await x.preparar();
  let contenido = '```markdown\n'+f.tarjeta()+'\n```';
  await falso(t,x,() => respuesta(contenido));
  const b = { proveedorId:'falso' };
  assert.equal((await x.ok(td+'/generar','POST',b,201)).contenidoPropuesto,f.tarjeta());
  for (const texto of ['   ','x'.repeat(65537)]) {
    contenido = texto;
    error(await x.req(td+'/generar','POST',b),502,'RESPUESTA_IA_INVALIDA');
  }
});
test('T-CA-39 oculta la clave en errores y aplica el timeout del proveedor',async t => {
  const x = await entorno(t,{ env });
  await x.preparar();
  await falso(t,x,() => ({ status:500,crudo:env.TEST_KEY }),{ apiKeyEnv:'TEST_KEY' });
  const r = await x.req(td+'/generar','POST',{ proveedorId:'falso' });
  error(r,502,'PROVEEDOR_ERROR');
  assert.ok(!JSON.stringify(r.data).includes(env.TEST_KEY));
  await x.simulado({ simular:'timeout',timeoutMs:200 });
  const principio = performance.now();
  error(await x.req(td+'/generar','POST',gen),504,'PROVEEDOR_TIMEOUT');
  assert.ok(performance.now()-principio < 1000);
  const lento = await servidorIaFalso(t,async () => {
    await new Promise(resolve => setTimeout(resolve,150));
    return respuesta('OK');
  });
  await x.ok('/proveedores/falso','PATCH',{ baseUrl:lento.url,timeoutMs:50 });
  error(await x.req(td+'/generar','POST',{ proveedorId:'falso' }),504,'PROVEEDOR_TIMEOUT');
});
test('T-CA-40 evidencia no acepta generación ni mejora por IA',async t => {
  const x = await entorno(t);
  await x.preparar(); await x.simulado();
  for (const a of ['generar','mejorar']) error(await x.req(h+'/documentos/evidencia/'+a,'POST',{ ...gen,instrucciones:'Revisar' }),400,'TIPO_NO_GENERABLE_IA');
});
test('T-CA-51 rechaza protocolos, credenciales URL, HTTP restringido y claves',async t => {
  const x = await entorno(t);
  for (const cuerpo of [proveedor('ftp://x'),proveedor('https://u:p@x'),proveedor('http://127.0.0.1',{ tipo:'anthropic' })]) {
    error(await x.req('/proveedores','POST',cuerpo),400,'VALIDACION');
  }
  error(await x.req('/proveedores','POST',proveedor('https://example.test',{ apiKey:'secreto' })),400,'CLAVE_NO_PERMITIDA');
  error(await x.req('/proveedores','POST',proveedor('https://example.test',{ apiKeyEnv:'IRIS_TOKEN' })),400,'VALIDACION');
  assert.deepEqual(await x.ok('/proveedores'),[]);
  assert.deepEqual(await readdir(x.base),[]);
});
test('T-CA-52 indica presencia de clave sin guardarla, mostrarla ni registrarla',async t => {
  const log = [];
  const x = await entorno(t,{ env,log:(...campos) => log.push(campos) });
  await x.preparar();
  await falso(t,x,() => respuesta('Respuesta '+env.TEST_KEY),{ apiKeyEnv:'TEST_KEY' });
  const lista = await x.ok('/proveedores');
  assert.equal(lista[0].clavePresente,true);
  assert.equal((await x.ok('/proveedores/falso/probar','POST')).muestra,'Respuesta ***');
  const prop = await x.ok(td+'/generar','POST',{ proveedorId:'falso' },201);
  assert.equal(prop.contenidoPropuesto,'Respuesta ***');
  const raiz = x.env.IRIS_DATA;
  for (const archivo of (await readdir(raiz,{ recursive:true })).filter(f => f.endsWith('.json'))) {
    assert.ok(!(await readFile(join(raiz,archivo),'utf8')).includes(env.TEST_KEY));
  }
  assert.ok(!JSON.stringify({ lista,log,prop }).includes(env.TEST_KEY));
});
test('T-CA-53 los cuatro adaptadores envían cabeceras, rutas y cuerpos exactos',async t => {
  const mensajes = [{ role:'system',content:'Sistema' },{ role:'user',content:'Usuario' }];
  const casos = [
    ['openai-compatible','/v1/chat/completions','authorization','Bearer '+env.TEST_KEY,{ model:'m',messages:mensajes,max_tokens:16,temperature:0.2 },{ choices:[{ message:{ content:'OK' } }] }],
    ['anthropic','/v1/messages','x-api-key',env.TEST_KEY,{ model:'m',system:'Sistema',messages:[mensajes[1]],max_tokens:16 },{ content:[{ text:'O' },{ text:'K' }] }],
    ['gemini','/v1beta/models/m:generateContent','x-goog-api-key',env.TEST_KEY,{ systemInstruction:{ parts:[{ text:'Sistema' }] },contents:[{ role:'user',parts:[{ text:'Usuario' }] }] },{ candidates:[{ content:{ parts:[{ text:'O' },{ text:'K' }] } }] }],
    ['ollama','/api/chat','authorization',undefined,{ model:'m',messages:mensajes,stream:false },{ message:{ content:'OK' } }]
  ];
  for (const [tipo,ruta,header,valor,cuerpo,salida] of casos) {
    const s = await servidorIaFalso(t,() => ({ cuerpo:salida }));
    const r = await consultarProveedor({ tipo,modelo:'m',apiKeyEnv:'TEST_KEY',baseUrl:s.url+(tipo==='openai-compatible'?'/v1':'') },
      { sistema:'Sistema',usuario:'Usuario',maxTokens:16 },{ env,timeout:1000 });
    assert.equal(r,'OK');
    assert.equal(s.peticiones[0].ruta,ruta);
    assert.deepEqual(s.peticiones[0].cuerpo,cuerpo);
    assert.equal(s.peticiones[0].cabeceras[header],valor);
    if (tipo==='anthropic') assert.equal(s.peticiones[0].cabeceras['anthropic-version'],'2023-06-01');
  }
});
test('T-CA-54 probar distingue éxito, no autorizado, sin conexión y falta de clave',async t => {
  const x = await entorno(t);
  let status = 200;
  const s = await falso(t,x,() => status === 200 ? respuesta('OK') : ({ status,crudo:'' }));
  const probar = () => x.ok('/proveedores/falso/probar','POST');
  const ok = await probar();
  assert.equal(ok.ok,true); assert.equal(ok.muestra,'OK'); assert.ok(ok.latenciaMs >= 0);
  assert.equal(s.peticiones[0].cuerpo.max_tokens,16);
  assert.equal(s.peticiones[0].cuerpo.messages[1].content,'Responde solo: OK');
  status = 401; assert.equal((await probar()).codigo,'NO_AUTORIZADO');
  await x.ok('/proveedores/falso','PATCH',{ apiKeyEnv:'FALTA' });
  assert.equal((await probar()).codigo,'CLAVE_AUSENTE');
  assert.equal(s.peticiones.length,2);
  await x.ok('/proveedores/falso','PATCH',{ apiKeyEnv:null,baseUrl:'http://127.0.0.1:1' });
  assert.equal((await probar()).codigo,'SIN_CONEXION');
});
test('T-CA-55 simula todos los tipos generables y los tres modos de error',async t => {
  const x = await entorno(t);
  await x.preparar({ clasificacion:n2 });
  await x.doc('tarjeta',f.tarjeta('N2').replace('Dudas abiertas:', '  - CA3 EL SISTEMA DEBE informar\nDudas abiertas:'));
  await x.doc('spec-delta',f.delta);
  await x.simulado();
  for (const [ruta,tipo] of [[h,'tarjeta'],[h,'spec-delta'],[h,'catalogo'],[h,'tests-aceptacion'],[p,'instrucciones']]) {
    const r = await x.ok(ruta+'/documentos/'+tipo+'/generar','POST',gen,201);
    assert.equal(r.validacion.valido,true,JSON.stringify(r.validacion.errores));
    if (tipo === 'spec-delta') assert.deepEqual([...r.contenidoPropuesto.matchAll(/^  (E[0-9]+) /gmu)].map(m => m[1]),['E1','E2','E3']);
  }
  await x.ok(h+'/clasificacion','PUT',f.n0);
  assert.equal((await x.ok(h+'/documentos/nota-n0/generar','POST',gen,201)).validacion.valido,true);
  for (const [simular,status,codigo] of [['error',502,'PROVEEDOR_ERROR'],['timeout',504,'PROVEEDOR_TIMEOUT'],['vacio',502,'RESPUESTA_IA_INVALIDA']]) {
    await x.ok('/proveedores/sim','PATCH',{ simular });
    error(await x.req(td+'/generar','POST',gen),status,codigo);
  }
});
test('T-CA-56 borra proveedor y preserva su procedencia en versiones',async t => {
  const x = await entorno(t);
  await x.preparar(); await x.simulado();
  const r = await x.ok(td+'/generar','POST',gen,201);
  await x.ok('/propuestas/'+r.id+'/aceptar','POST',autor);
  await x.ok('/proveedores/sim','DELETE',undefined,204);
  const d = await x.ok(td);
  assert.equal(d.versionActual.proveedor,'sim'); assert.equal(d.versionActual.modelo,'determinista');
  error(await x.req(td+'/generar','POST',gen),404,'PROVEEDOR_NO_EXISTE');
});
test('L-18 trata JSON inesperado y HTML como fallo del proveedor',async t => {
  const x = await entorno(t);
  await x.preparar();
  let crudo = '<p>fallo</p>';
  await falso(t,x,() => ({ crudo }));
  for (const texto of ['<p>fallo</p>','{"choices":[]}']) {
    crudo = texto;
    error(await x.req(td+'/generar','POST',{ proveedorId:'falso' }),502,'PROVEEDOR_ERROR');
  }
});
test('L-22 funciona con un proveedor compatible sin enviar Authorization',async t => {
  const x = await entorno(t);
  const servidor = await falso(t,x,() => respuesta('OK'));
  assert.equal((await x.ok('/proveedores/falso/probar','POST')).ok,true);
  assert.equal(servidor.peticiones[0].cabeceras.authorization,undefined);
});
test('L-23 rechaza un nombre de modelo Gemini que altere la ruta',async t => {
  const x = await entorno(t);
  for (const modelo of ['a/b','a?b']) error(await x.req('/proveedores','POST',proveedor('https://example.test',{ tipo:'gemini',modelo })),400,'VALIDACION');
});
test('L-27 rechaza instrucciones de IA de más de 2000 caracteres',async t => {
  const x = await entorno(t);
  await x.preparar(); await x.simulado();
  error(await x.req(td+'/generar','POST',{ ...gen,instrucciones:'x'.repeat(2001) }),400,'VALIDACION');
});
test('L-28 permite propuestas en spike y mantiene cerrada la aprobación',async t => {
  const x = await entorno(t);
  await x.preparar({ clasificacion:f.spike }); await x.simulado();
  const r = await x.ok(td+'/generar','POST',gen,201);
  await x.ok('/propuestas/'+r.id+'/aceptar','POST',autor);
  error(await x.req(td+'/aprobar','POST',{ aprobador:'Marta' }),409,'PUERTA_CERRADA');
});
