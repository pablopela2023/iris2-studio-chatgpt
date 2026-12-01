export function reloj(inicio = Date.UTC(2026, 11, 1, 10)) {
  let fecha = inicio;
  return { ahora: () => fecha, avanzar: ms => { fecha += ms; } };
}
