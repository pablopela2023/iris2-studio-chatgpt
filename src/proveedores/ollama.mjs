export function ollama({ modelo, sistema, usuario }) {
  return {
    ruta: '/api/chat', cabeceras: {},
    cuerpo: { model: modelo, messages: [{ role: 'system', content: sistema }, { role: 'user', content: usuario }], stream: false },
    leer: datos => datos.message.content
  };
}
