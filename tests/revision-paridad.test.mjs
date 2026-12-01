// Pruebas de refuerzo de la paridad final A/B (no renumeran la spec).
import test from 'node:test';
import assert from 'node:assert/strict';
import { entorno, proyecto, historia, p, h, instrucciones } from './ayudantes/iris.mjs';
import { construirDocumentoIris } from '../src/core/documento-iris.mjs';
import * as f from './ayudantes/iris.mjs';

const doc = contenido => ({ estado:'borrador',aprobacion:null,versiones:[{ n:1,contenido,sha256:'a'.repeat(64) }] });
const completa = () => ({ id:'LEA-1',titulo:'Aviso',intencion:'Mostrar',autor:'Luis',clasificacion:null,historialClasificacion:[],documentos:{},evidencias:[],planAprobado:null });
const enNotas = texto => {
  const md = construirDocumentoIris({ ...f.proyecto,creadoEn:'2026-12-01T00:00:00Z',perfilNormativo:[],rutasProtegidas:[],repo:null,documentos:{ instrucciones:doc(texto) } },completa());
  return md.split('\n## Notas\n')[1].split('\n\n').slice(1).join('\n\n');
};

test('R-P1 CA-74 final: # y ## bajan a ###, ### a ####, el nivel 6 se queda; vallas intactas',() => {
  const entrada = ['# T','## Uno','### Dos','###### Seis','```js','## codigo','```','~~~','## dentro','~~~','## Tres'].join('\n');
  assert.equal(enNotas(entrada),['### T','### Uno','#### Dos','###### Seis','```js','## codigo','```','~~~','## dentro','~~~','### Tres'].join('\n'));
  const md = construirDocumentoIris({ ...f.proyecto,creadoEn:'2026-12-01T00:00:00Z',perfilNormativo:[],rutasProtegidas:[],repo:null,documentos:{ instrucciones:doc(entrada) } },completa());
  const fuera = md.split('\n## Notas\n')[1].replace(/^(```|~~~)[\s\S]*?^\1$/gmu,'');
  assert.doesNotMatch(fuera,/^#{1,2} /mu);
  assert.equal(md.replace(/^(```|~~~)[\s\S]*?^\1$/gmu,'').match(/^## .*$/gmu).at(-1),'## Notas');
});

test('R-P2 cuerpos no-objeto y claves heredadas de Object.prototype se rechazan con 400, nunca 500',async t => {
  const x = await entorno(t);
  for (const cuerpo of ['null','[]','"x"','123','true']) {
    for (const [ruta,metodo] of [['/proveedores','POST'],['/proyectos','POST']]) {
      const r = await x.req(ruta,metodo,cuerpo,{ crudo:true });
      assert.equal(r.status,400,`${metodo} ${ruta} ${cuerpo} → ${r.status}`);
    }
  }
  for (const extra of ['constructor','toString','valueOf','hasOwnProperty','__proto__']) {
    const r = await x.req('/proyectos','POST',`{"id":"otro","nombre":"Otro","prefijo":"OTR","${extra}":"x"}`,{ crudo:true });
    assert.equal(r.status,400,extra);
  }
  assert.deepEqual((await x.req('/proyectos')).data,[]);
});

test('R-P3 un cuerpo JSON anidado cientos de miles de niveles se rechaza con 400, no con 500',async t => {
  const x = await entorno(t);
  const r = await x.req('/proyectos','POST','{"a":'+'['.repeat(100000)+']'.repeat(100000)+'}',{ crudo:true });
  assert.equal(r.status,400);
  assert.equal(r.data.error.codigo,'VALIDACION');
  assert.equal((await x.req('/proyectos','POST',proyecto)).status,201);
});
