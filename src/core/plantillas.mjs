import { actual, normalizarNombre } from './normalizar.mjs';
import { extraerLineas, tarjeta } from './criterios.mjs';

const unaLinea = texto => texto.replace(/\s+/gu, ' ').trim();

export function plantilla(tipo, proyecto, historia) {
  const id = historia?.id ?? 'IRIS-1';
  const nivel = historia?.clasificacion?.nivel ?? 'N1';
  const entrada = historia?.clasificacion?.entrada;
  const criterios = extraerLineas(actual(historia?.documentos?.tarjeta)?.contenido ?? '', tarjeta);
  const requisitos = Array.from({ length: criterios.length || 2 }, (_, indice) =>
    `  E${indice + 1} CUANDO se verifica CA${indice + 1}, EL SISTEMA DEBE cumplir el resultado esperado del criterio.`);
  const revisor = historia?.autor && normalizarNombre(historia.autor) === 'revision independiente' ? 'Revisor externo' : 'Revisión independiente';
  const disparadores = historia?.clasificacion?.disparadores.join(', ') || 'ninguno';
  switch (tipo) {
    case 'instrucciones': return [
      `# Proyecto ${unaLinea(proyecto.nombre)} — instrucciones para el agente de código (máx. 199 líneas)`,
      '## Contexto',
      '- Perfil normativo: ' + (proyecto.perfilNormativo.map(unaLinea).join(', ') || 'ninguno declarado'),
      '## Invariantes (no negociables)',
      '- INV-1 Nunca datos personales reales en logs, fixtures ni prompts.',
      '## Flujo IRIS 2',
      '- Antes de editar, lee iris/<HIST>.md (documento IRIS 2). Si no existe, para y pídelo.',
      '- N1/N2: modo plan y espera aprobación. N2: no edites sin specs/<HIST>.md aprobada.',
      '- Rutas protegidas: ' + (proyecto.rutasProtegidas.join(', ') || 'ninguna') + '.',
      '- Cada criterio CAn/En necesita un test con el ID en el nombre (tests/aceptacion/).',
      '- Incluye el ID de la historia en cada mensaje de commit.',
      '- Nunca marques una verificación como superada si el comando no pasó.',
      '## Comandos', '- Tests: <a completar>'
    ].join('\n');
    case 'tarjeta': return [
      `ID: ${id} · Nivel: ${nivel} · Disparadores: ${disparadores}`,
      'Para quién y por qué: ' + (historia ? unaLinea(historia.intencion).slice(0, 4000) : 'Persona que usa el producto'),
      'Resultado esperado: ' + (historia ? unaLinea(historia.titulo) : 'Resultado verificable'),
      'Debe seguir igual: El comportamiento existente cubierto por las pruebas.',
      'Fuera de alcance: Cambios ajenos a la intención.',
      'Criterios:',
      '  - CA1 Dado un caso válido, cuando se aplica el cambio, entonces se obtiene el resultado esperado.',
      '  - CA2 Dado un caso anterior, cuando se repite su prueba, entonces se conserva el comportamiento.',
      'Dudas abiertas: ninguna', 'Aprobado por:'
    ].join('\n');
    case 'nota-n0': return [
      'N0 · ' + id, 'Motivo N0: ' + (entrada?.motivoN0 ?? 'docs'),
      'Por qué no cambia el comportamiento: El ajuste conserva el comportamiento observable.',
      'Test que ya lo cubre: ' + (entrada?.testExistente.trim() || 'test_existente')
    ].join('\n');
    case 'spec-delta': return [
      `# Spec Delta ${id} v1`, 'Requisito o norma: ' + (proyecto.perfilNormativo.map(unaLinea).join(', ') || 'Requisito de la historia'),
      'Riesgo y control: Regresión → prueba de aceptación.',
      'Contratos y datos: Contrato actual → contrato de la historia.',
      'Decisión técnica: Mantener los invariantes.', 'Requisitos (EARS):',
      ...requisitos,
      'Vuelta atrás: Revertir el cambio.',
      'Segundo revisor: ' + (revisor)
    ].join('\n');
    case 'catalogo': return [
      '# Catálogo de criterios ' + id, '**Comportamiento**',
      `- ${id}.C01 CUANDO se aplique el cambio, EL SISTEMA DEBE cumplir el resultado esperado.`
    ].join('\n');
    default: return '';
  }
}
