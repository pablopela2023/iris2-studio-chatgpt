import test from 'node:test';
import assert from 'node:assert/strict';
import { clasificar } from '../src/core/clasificador.mjs';
import { validarTarjeta, validarNotaN0, validarSpecDelta, validarInstrucciones, validarCatalogo, validarTests } from '../src/core/validadores.mjs';
import { validarEars } from '../src/core/ears.mjs';
import { criteriosHistoria, slug } from '../src/core/criterios.mjs';
import { normalizarNombre } from '../src/core/normalizar.mjs';
import { diff } from '../src/core/diff.mjs';
import { construirMatriz, construirCsv } from '../src/core/matriz.mjs';
import { construirArchivos } from '../src/core/exportacion.mjs';
import { construirEvidencia } from '../src/core/evidencia.mjs';
import { construirDocumentoIris, construirPromptArranque } from '../src/core/documento-iris.mjs';
import { plantilla } from '../src/core/plantillas.mjs';
import { limpiarRespuesta } from '../src/proveedores/index.mjs';
import * as f from './ayudantes/iris.mjs';

const ctx = { nivel:'N1',historiaId:'LEA-1',disparadores:[],autor:'Luis' };
const codigos = resultado => resultado.errores.map(e => e.codigo);
const doc = contenido => ({ estado:'borrador',aprobacion:null,versiones:[{ n:1,contenido,sha256:'a'.repeat(64) }] });
const proyecto = { ...f.proyecto,creadoEn:'2026-12-01T00:00:00Z',perfilNormativo:[],rutasProtegidas:[],repo:null,documentos:{ instrucciones:doc(f.instrucciones) } };
const historia = (entrada = f.entrada, documentos = {}) => ({ ...f.historia,id:'LEA-1',clasificacion:{ ...clasificar(entrada),entrada },documentos,evidencias:[] });
const n2 = { ...f.entrada,r1:true };
const completa = () => historia(n2,{ tarjeta:doc(f.tarjeta('N2')),catalogo:doc(f.catalogo()),'spec-delta':doc(f.delta) });

