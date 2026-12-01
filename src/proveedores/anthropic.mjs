export function anthropic({ modelo, clave, sistema, usuario, maxTokens }) {
  return {
    ruta: '/v1/messages',
    cabeceras: { 'anthropic-version': '2023-06-01', ...(clave && { 'x-api-key': clave }) },
    cuerpo: { model: modelo, system: sistema, messages: [{ role: 'user', content: usuario }], max_tokens: maxTokens },
    leer: datos => concatenarTexto(datos.content)
  };
}
export function concatenarTexto(partes) {
  if (!Array.isArray(partes) || !partes.length || partes.some(p => typeof p?.text !== 'string')) throw new Error('Partes de texto no válidas');
  return partes.map(p => p.text).join('');
}
