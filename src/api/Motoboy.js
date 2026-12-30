// src/api/Motoboy.js
import api from "./Api";

// Configuração + zonas + coordenadas do estabelecimento
export const getConfigMotoboy = () => api.get("/motoboy/config");
export const salvarConfigMotoboy = (dados) => api.put("/motoboy/config", dados);

// Zonas
export const criarZona = (zona) => api.post("/motoboy/zonas", zona);
export const atualizarZona = (id, zona) => api.put(`/motoboy/zonas/${id}`, zona);
export const excluirZona = (id) => api.delete(`/motoboy/zonas/${id}`);

// Público (cardápio digital)
export const calcularFrete = (slug, lat, lng) =>
  api.get(`/cardapio_digital/${slug}/frete`, { params: { lat, lng } });

// Sugestões de endereço (autocomplete)
export const buscarEndereco = (q, lat, lng) =>
  api.get("/geocode/buscar", { params: { q, lat, lng } });

// Módulo exclusivo do Motoboy logado
export const getMeuPerfilMotoboy = () => api.get("/motoboy/meu-perfil");
export const alterarStatusMotoboy = (status_trabalho) =>
  api.patch("/motoboy/status", { status_trabalho });
// tipo_chave é opcional: CPF | CELULAR | EMAIL | ALEATORIA (resolve a ambiguidade CPF x celular de 11 dígitos)
export const atualizarChavePixMotoboy = (chave_pix, tipo_chave) =>
  api.patch("/motoboy/chave-pix", { chave_pix, tipo_chave });
export const getMeusRepassesMotoboy = () => api.get("/motoboy/meus-repasses");

// NOVAS ROTAS — Entregas & Mapa
export const getMinhasEntregasMotoboy = (filtro = "turno") =>
  api.get("/motoboy/minhas-entregas", { params: { filtro } });
export const getRotaMapaMotoboy = () => api.get("/motoboy/rota-mapa");

// Motoboy dá baixa na própria entrega (payload opcional salva o local do cliente)
export const finalizarEntregaMotoboy = (id_pedido, payload = {}) =>
  api.patch(`/motoboy/entregas/${id_pedido}/finalizar`, payload);

export default {
  getConfigMotoboy,
  salvarConfigMotoboy,
  criarZona,
  atualizarZona,
  excluirZona,
  calcularFrete,
  buscarEndereco,
  getMeuPerfilMotoboy,
  alterarStatusMotoboy,
  atualizarChavePixMotoboy,
  getMeusRepassesMotoboy,
  getMinhasEntregasMotoboy,
  getRotaMapaMotoboy,
  finalizarEntregaMotoboy,
};