import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile,readdir } from 'node:fs/promises';
import { entorno } from './ayudantes/iris.mjs';

const leer = ruta => readFile(new URL('../'+ruta,import.meta.url),'utf8');
const documento = {
  createElement(tipo) {
    return { tipo,hijos:[],textContent:'',append(...hijos) { this.hijos.push(...hijos); } };
  }
};
async function importarInterfaz() {
  const js = (await leer('public/app.js')).replaceAll("'/core/", "'" + new URL('../src/core/',import.meta.url).href);
  return import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
}
test('T-CA-67 sirve la SPA española, los anclajes y el clasificador ES',async t => {
  const x = await entorno(t);
  const html = await x.ok('/');
  assert.match(html,/<html lang="es">/u);
  assert.match(html,/<script type="module" src="\/app\.js">/u);
  for (const vista of ['acceso','proyectos','proyecto','historia','proveedores','trabajos']) assert.ok(html.includes('id="'+vista+'"'));
  const core = await x.req('/core/clasificador.mjs');
  assert.equal(core.status,200);
  assert.match(core.headers.get('content-type'),/^text\/javascript/u);
});
test('T-CA-68 usa los validadores compartidos y anuncia los recuentos en vivo',async () => {
  const [html,js] = await Promise.all([leer('public/index.html'),leer('public/app.js')]);
  assert.match(js,/import \{ validar \} from '\/core\/validadores\.mjs'/u);
  assert.match(html,/aria-live="polite"/u);
  assert.match(js,/addEventListener\('input',actualizar\)/u);
  for (const etiqueta of ['/15 líneas','/199 líneas','/600 palabras']) assert.ok(js.includes(etiqueta));
});
test('T-CA-69 renderiza adiciones y retiradas con botones sin persistir',async () => {
  const { renderizarDiff } = await importarInterfaz();
  const resultado = renderizarDiff([{ op:'+',texto:'<b>nuevo</b>' },{ op:'-',texto:'viejo' }],documento);
  const [diff,aceptar,rechazar] = resultado.hijos;
  assert.deepEqual(diff.hijos.map(l => l.textContent),['+ <b>nuevo</b>','− viejo']);
  assert.deepEqual([aceptar.textContent,rechazar.textContent],['Aceptar','Rechazar']);
  assert.equal(aceptar.type,'button');
  assert.equal(rechazar.type,'button');
});
test('T-CA-70 evita HTML dinámico y asocia etiquetas a controles',async () => {
  const prohibido = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\s*\(|new Function)\b/u;
  for (const carpeta of ['public','src/core']) {
    const archivos = await readdir(new URL('../'+carpeta+'/',import.meta.url),{ recursive:true });
    for (const archivo of archivos.filter(a => /\.m?js$/u.test(a))) assert.doesNotMatch(await leer(carpeta+'/'+archivo),prohibido);
  }
  const html = await leer('public/index.html');
  for (const [control] of html.matchAll(/<(?:input|select|textarea)\b[^>]*>/gu)) {
    const id = control.match(/\bid="([^"]+)"/u)?.[1];
    assert.ok(id && html.includes('for="'+id+'"'));
  }
  assert.match(await leer('public/app.js'),/etiqueta\.htmlFor = control\.id/u);
});
test('T-CA-80 presenta vista previa literal y descarga, copia y selección de agente',async () => {
  const { vistaDocumentoIris } = await importarInterfaz();
  const ruta = '/proyectos/leasba/historias/LEA-1';
  const panel = vistaDocumentoIris('LEA-1',ruta,'## Notas\n<img src=x>',documento);
  const [,descarga,previa] = panel.hijos;
  assert.equal(descarga.download,'LEA-1.md');
  assert.equal(descarga.href,'/api'+ruta+'/iris.md');
  assert.equal(previa.textContent,'## Notas\n<img src=x>');
  const js = await leer('public/app.js');
  assert.match(js,/\['claude','Claude Code'\],\['codex','Codex \(ChatGPT\)'\]/u);
  for (const nombre of ['Copiar','Probar en seco','Lanzar']) assert.ok(js.includes("'"+nombre+"'"));
});
