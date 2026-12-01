import { criteriosHistoria } from './criterios.mjs';
import { actual } from './normalizar.mjs';
export function ultimoResultado(historia, test) {
  return historia.evidencias.findLast(e => Object.hasOwn(e.resultados ?? {}, test))?.resultados[test];
}
export function construirEvidencia(historia) {
  const e = historia.evidencias.at(-1);
  const nivel = historia.clasificacion?.nivel ?? 'sin clasificar';
  const spec = actual(historia.documentos['spec-delta']);
  const referencia = nivel === 'N0' ? 'Nota N0' : spec ? `Spec Delta: specs/${historia.id}.md v${spec.n}` : 'Spec Delta: —';
  const pruebas = criteriosHistoria(historia).map(({ local, test }) => {
    const simbolo = { ok: '✅', fallo: '❌' }[ultimoResultado(historia, test)] ?? '⏳';
    return `${local} → ${test} ${simbolo}`;
  }).join(' · ');
  return [
    `Historia: ${historia.id} (${nivel}) · ${referencia}`,
    'Criterios → tests: ' + (pruebas || '—'),
    'Invariantes tocados: ' + (e.invariantes?.join(', ') || 'ninguno'),
    'Datos personales: ' + (e.datosPersonales ? 'sí → revisión RGPD' : 'no'),
    `Agente: ${e.agente} · Autor: ${e.autor} · Revisor humano (≠ autor): ${e.aprobador}`,
    `Commit: ${e.commit} · PR: ${e.pr} · CI: ${e.ciRun || '—'} · Release: ${e.release || '—'}`
  ].join('\n');
}
