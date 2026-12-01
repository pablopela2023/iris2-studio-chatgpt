import { concatenarTexto } from './anthropic.mjs';
export function gemini({ modelo, clave, sistema, usuario }) {
  return {
    ruta: '/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent',
    cabeceras: clave ? { 'x-goog-api-key': clave } : {},
    cuerpo: { systemInstruction: { parts: [{ text: sistema }] }, contents: [{ role: 'user', parts: [{ text: usuario }] }] },
    leer: datos => concatenarTexto(datos.candidates[0].content.parts)
  };
}
