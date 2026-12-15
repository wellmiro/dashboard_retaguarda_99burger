// src/components/motoboy/MotoboyRepasses.jsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FaSyncAlt, FaShareAlt, FaCopy, FaChevronDown,
  FaExclamationTriangle, FaWallet,
} from "react-icons/fa";
import {
  getMeuPerfilMotoboy,
  getMeusRepassesMotoboy,
  getMinhasEntregasMotoboy,
} from "../../api/Motoboy";
import api from "../../api/Api";
import "./Motoboy.css";
import "./MotoboyRepasses.css";

/* ------------------------------------------------------------------ */
/* Helpers gerais                                                      */
/* ------------------------------------------------------------------ */
const brl = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const cents = (v) => Math.round(Number(v || 0) * 100);
const pad = (n) => String(n).padStart(2, "0");

// "YYYY-MM-DD" ou "YYYY-MM-DD HH:MM:SS" (sem fuso) => Date local, sem deslocar o dia.
// Qualquer outro formato (ex.: ISO com Z) cai no new Date normal.
const toDate = (v) => {
  if (!v) return null;
  const s = String(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?: (\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
  const d = new Date(v);
  return isNaN(d) ? null : d;
};

const keyDe = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const dataBR = (v) => {
  const d = toDate(v);
  return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : "—";
};

const dataHoraBR = (v) => {
  const d = toDate(v);
  return d ? d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";
};

const horaBR = (v) => {
  const d = toDate(v);
  return d ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
};

const capitalizar = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const rotuloDia = (key) => {
  const d = toDate(key);
  if (!d) return "—";
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const diff = Math.round((hoje - d) / 86400000);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Ontem";
  const sem = d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "");
  return `${capitalizar(sem)}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
};

// periodo: "todos" | "1" | "7" | "30" (dias, contando hoje)
const dentroDoPeriodo = (key, periodo) => {
  if (periodo === "todos") return true;
  if (!key) return false;
  const limite = new Date();
  limite.setHours(0, 0, 0, 0);
  limite.setDate(limite.getDate() - (Number(periodo) - 1));
  return key >= keyDe(limite);
};

/* ------------------------------------------------------------------ */
/* Conta Mercado Pago (vem da integração, não é mais digitada)         */
/* ------------------------------------------------------------------ */
const lerStatusMp = (status, motorista) => {
  const id = status?.mp_user_id || motorista?.mp_user_id || "";
  const conectado = typeof status?.conectado === "boolean" ? status.conectado : Boolean(id);
  return { conectado, mp_user_id: id ? String(id) : "" };
};

/* ------------------------------------------------------------------ */
/* Status dos repasses                                                 */
/* ------------------------------------------------------------------ */
const STATUS = {
  PAGO: { rotulo: "Pago", classe: "pago", grupo: "pagos" },
  PENDENTE_PAGAMENTO: {
    rotulo: "Aguardando", classe: "pendente", grupo: "abertos",
    ajuda: "O estabelecimento vai pagar via Pix e o valor cai na sua conta Mercado Pago. Quando pagar, o status muda para Pago.",
  },
  PROCESSANDO: {
    rotulo: "Processando", classe: "processando", grupo: "abertos",
    ajuda: "O pagamento está sendo enviado para a sua conta Mercado Pago.",
  },
  ERRO: {
    rotulo: "Erro", classe: "erro", grupo: "problemas",
    ajuda: "Não foi possível fazer este pagamento. Se continuar assim, fale com o estabelecimento.",
  },
  SEM_CHAVE_PIX: {
    rotulo: "Sem conta MP", classe: "erro", grupo: "problemas",
    ajuda: "Não havia conta Mercado Pago conectada no fechamento. Conecte a sua em Integrações para as entregas entrarem no próximo fechamento.",
  },
};

const statusDe = (s) => STATUS[s] || { rotulo: s || "—", classe: "", grupo: "abertos" };

const FILTROS_STATUS = [
  { id: "todos", rotulo: "Todos" },
  { id: "pagos", rotulo: "Pagos" },
  { id: "abertos", rotulo: "A receber" },
];

const PERIODOS_REP = [
  { id: "7", rotulo: "7 dias" },
  { id: "30", rotulo: "30 dias" },
  { id: "todos", rotulo: "Tudo" },
];

const PERIODOS_ENT = [
  { id: "1", rotulo: "Hoje" },
  { id: "7", rotulo: "7 dias" },
  { id: "30", rotulo: "30 dias" },
  { id: "todos", rotulo: "Tudo" },
];

const diaDoRepasse = (r) => {
  if (r.data_turno) return String(r.data_turno).slice(0, 10);
  const d = toDate(r.criado_em);
  return d ? keyDe(d) : "";
};

const montarResumo = (r, loja) => {
  const st = statusDe(r.status);
  const linhas = [
    `Resumo do fechamento #${r.id_repasse}`,
    loja ? `Estabelecimento: ${loja}` : null,
    `Turno: ${dataBR(diaDoRepasse(r))}`,
    `Entregas: ${r.qtd_entregas}`,
    `Taxas de entrega (bruto): ${brl(r.valor_bruto)}`,
    `Desconto: - ${brl(r.valor_desconto)}`,
    `Líquido: ${brl(r.valor_liquido)}`,
    `Status: ${st.rotulo}${r.pago_em ? ` em ${dataHoraBR(r.pago_em)}` : ""}`,
  ];
  return linhas.filter(Boolean).join("\n");
};

