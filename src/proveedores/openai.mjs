export function openai({ modelo, clave, sistema, usuario, maxTokens }) {
  return {
    ruta: '/chat/completions',
    cabeceras: clave ? { Authorization: 'Bearer ' + clave } : {},
    cuerpo: { model: modelo, messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }], max_tokens: maxTokens, temperature: 0.2 },
    leer: datos => datos.choices[0].message.content
  };
}