test('T-CA-13 clasifica una errata cubierta como N0', () => {
  const salida = clasificar({ ...f.n0,motivoN0:'errata' });
  assert.equal(salida.nivel,'N0'); assert.equal(salida.regla,'REGLA-2');
  assert.deepEqual(salida.documentosRequeridos,['nota-n0','evidencia']);
  assert.equal(salida.planMode,false);
});
test('T-CA-15 N1 pide ejemplos cuando no está claro cómo', () => {
  const salida = clasificar({ ...f.entrada,comoClaro:false });
  assert.equal(salida.nivel,'N1'); assert.equal(salida.regla,'REGLA-4');
  assert.equal(salida.planMode,true); assert.equal(salida.ejemplos,true);
});
test('T-CA-18 cuenta las 16 líneas de la tarjeta', () => {
  const resultado = validarTarjeta(f.tarjeta()+'\nx\nx\nx\nx\nx\nx',ctx);
  assert.equal(resultado.errores[0].codigo,'TARJETA_LARGA');
  assert.equal(resultado.errores[0].lineas,16); assert.equal(resultado.errores[0].maximo,15);
});
test('T-CA-19 identifica etiquetas ausentes y metadatos incorrectos', () => {
  const t = f.tarjeta().split('\n').filter(l => !l.startsWith('Fuera') && !l.startsWith('Resultado')).join('\n')
    .replace('LEA-1','LEA-2').replace('N1','N2').replace('ninguno','R5');
  assert.deepEqual(codigos(validarTarjeta(t,ctx)), ['CAMPO_FALTA','CAMPO_FALTA','ID_NO_COINCIDE','NIVEL_NO_COINCIDE','DISPARADORES_NO_COINCIDEN']);
  // Solo los cinco primeros campos de texto son obligatorios: «Dudas abiertas:» puede quedar vacío.
  assert.equal(validarTarjeta(f.tarjeta().replace('Dudas abiertas: ninguna','Dudas abiertas:'),ctx).valido,true);
});
test('T-CA-20 limita, numera y extrae continuaciones de criterios', () => {
  const t = f.tarjeta();
  const uno = t.split('\n').filter(l => !l.includes('- CA2')).join('\n');
  const seis = t.replace('Dudas abiertas:',Array.from({ length:4 },(_,i) => `  - CA${i+3} EL SISTEMA DEBE responder\n`).join('')+'Dudas abiertas:');
  assert.ok(codigos(validarTarjeta(uno,ctx)).includes('CRITERIOS_NUMERO'));
  assert.ok(codigos(validarTarjeta(seis,ctx)).includes('CRITERIOS_NUMERO'));
  assert.ok(codigos(validarTarjeta(t.replace('CA2','CA3'),ctx)).includes('CRITERIOS_NO_CONSECUTIVOS'));
  assert.ok(codigos(validarTarjeta(t.replace('CA2','CA1'),ctx)).includes('CRITERIO_DUPLICADO'));
  const continuada = t.replace('entonces se muestra.','\n    entonces se muestra.');
  assert.equal(validarTarjeta(continuada,ctx).valido,true);
  assert.match(criteriosHistoria(historia(f.entrada,{ tarjeta:doc(continuada) }))[0].texto,/entonces se muestra\.$/u);
});
test('T-CA-21 exige criterios verificables y dos ejemplos si se piden', () => {
  const t = f.tarjeta().replace('entonces se muestra','se muestra');
  assert.deepEqual(codigos(validarTarjeta(t,{ ...ctx,ejemplos:true })), ['CRITERIO_NO_VERIFICABLE','FALTAN_EJEMPLOS']);
});
test('T-CA-22 valida la nota y avisa si el test difiere', () => {
  assert.equal(validarNotaN0(f.nota,{ ...ctx,testExistente:'test_existente' }).valido,true);
  assert.deepEqual(codigos(validarNotaN0(f.nota.replace('docs','estética'),ctx)),['NOTA_N0_FORMATO']);
  assert.equal(validarNotaN0(f.nota,{ ...ctx,testExistente:'otro' }).avisos[0].codigo,'TEST_DISTINTO_CLASIFICACION');
});
test('T-CA-23 aplica el formato y el máximo de palabras de la Spec Delta', () => {
  assert.equal(validarSpecDelta(f.delta,ctx).valido,true);
  assert.ok(codigos(validarSpecDelta(f.delta.replace(/^Vuelta atrás:.*\n/mu,''),ctx)).includes('CAMPO_FALTA'));
  const exceso = f.delta + ' a'.repeat(601-f.delta.split(/\s+/u).length);
  assert.equal(validarSpecDelta(exceso,ctx).errores[0].palabras,601);
});
test('T-CA-24 admite los seis patrones EARS y exige numeración consecutiva', () => {
  for (const prefijo of ['', 'CUANDO se abre, ', 'MIENTRAS espera, ', 'SI falla, ENTONCES ', 'DONDE se permita, ', 'MIENTRAS espera, CUANDO llega, ']) {
    assert.equal(validarEars(prefijo+'EL SISTEMA DEBE mostrar el aviso').valido,true,prefijo);
  }
  assert.ok(codigos(validarSpecDelta(f.delta.replace('CUANDO','cuando'),ctx)).includes('EARS_INVALIDO'));
  assert.ok(codigos(validarSpecDelta(f.delta.replace('Vuelta atrás:', '  E3 EL SISTEMA DEBE responder\nVuelta atrás:'),ctx)).includes('CRITERIOS_NO_CONSECUTIVOS'));
});
test('T-CA-25 normaliza el nombre del segundo revisor', () => {
  assert.deepEqual(codigos(validarSpecDelta(f.delta.replace('Marta','@Lúís'),ctx)),['SEGUNDO_REVISOR_ES_AUTOR']);
});
test('T-CA-26 limita instrucciones y exige invariantes únicos', () => {
  assert.deepEqual(codigos(validarInstrucciones(f.instrucciones+'\nx'.repeat(197))),['INSTRUCCIONES_LARGAS']);
  assert.deepEqual(codigos(validarInstrucciones('## Contexto\n- INV-1 Prueba')),['SIN_INVARIANTES']);
  assert.deepEqual(codigos(validarInstrucciones(f.instrucciones+'\n- INV-1 Prueba')),['INVARIANTE_DUPLICADO']);
});
test('T-CA-37 reconstruye 50 propuestas a partir del diff', () => {
  let semilla = 17;
  const azar = max => ((semilla = (Math.imul(1664525,semilla)+1013904223)>>>0) >>> 8) % max;
  const texto = () => Array.from({ length:azar(20) },() => ['a','b',' ñ','', '🟢'][azar(5)]).join('\n');
  for (let i=0;i<50;i++) {
    const a=texto(), b=texto();
    const d=diff(a.replaceAll('\n','\r\n'),b);
    assert.deepEqual(d, diff(a,b));
    assert.equal(d.filter(l => l.op !== '-').map(l => l.texto).join('\n'),b);
    assert.equal(d.filter(l => l.op !== '+').map(l => l.texto).join('\n'),a);
  }
});
test('T-CA-42 detecta tests ausentes, repetidos y huérfanos', () => {
  const t = [
    "test('test_lea1_ca1_a');", "test('test_lea1_ca1_b');", "test('test_lea1_ca9_x');",
    "// test('test_lea1_ca2_comentario');",
    "/* test('test_lea1_ca2_bloque'); */",
    'const ejemplo = "test(\'test_lea1_ca2_literal\');";'
  ].join('\n');
  const r = validarTests(t,historia(f.entrada,{ tarjeta:doc(f.tarjeta()) }));
  assert.deepEqual(codigos(r),['TEST_DUPLICADO:CA1','TEST_FALTA:CA2']);
  assert.equal(r.avisos[0].codigo,'TEST_HUERFANO');
});
test('T-CA-46 toma el último resultado conocido de cada criterio', () => {
  const h = completa();
  const [a,b] = criteriosHistoria(h);
  h.evidencias.push({ ...f.evidencia,resultados:{ [a.test]:'ok' } },{ ...f.evidencia,resultados:{ [b.test]:'fallo' } });
  assert.match(construirEvidencia(h),/CA1 → [^ ]+ ✅ · CA2 → [^ ]+ ❌ · C01 → [^ ]+ ⏳/u);
});
test('T-CA-48 serializa CSV con comillas y neutraliza fórmulas', () => {
  const csv = construirCsv([{ historia:'LEA-1',criterio:'CA1',test:'=SUM(A1)',aprobador:'a,"b"\nc' }]);
  assert.equal(csv,"historia,criterio,test,commit,pr,aprobador,ci_run,release,estado\r\nLEA-1,CA1,'=SUM(A1),,,\"a,\"\"b\"\"\nc\",,,\r\n");
});
test('T-CA-58 exporta las rutas y comentarios en orden estable', () => {
  const archivos = construirArchivos(proyecto,[completa()]);
  assert.deepEqual(Object.keys(archivos),['AGENTS.md','CLAUDE.md','catalogo/LEA-1.md','intencion/LEA-1.md','iris/LEA-1-arranque.md','iris/LEA-1.md','iris/export.json','specs/LEA-1.md','trazabilidad/matriz.csv']);
  assert.match(archivos['intencion/LEA-1.md'],/^<!-- iris2 proyecto=leasba historia=LEA-1 tipo=tarjeta version=1 estado=borrador sha256=[a-f0-9]{64} -->/u);
  assert.deepEqual(archivos,construirArchivos(proyecto,[completa()]));
});
test('T-CA-74 baja los títulos tras Notas y exporta las instrucciones intactas', () => {
  const md = construirDocumentoIris(proyecto,completa());
  const trasNotas = md.split('## Notas\n\n')[1];
  assert.equal(trasNotas.split('\n\n').slice(1).join('\n\n'),'### Proyecto Leasba\n### Invariantes\n- INV-1 Preservar el aviso');
  assert.doesNotMatch(trasNotas,/^#{1,2} /mu);
  assert.equal(md.split('\n')[0].startsWith('# '),true);
  const cercado = '# Proyecto\n```\n## Comentario en valla\n```\n## Invariantes\n- INV-1 Preservar el aviso\n~~~~\n### Otro comentario\n~~~~';
  const tras2 = construirDocumentoIris({ ...proyecto,documentos:{ instrucciones:doc(cercado) } },completa()).split('## Notas\n\n')[1];
  assert.ok(tras2.includes('```\n## Comentario en valla\n```'));
  assert.ok(tras2.includes('~~~~\n### Otro comentario\n~~~~'));
  assert.ok(tras2.includes('\n### Invariantes\n'));
  assert.ok(tras2.includes('\n### Proyecto\n'));
  const archivos = construirArchivos(proyecto,[completa()]);
  assert.equal(archivos['CLAUDE.md'],f.instrucciones+'\n');
  assert.equal(archivos['AGENTS.md'],archivos['CLAUDE.md']);
  assert.ok(archivos['CLAUDE.md'].includes('\n## Invariantes\n'));
  const invalido = { ...proyecto,documentos:{ instrucciones:doc(f.instrucciones+'\nx'.repeat(197)) } };
  assert.match(construirDocumentoIris(invalido,completa()).split('\n')[1],/instrucciones: NO VÁLIDAS/u);
});
test('T-CA-75 mantiene neutros el texto fijo, las plantillas y los prompts', () => {
  const prohibido = /claude|chatgpt|codex|openai|anthropic|gemini|qwen|ollama|gpt|agents\.md|plan mode/iu;
  for (const entrada of [f.entrada,f.n0,n2,f.spike]) {
    const h = historia(entrada);
    for (const texto of [construirDocumentoIris(proyecto,h),construirPromptArranque(proyecto,h,'plan'),construirPromptArranque(proyecto,h,'implementar'),
      ...['tarjeta','nota-n0','spec-delta','catalogo','instrucciones'].map(t => plantilla(t,proyecto,h))]) assert.doesNotMatch(texto,prohibido);
  }
  const h = completa();
  h.evidencias.push({ ...f.evidencia,agente:'Codex' });
  h.documentos.evidencia = doc(construirEvidencia(h));
  assert.deepEqual(construirDocumentoIris(proyecto,h).split('\n').filter(l => prohibido.test(l)),['Agente: Codex · Autor: Luis · Revisor humano (≠ autor): Marta']);
});
test('L-01 acepta exactamente 15 líneas, CRLF y blancos finales', () => {
  const t = f.tarjeta().replace('Criterios:','\n\n\n\n\nCriterios:');
  assert.equal(validarTarjeta(t,ctx).valido,true);
  assert.deepEqual(validarTarjeta(t,ctx),validarTarjeta((t+'\n\n ').replaceAll('\n','\r\n'),ctx));
});
test('L-02 acepta instrucciones de 199 líneas', () => assert.equal(validarInstrucciones(f.instrucciones+'\nx'.repeat(196)).valido,true));
test('L-03 acepta 600 palabras y 60 líneas y rechaza 61 líneas', () => {
  const ls = [...f.delta.split('\n').slice(0,-1), ...Array(51).fill('Contexto'), 'Segundo revisor: Marta'];
  ls[3] += ' palabra'.repeat(600-ls.join('\n').split(/\s+/u).length);
  const t = ls.join('\n');
  assert.equal(validarSpecDelta(t,ctx).valido,true);
  assert.ok(codigos(validarSpecDelta(t.replace('Contexto','\nContexto'),ctx)).includes('SPEC_LARGA'));
});
test('L-04 acepta requisitos multilínea y negativos y rechaza dobles o incompletos', () => {
  const t = f.delta.replace('EL SISTEMA DEBE mostrar','\n    EL SISTEMA NO DEBE mostrar');
  assert.equal(validarSpecDelta(t,ctx).valido,true);
  for (const requisito of ['EL SISTEMA DEBE x EL SISTEMA DEBE y','SI falla, EL SISTEMA DEBE responder']) assert.equal(validarEars(requisito).valido,false);
});
test('L-05 normaliza nombres y espacios', () => {
  for (const nombre of ['@Pablo ','PABLO','Pábló']) assert.equal(normalizarNombre(nombre),'pablo');
  assert.equal(normalizarNombre('@@ Ana   Pérez '),'ana perez');
});
test('L-06 compara exhaustivamente las combinaciones con la tabla de decisión', () => {
  for (let mascara=0;mascara<512;mascara++) {
    const b = Array.from({length:9},(_,i) => !!(mascara & (1<<i)));
    for (const r6 of ['no','A','B','C']) for (const motivoN0 of [null,'errata','docs','parche-dependencia','refactor']) {
      const [r1,r2,r3,r4,r5,protegida,que,como,test] = b;
      const esperado = b.slice(0,5).includes(true) || r6 === 'B' || r6 === 'C' ? 'N2' :
        motivoN0 !== null && test && !protegida ? 'N0' : !que ? 'SPIKE' : 'N1';
      const r = clasificar({ r1,r2,r3,r4,r5,r6,motivoN0,testExistente:test?'test':'',tocaRutaProtegida:protegida,queClaro:que,comoClaro:como });
      assert.equal(r.nivel,esperado);
      assert.equal(r.ejemplos,['N1','N2'].includes(esperado) && !como);
    }
  }
});
test('L-07 la clase A no dispara N2', () => assert.equal(clasificar({ ...f.entrada,r6:'A' }).nivel,'N1'));
test('L-09 conserva las vallas interiores', () => {
  const t = 'Antes\n```js\nconst x = 1;\n```\nDespués';
  assert.equal(limpiarRespuesta(t),t);
  const dos = '```markdown\nUno\n```\n\n```markdown\nDos\n```';
  assert.equal(limpiarRespuesta(dos),dos);
  assert.equal(limpiarRespuesta('```\n```'),'');
});
test('L-19 calcula diferencias de vacío, igualdad y espacios', () => {
  assert.deepEqual(diff('','a'),[{ op:'+',texto:'a' }]);
  assert.deepEqual(diff('a',''),[{ op:'-',texto:'a' }]);
  assert.deepEqual(diff('x','x'),[{ op:'=',texto:'x' }]);
  assert.deepEqual(diff('x','x '),[{ op:'-',texto:'x' },{ op:'+',texto:'x ' }]);
});
test('L-20 normaliza el slug y resuelve colisiones', () => {
  assert.equal(slug('Dado ñandú, cuando…'),'dado_nandu_cuando');
  assert.equal(slug('una palabra muy larga '.repeat(9)),'una_palabra_muy_larga_una_palabra_muy');
  const h = historia(f.entrada,{ tarjeta:doc('  - CA1 texto igual\n  - CA1 texto igual') });
  assert.deepEqual(criteriosHistoria(h).map(c => c.test),['test_lea1_ca1_texto_igual','test_lea1_ca1_texto_igual_2']);
});
test('L-21 mantiene los criterios CA y E en el mismo orden', () => {
  const h = historia(n2,{ tarjeta:doc(f.tarjeta('N2')),'spec-delta':doc(f.delta) });
  assert.deepEqual(construirMatriz([h]).filas.map(f => f.criterio),['CA1','CA2','E1']);
});
test('L-31 preserva CRLF, tabuladores y emoji de las instrucciones', () => {
  const instrucciones = f.instrucciones.replaceAll('\n','\r\n')+'\r\n\t🟢';
  const p = { ...proyecto,documentos:{ instrucciones:doc(instrucciones) } };
  const archivos = construirArchivos(p,[completa()]);
  assert.equal(archivos['CLAUDE.md'],instrucciones+'\n');
  assert.equal(archivos['AGENTS.md'],archivos['CLAUDE.md']);
  assert.ok(archivos['iris/LEA-1.md'].endsWith(instrucciones.replace('\r\n## Invariantes','\r\n### Invariantes')));
});
test('L-32 admite hasta 99 criterios y concatena los multilínea', () => {
  assert.equal(validarCatalogo(f.catalogo(99),ctx).valido,true);
  assert.equal(validarCatalogo(f.catalogo(100),ctx).valido,false);
  const t = f.catalogo(1).replace('mostrar su detalle.','mostrar\n  su detalle y la información asociada al aviso.');
  assert.equal(validarCatalogo(t,ctx).valido,true);
  const [c] = criteriosHistoria(historia(f.entrada,{ catalogo:doc(t) }));
  assert.match(c.texto,/mostrar su detalle/u);
  assert.ok(c.test.slice('test_lea1_c01_'.length).length <= 40);
});
test('L-33 cita la intención y mantiene Notas como última sección', () => {
  const h = { ...completa(),titulo:'Aviso\n## Notas',intencion:'Primera\n## Notas\n```' };
  const texto = construirDocumentoIris(proyecto,h);
  assert.match(texto,/^> Primera\n> ## Notas\n> ```$/mu);
  assert.equal([...texto.matchAll(/^## Notas$/gmu)].length,1);
});
