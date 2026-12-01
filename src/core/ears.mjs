const palabra = /[\p{L}\p{N}]/u;
const empieza = [
  ['CUANDO ', 'Evento'],
  ['MIENTRAS ', 'Estado'],
  ['DONDE ', 'Opcional'],
  ['SI ', 'No deseado']
];
const modal = /\bEL SISTEMA (?:NO )?DEBE\b/u;
const separar = (texto, palabra) => texto.split(new RegExp(`,?\\s+${palabra} `, 'u'));
const finalValido = texto => /\s$/u.test(texto) && palabra.test(texto);

function validarPrefijo(prefijo) {
  if (!prefijo) return { valido: true, patron: 'Ubicuo' };
  const identificado = empieza.find(([inicio]) => prefijo.startsWith(inicio));
  if (!identificado) {
    const aproximado = empieza.find(([inicio]) => prefijo.toUpperCase().startsWith(inicio));
    return { valido: false, patron: aproximado?.[1] ?? 'Ubicuo' };
  }
  const [inicio, patron] = identificado;
  const condicion = prefijo.slice(inicio.length);
  if (patron === 'Estado') {
    const partes = separar(condicion, 'CUANDO');
    if (partes.length > 1) return {
      valido: partes.length === 2 && palabra.test(partes[0]) && finalValido(partes[1]), patron: 'Complejo'
    };
  }
  if (patron === 'No deseado') {
    const partes = separar(condicion, 'ENTONCES');
    return { valido: partes.length === 2 && palabra.test(partes[0]) && partes[1] === '', patron };
  }
  return { valido: finalValido(condicion), patron };
}

export function validarEars(texto) {
  const partes = texto.trim().split(modal);
  const { valido, patron } = validarPrefijo(partes[0]);
  const respuesta = partes[1] ?? '';
  return { valido: valido && partes.length === 2 && /^\s/u.test(respuesta) && palabra.test(respuesta), patron };
}