/* ------------------------------------------------------------------ */
/* Componente                                                          */
/* ------------------------------------------------------------------ */
export default function MotoboyRepasses() {
  const navigate = useNavigate();
  const [perfil, setPerfil] = useState(null);
  const [mp, setMp] = useState({ conectado: false, mp_user_id: "" });
  const [repasses, setRepasses] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState("");
  const [atualizadoEm, setAtualizadoEm] = useState(null);

  // abas e filtros
  const [aba, setAba] = useState("fechamentos");
  const [filtroStatus, setFiltroStatus] = useState("todos");
  const [periodoRep, setPeriodoRep] = useState("todos");
  const [abertos, setAbertos] = useState(() => new Set());

  // histórico de entregas
  const [entregasHist, setEntregasHist] = useState([]);
  const [carregandoEnt, setCarregandoEnt] = useState(false);
  const [erroEnt, setErroEnt] = useState("");
  const [periodoEnt, setPeriodoEnt] = useState("7");

  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const abaRef = useRef(aba);
  const entregasPedidas = useRef(false);

  useEffect(() => { abaRef.current = aba; }, [aba]);

  const mostrarToast = useCallback((tipo, texto) => {
    clearTimeout(toastTimer.current);
    setToast({ tipo, texto });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  /* ---------------- carga de dados ---------------- */
  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setAtualizando(true);
    try {
      const [resPerfil, resLista, resMp] = await Promise.all([
        getMeuPerfilMotoboy(),
        getMeusRepassesMotoboy(),
        api.get("/motoboy/integracoes/mercadopago/status").catch(() => null), // a conta MP é um extra: não pode travar a tela
      ]);
      const d = resPerfil.data || {};
      setPerfil(d);
      setMp(lerStatusMp(resMp?.data, d.motorista));
      // Fechamentos com erro/sem chave não aparecem: só pagos e a receber
      const lista = Array.isArray(resLista.data) ? resLista.data : [];
      setRepasses(lista.filter((r) => statusDe(r.status).grupo !== "problemas"));
      setErro("");
      setAtualizadoEm(new Date());
    } catch (e) {
      if (!silencioso) setErro(e.response?.data?.error || "Não foi possível carregar seus repasses.");
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, []);

  const carregarEntregas = useCallback(async (silencioso = false) => {
    if (!silencioso) setCarregandoEnt(true);
    try {
      const res = await getMinhasEntregasMotoboy("historico");
      const lista = res?.data?.entregas || (Array.isArray(res?.data) ? res.data : []);
      setEntregasHist(lista);
      setErroEnt("");
    } catch (e) {
      if (!silencioso) setErroEnt(e.response?.data?.error || "Não foi possível carregar suas entregas.");
    } finally {
      setCarregandoEnt(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    const refresh = () => {
      carregar(true);
      if (abaRef.current === "entregas" && entregasPedidas.current) carregarEntregas(true);
    };
    const timer = setInterval(refresh, 60000);
    const aoVoltar = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearInterval(timer);
      clearTimeout(toastTimer.current);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [carregar, carregarEntregas]);

  // histórico de entregas só é buscado quando a aba é aberta pela primeira vez
  useEffect(() => {
    if (aba === "entregas" && !entregasPedidas.current) {
      entregasPedidas.current = true;
      carregarEntregas();
    }
  }, [aba, carregarEntregas]);

  const atualizarTudo = async () => {
    await Promise.all([carregar(), entregasPedidas.current ? carregarEntregas(true) : null]);
  };

  /* ---------------- valores derivados ---------------- */
  const pctNum = Number(perfil?.turno?.desconto_percentual);
  const descontoPct = Number.isFinite(pctNum) ? pctNum : 2;
  const nomeLoja = perfil?.estabelecimento?.nome || "";

  const somaStatus = useCallback(
    (lista) => repasses.filter((r) => lista.includes(r.status)).reduce((a, r) => a + cents(r.valor_liquido), 0),
    [repasses]
  );

  const resumo = useMemo(() => {
    const pagos = repasses.filter((r) => r.status === "PAGO");
    const recebido = pagos.reduce((a, r) => a + cents(r.valor_liquido), 0);
    const entregasPagas = pagos.reduce((a, r) => a + Number(r.qtd_entregas || 0), 0);
    const problemas = repasses.filter((r) => statusDe(r.status).grupo === "problemas").length;
    return {
      recebido,
      entregasPagas,
      media: entregasPagas > 0 ? Math.round(recebido / entregasPagas) : 0,
      // Só o que realmente está a caminho. Fechamentos com erro / sem chave liberam as
      // entregas de volta para o próximo fechamento, então não entram aqui (evita contar duas vezes).
      aguardando: somaStatus(["PENDENTE_PAGAMENTO", "PROCESSANDO"]),
      problemas,
    };
  }, [repasses, somaStatus]);

  // Entregas concluídas do turno que ainda não entraram em nenhum fechamento
  const aFechar = useMemo(() => {
    const lista = perfil?.entregas || perfil?.pedidos || [];
    const ok = lista.filter((e) => e.status === "F" && !e.repassado);
    const bruto = ok.reduce((a, e) => a + cents(e.vl_entrega), 0);
    const desc = Math.round((bruto * descontoPct) / 100);
    return { qtd: ok.length, liquido: bruto - desc };
  }, [perfil, descontoPct]);

  const contagemStatus = useMemo(() => {
    const base = { todos: repasses.length, pagos: 0, abertos: 0, problemas: 0 };
    repasses.forEach((r) => { base[statusDe(r.status).grupo] += 1; });
    return base;
  }, [repasses]);

  const repassesFiltrados = useMemo(
    () => repasses.filter((r) => {
      const okStatus = filtroStatus === "todos" || statusDe(r.status).grupo === filtroStatus;
      return okStatus && dentroDoPeriodo(diaDoRepasse(r), periodoRep);
    }),
    [repasses, filtroStatus, periodoRep]
  );

  const totalFiltrado = useMemo(
    () => repassesFiltrados.reduce((a, r) => a + cents(r.valor_liquido), 0),
    [repassesFiltrados]
  );

  const entregasFiltradas = useMemo(
    () => entregasHist.filter(
      (e) => e.status === "F" && dentroDoPeriodo(String(e.dt_pedido || "").slice(0, 10), periodoEnt)
    ),
    [entregasHist, periodoEnt]
  );

  const gruposEntregas = useMemo(() => {
    const mapa = new Map();
    entregasFiltradas.forEach((e) => {
      const k = String(e.dt_pedido || "").slice(0, 10);
      if (!mapa.has(k)) mapa.set(k, []);
      mapa.get(k).push(e);
    });
    return [...mapa.entries()].map(([dia, itens]) => {
      const bruto = itens.reduce((a, e) => a + cents(e.vl_entrega), 0);
      return { dia, itens, bruto, liquido: bruto - Math.round((bruto * descontoPct) / 100) };
    });
  }, [entregasFiltradas, descontoPct]);

  const totaisEntregas = useMemo(() => {
    const bruto = gruposEntregas.reduce((a, g) => a + g.bruto, 0);
    const liquido = gruposEntregas.reduce((a, g) => a + g.liquido, 0);
    return { qtd: entregasFiltradas.length, bruto, liquido };
  }, [gruposEntregas, entregasFiltradas]);

  /* ---------------- ações: fechamentos ---------------- */
  const alternarAberto = (id) => {
    setAbertos((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  };

  const podeCompartilhar = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const compartilharResumo = async (r) => {
    const texto = montarResumo(r, nomeLoja);
    try {
      if (podeCompartilhar) {
        await navigator.share({ title: `Fechamento ${dataBR(diaDoRepasse(r))}`, text: texto });
        return;
      }
      await navigator.clipboard.writeText(texto);
      mostrarToast("ok", "Resumo copiado.");
    } catch (e) {
      if (e && e.name === "AbortError") return;
      mostrarToast("erro", "Não foi possível compartilhar o resumo.");
    }
  };


  /* ---------------- render ---------------- */
  if (carregando) {
    return (
      <div className="mb-page mbr">
        <div className="mb-wrap" aria-busy="true" aria-live="polite">
          <div className="mbr-skel hero" />
          <div className="mbr-skel stats" />
          <div className="mbr-skel linha" />
          <div className="mbr-skel linha" />
        </div>
      </div>
    );
  }

  if (!perfil) {
    return (
      <div className="mb-page mbr">
        <div className="mb-wrap">
          <div className="mb-erro-box">{erro || "Não foi possível carregar seus repasses."}</div>
          <button type="button" className="mb-btn primario" onClick={() => carregar()}>Tentar de novo</button>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-page mbr">
      <div className="mb-wrap">
        <header className="mbr-head">
          <div>
            <h1>Meus repasses e Pix</h1>
            <p className="mbr-sub">Seus pagamentos, sua conta Mercado Pago e seus ganhos.</p>
          </div>
          <button
            type="button"
            className={`mbr-icon-btn ${atualizando ? "girando" : ""}`}
            onClick={atualizarTudo}
            disabled={atualizando}
            aria-label="Atualizar"
          >
            <FaSyncAlt />
          </button>
        </header>

        {erro && <div className="mb-erro-box">{erro}</div>}

        {!mp.conectado && (
          <div className="mbr-alert warn" role="alert">
            <FaExclamationTriangle aria-hidden="true" />
            <span>Você ainda não conectou sua conta Mercado Pago. Sem ela não dá para pagar seus repasses.</span>
            <button type="button" onClick={() => navigate("/motoboy-integracoes")}>Conectar agora</button>
          </div>
        )}

        {/* Resumo */}
        <section className="mbr-hero" aria-label="Resumo de ganhos">
          <span className="rotulo"><FaWallet aria-hidden="true" /> A receber</span>
          <span className="valor mbr-num">{brl(resumo.aguardando / 100)}</span>
          <span className="nota">
            {resumo.aguardando > 0
              ? "Fechamentos já gerados, esperando o pagamento."
              : "Nenhum pagamento pendente no momento."}
          </span>
          {aFechar.qtd > 0 && (
            <div className="mbr-hero-turno">
              <span>
                Turno atual, ainda sem fechamento ({aFechar.qtd} {aFechar.qtd === 1 ? "entrega" : "entregas"})
              </span>
              <b className="mbr-num">{brl(aFechar.liquido / 100)}</b>
            </div>
          )}
        </section>

        <section className="mbr-stats" aria-label="Números dos fechamentos pagos">
          <div className="mbr-stat">
            <span className="rotulo">Já recebido</span>
            <span className="valor mbr-num">{brl(resumo.recebido / 100)}</span>
            <span className="nota">nos últimos 30 fechamentos</span>
          </div>
          <div className="mbr-stat">
            <span className="rotulo">Entregas pagas</span>
            <span className="valor mbr-num">{resumo.entregasPagas}</span>
            <span className="nota">nesse mesmo período</span>
          </div>
          <div className="mbr-stat">
            <span className="rotulo">Média por entrega</span>
            <span className="valor mbr-num">{brl(resumo.media / 100)}</span>
            <span className="nota">já descontada a taxa</span>
          </div>
        </section>

        {/* Conta Mercado Pago (fixa: vem da integração) */}
        <section className="mb-card mbr-pix" aria-labelledby="mbr-pix-titulo">
          <div className="mbr-pix-topo">
            <span className="mbr-pix-icone"><FaWallet aria-hidden="true" /></span>
            <div>
              <h2 id="mbr-pix-titulo">Conta Mercado Pago</h2>
              <small>É nela que você recebe o fechamento do turno.</small>
            </div>
          </div>

          {mp.conectado ? (
            <>
              <div className="mbr-pix-valor">
                <span className="mbr-tag">Conectada</span>
                <span className="mbr-chave mbr-num">
                  {mp.mp_user_id ? `Conta ${mp.mp_user_id}` : "Conta vinculada"}
                </span>
              </div>
              <small className="mbr-dica">Para trocar de conta ou desconectar, use a tela de Integrações.</small>
            </>
          ) : (
            <>
              <div className="mbr-pix-valor vazio">Nenhuma conta Mercado Pago conectada</div>
              <div className="mb-linha-botoes">
                <button type="button" className="mb-btn primario" onClick={() => navigate("/motoboy-integracoes")}>
                  Conectar Mercado Pago
                </button>
              </div>
            </>
          )}
        </section>

        {/* Abas */}
        <div className="mb-abas" role="tablist" aria-label="Seções">
          <button
            type="button"
            role="tab"
            aria-selected={aba === "fechamentos"}
            className={aba === "fechamentos" ? "ativo" : ""}
            onClick={() => setAba("fechamentos")}
          >
            Fechamentos
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={aba === "entregas"}
            className={aba === "entregas" ? "ativo" : ""}
            onClick={() => setAba("entregas")}
          >
            Ganhos por entrega
          </button>
        </div>

        {aba === "fechamentos" ? (
          <>
            <div className="mbr-filtros-bloco">
              <div className="mbr-filtros" role="group" aria-label="Filtrar por situação">
                {FILTROS_STATUS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`mbr-chip ${filtroStatus === f.id ? "ativo" : ""}`}
                    aria-pressed={filtroStatus === f.id}
                    onClick={() => setFiltroStatus(f.id)}
                  >
                    {f.rotulo} <span>{contagemStatus[f.id]}</span>
                  </button>
                ))}
              </div>
              <div className="mbr-filtros" role="group" aria-label="Filtrar por período">
                {PERIODOS_REP.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`mbr-chip ${periodoRep === p.id ? "ativo" : ""}`}
                    aria-pressed={periodoRep === p.id}
                    onClick={() => setPeriodoRep(p.id)}
                  >
                    {p.rotulo}
                  </button>
                ))}
              </div>
            </div>

            {repassesFiltrados.length > 0 && (
              <div className="mbr-resumo-filtro">
                <span>
                  {repassesFiltrados.length} {repassesFiltrados.length === 1 ? "fechamento" : "fechamentos"} na lista
                </span>
                <b className="mbr-num">{brl(totalFiltrado / 100)}</b>
              </div>
            )}

            {repasses.length === 0 ? (
              <div className="mbr-vazio">
                <strong>Nenhum fechamento ainda</strong>
                O fechamento é gerado a partir das entregas finalizadas do turno. Quando acontecer, ele aparece aqui.
              </div>
            ) : repassesFiltrados.length === 0 ? (
              <div className="mbr-vazio">
                <strong>Nada com esse filtro</strong>
                Tente outro período ou outra situação.
              </div>
            ) : (
              <ul className="mbr-lista">
                {repassesFiltrados.map((r) => {
                  const st = statusDe(r.status);
                  const aberto = abertos.has(r.id_repasse);
                  const idDet = `mbr-det-${r.id_repasse}`;
                  const bruto = Number(r.valor_bruto || 0);
                  const pctReal = bruto > 0 ? (Number(r.valor_desconto || 0) / bruto) * 100 : 0;
                  return (
                    <li key={r.id_repasse} className={`mbr-rep ${st.grupo} ${aberto ? "aberto" : ""}`}>
                      <button
                        type="button"
                        className="mbr-rep-cab"
                        onClick={() => alternarAberto(r.id_repasse)}
                        aria-expanded={aberto}
                        aria-controls={idDet}
                      >
                        <div>
                          <div className="mbr-rep-dia">Turno de {rotuloDia(diaDoRepasse(r))}</div>
                          <div className="mbr-rep-qtd">
                            {r.qtd_entregas} {Number(r.qtd_entregas) === 1 ? "entrega" : "entregas"}
                          </div>
                        </div>
                        <div className="mbr-rep-dir">
                          <span className="mbr-rep-liq mbr-num">{brl(r.valor_liquido)}</span>
                          <span className={`mb-badge ${st.classe}`}>{st.rotulo}</span>
                        </div>
                        <FaChevronDown className="mbr-chevron" aria-hidden="true" />
                      </button>

                      {st.grupo === "problemas" && (
                        <div className="mbr-rep-aviso erro">
                          <span>{r.erro_mensagem && r.status === "ERRO" ? r.erro_mensagem : st.ajuda}</span>
                          {r.status === "SEM_CHAVE_PIX" && (
                            <button type="button" onClick={() => navigate("/motoboy-integracoes")}>Conectar conta</button>
                          )}
                        </div>
                      )}
                      {st.grupo === "abertos" && st.ajuda && !aberto && (
                        <div className="mbr-rep-aviso info"><span>{st.ajuda}</span></div>
                      )}

                      {aberto && (
                        <div className="mbr-rep-det" id={idDet}>
                          <div className="mbr-valores">
                            <div>
                              <small>Bruto</small>
                              <strong className="mbr-num">{brl(r.valor_bruto)}</strong>
                            </div>
                            <div>
                              <small>Taxa ({pctReal.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)</small>
                              <strong className="mbr-num">- {brl(r.valor_desconto)}</strong>
                            </div>
                            <div className="liq">
                              <small>Líquido</small>
                              <strong className="mbr-num">{brl(r.valor_liquido)}</strong>
                            </div>
                          </div>

                          <dl className="mbr-meta">
                            <div><dt>Fechamento</dt><dd>#{r.id_repasse}</dd></div>
                            <div><dt>Turno</dt><dd>{dataBR(diaDoRepasse(r))}</dd></div>
                            {r.criado_em && <div><dt>Gerado em</dt><dd>{dataHoraBR(r.criado_em)}</dd></div>}
                            {r.pago_em && <div><dt>Pago em</dt><dd>{dataHoraBR(r.pago_em)}</dd></div>}
                          </dl>

                          {st.ajuda && st.grupo === "abertos" && (
                            <div className="mbr-rep-aviso info" style={{ margin: 0 }}><span>{st.ajuda}</span></div>
                          )}

                          <button type="button" className="mb-btn" onClick={() => compartilharResumo(r)}>
                            {podeCompartilhar ? <FaShareAlt aria-hidden="true" /> : <FaCopy aria-hidden="true" />}
                            {podeCompartilhar ? "Compartilhar resumo" : "Copiar resumo"}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : (
          <>
            <div className="mbr-filtros" role="group" aria-label="Filtrar por período">
              {PERIODOS_ENT.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`mbr-chip ${periodoEnt === p.id ? "ativo" : ""}`}
                  aria-pressed={periodoEnt === p.id}
                  onClick={() => setPeriodoEnt(p.id)}
                >
                  {p.rotulo}
                </button>
              ))}
            </div>

            {carregandoEnt && entregasHist.length === 0 ? (
              <div aria-busy="true" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="mbr-skel stats" />
                <div className="mbr-skel linha" />
                <div className="mbr-skel linha" />
              </div>
            ) : erroEnt ? (
              <>
                <div className="mb-erro-box">{erroEnt}</div>
                <button type="button" className="mb-btn" onClick={() => carregarEntregas()}>Tentar de novo</button>
              </>
            ) : entregasFiltradas.length === 0 ? (
              <div className="mbr-vazio">
                <strong>Nenhuma entrega finalizada</strong>
                {periodoEnt === "todos"
                  ? "Quando você finalizar entregas, elas aparecem aqui."
                  : "Não há entregas finalizadas nesse período. Tente um período maior."}
              </div>
            ) : (
              <>
                <div className="mbr-resumo-filtro">
                  <span>
                    {totaisEntregas.qtd} {totaisEntregas.qtd === 1 ? "entrega" : "entregas"}, taxas de {brl(totaisEntregas.bruto / 100)}
                  </span>
                  <span>
                    Líquido estimado <b className="mbr-num">{brl(totaisEntregas.liquido / 100)}</b>
                  </span>
                </div>

                {gruposEntregas.map((g) => (
                  <section key={g.dia} className="mbr-dia" aria-label={rotuloDia(g.dia)}>
                    <div className="mbr-dia-cab">
                      <h3>{rotuloDia(g.dia)}</h3>
                      <span>
                        {g.itens.length} {g.itens.length === 1 ? "entrega" : "entregas"}: <b className="mbr-num">{brl(g.liquido / 100)}</b>
                      </span>
                    </div>
                    {g.itens.map((e) => (
                      <div key={e.id_pedido} className="mbr-ent">
                        <span className="mbr-ent-titulo">{e.nome_cliente || "Cliente"}</span>
                        <span className="mbr-ent-taxa mbr-num">{brl(e.vl_entrega)}</span>
                        {e.endereco_entrega && <span className="mbr-ent-end">{e.endereco_entrega}</span>}
                        <span className="mbr-ent-sub">
                          Pedido #{e.id_pedido} às {horaBR(e.dt_pedido)}
                          {e.forma_pagamento ? `, ${e.forma_pagamento}` : ""}
                        </span>
                      </div>
                    ))}
                  </section>
                ))}

                <p className="mbr-nota-rodape">
                  O líquido é uma estimativa com a taxa de {descontoPct.toLocaleString("pt-BR")}%. O valor oficial é o do fechamento.
                  {entregasHist.length >= 50 ? " Mostrando as 50 entregas mais recentes." : ""}
                </p>
              </>
            )}
          </>
        )}

        {atualizadoEm && (
          <p className="mbr-atualizado">
            Atualizado às {atualizadoEm.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </p>
        )}
      </div>

      {toast && <div className={`mb-toast ${toast.tipo}`} role="status">{toast.texto}</div>}
    </div>
  );
}