const palabra = '[^,]*[\\p{L}\\p{N}][^,]*?';
const coma = ',?\\s+';
const patrones = [
  ['Ubicuo', /^$/u],
  ['Complejo', new RegExp(`^MIENTRAS ${palabra}${coma}CUANDO ${palabra},? $`, 'u')],
  ['No deseado', new RegExp(`^SI ${palabra}${coma}ENTONCES $`, 'u')],
  ...[['CUANDO', 'Evento'], ['MIENTRAS', 'Estado'], ['DONDE', 'Opcional']].map(([inicio, nombre]) =>
    [nombre, new RegExp(`^${inicio} ${palabra},? $`, 'u')])
];

export function validarEars(texto) {
  const partes = texto.trim().split(/\bEL SISTEMA (?:NO )?DEBE\b/u);
  const coincidencia = patrones.find(([, patron]) => patron.test(partes[0]));
  const cercano = { CUANDO: 'Evento', MIENTRAS: 'Estado', DONDE: 'Opcional', SI: 'No deseado' };
  return {
    valido: partes.length === 2 && !!coincidencia && /^\s+[\s\S]*[\p{L}\p{N}]/u.test(partes[1]),
    patron: coincidencia?.[0] ?? cercano[texto.trim().split(/\s/u)[0].toUpperCase()] ?? 'Ubicuo'
  };
}
