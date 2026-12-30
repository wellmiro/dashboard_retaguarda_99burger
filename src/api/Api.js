import axios from "axios";

const api = axios.create({
  baseURL: "https://api-99burger.onrender.com",
  headers: {
    "Content-Type": "application/json",
    "Accept": "application/json"
  }
});

// --- INTERCEPTOR: Injeta o Token do LocalStorage em cada requisição ---
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("token"); 
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// --- INTERCEPTOR DE RESPOSTA: Captura erro 401 e 403 (Token inválido/expirado) ---
api.interceptors.response.use(
  (response) => response, 
  (error) => {
    // Se a API retornar 401 ou 403 (Forbidden), limpa tudo e manda pro login
    if (error.response && (error.response.status === 401 || error.response.status === 403)) {
      localStorage.clear();
      window.location.href = "/login"; 
    }
    return Promise.reject(error);
  }
);

// --- CATEGORIAS ---
export const getCategorias = () => api.get("/categorias");
export const postCategoria = (data) => api.post("/categorias", data);
export const putCategoria = (id, data) => api.put(`/categorias/${id}`, data);
export const deleteCategoria = (id) => api.delete(`/categorias/${id}`);

// --- PRODUTOS ---
export const getProdutos = () => api.get("/produtos");
export const createProduto = (data) => api.post("/produtos", data);
export const updateProduto = (id, data) => api.put(`/produtos/${id}`, data);
export const deleteProduto = (id) => api.delete(`/produtos/${id}`);

// --- OPÇÕES E CARDÁPIO ---
export const createOpcaoProduto = (data) => api.post("/produtos/opcoes", data);
export const deleteOpcaoProduto = (id) => api.delete(`/produtos/opcoes/${id}`);
export const getOpcoesProduto = (id_prod) => api.get(`/produtos/cardapio/opcoes/${id_prod}`);

// --- PEDIDOS ---
export const getPedidos = () => api.get("/pedidos");
export const addPedido = (data) => api.post("/pedidos", data);
export const updatePedido = (id, data) => api.put(`/pedidos/${id}`, data);
export const deletePedido = (id) => api.delete(`/pedidos/${id}`);

// --- USUÁRIOS E AUTH ---
export const loginUsuario = (email, senha) => api.post("/login", { email, senha });
export const getUsuario = (id) => api.get(`/usuarios/${id}`);

// --- DASHBOARD ---
export const getDashboard = () => api.get("/dashboard");
export const getEstabelecimentoDashboard = () => api.get("/dashboard/estabelecimento"); 

export const buscarAvaliacoesDashboard = () => api.get("/dashboard/avaliacoes");

// --- FICHA TÉCNICA (ADICIONADO) ---
export const getFichaTecnica = (idProduto) => api.get(`/produtos/${idProduto}/ficha`);
export const createFichaTecnicaItem = (idProduto, data) => api.post(`/produtos/${idProduto}/ficha`, data);
export const updateFichaTecnicaItem = (idFicha, data) => api.put(`/produtos/ficha/${idFicha}`, data);
export const deleteFichaTecnicaItem = (idFicha) => api.delete(`/produtos/ficha/${idFicha}`);

// --- INSUMOS (ADICIONADO) ---
export const getInsumos = () => api.get("/insumos");

// --- HORÁRIOS DA SEMANA DO ESTABELECIMENTO ---
export const getHorariosEstabelecimento = () => api.get("/dashboard/estabelecimento");
export const salvarHorariosEstabelecimento = (horarios) => api.put("/dashboard/estabelecimento/horarios", { horarios });

// --- REPASSE AO MOTOBOY (PAGAMENTO 100% AUTOMÁTICO: cobrança Pix do Mercado Pago + webhook) ---
// Todos os repasses PENDENTE_PAGAMENTO da loja (um por motoboy/turno), cada um com o QR Code / Copia e Cola
// da cobrança oficial do Mercado Pago. A tela lista todos e o dono escolhe qual pagar.
// params (opcional): { id_motorista } caso o servidor aceite filtrar.
export const getRepassesPendentes = (params = {}) => api.get("/motoboys/repasses-pendentes", { params });
// Polling do repasse ABERTO na tela (a cada 3 s): { status, pagamento_confirmado, repasse_concluido, mp_payment_id, expirado, ... }
export const getStatusRepasseMotoboy = (id) => api.get(`/motoboys/repasses/${id}/status`);
// Aceita filtros: { mes: "2026-12" } ou { data_inicio, data_fim }, { id_motorista }, { limite }
export const getRepassesPagos = (params = {}) => api.get("/motoboys/repasses-pagos", { params });
// Situação da chave Pix de cada motoboy + entregas ainda sem repasse (alerta do módulo financeiro)
export const getMotoboysPixStatus = () => api.get("/motoboys/pix-status");
// Gera o repasse do turno na hora (loja do usuário logado; ignora janela de horário) e a cobrança Pix dele.
// Usado pelo botão "Gerar repasse do turno" quando há entregas abertas sem repasse.
export const processarRepassesAgora = () => api.post("/motoboys/processar-repasses", {});
// Loja fechada + turno sem pedido aberto + pagamento pendente? (mesma checagem do botão do PDV Delphi)
export const getBotaoPagamentoMotoboy = () => api.get("/motoboys/botao-pagamento");

export default api;