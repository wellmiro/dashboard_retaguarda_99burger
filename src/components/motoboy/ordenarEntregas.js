// src/components/motoboy/ordenarEntregas.js
// Fila do motoboy: ativos primeiro; dentro de cada grupo, quem pediu primeiro vem antes.
const encerrado = (e) => (e.status === "F" || e.status === "C" ? 1 : 0);

export const porOrdemDeEntrada = (a, b) =>
  encerrado(a) - encerrado(b) ||
  String(a.dt_pedido || "").localeCompare(String(b.dt_pedido || "")) ||
  Number(a.id_pedido) - Number(b.id_pedido);