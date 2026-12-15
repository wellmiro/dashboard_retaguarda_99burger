import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import {
  getRepassesPendentes,
  getRepassesPagos,
  getMotoboysPixStatus,
  getStatusRepasseMotoboy,
  processarRepassesAgora,
  getBotaoPagamentoMotoboy,
} from "../../api/Api";
import "./PagarMotoboy.css";
import "./PagarMotoboyLista.css";

/* ------------------------------------------------------------------ */
/* Constantes e helpers                                                */
/* ------------------------------------------------------------------ */

const SEGUNDOS_ATUALIZACAO = 5; // contagem regressiva após o pagamento confirmado
const INTERVALO_POLLING_MS = 3000; // consulta o status do repasse enquanto o QR Code está na tela
const INTERVALO_LISTA_MS = 15000; // atualiza a lista de pendentes em segundo plano
const LIMITE_ESPERA_ENVIO_S = 90; // quanto esperar o envio ao motoboy antes de seguir (o servidor continua tentando)
const LIMITE_HISTORICO = 1000; // máximo de linhas pedidas ao servidor

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const pad2 = (n) => String(n).padStart(2, "0");

const moeda = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// R$ 1,2 mil / R$ 15 — usado só nos rótulos do gráfico
const moedaCurta = (v) => {
  const n = Number(v || 0);
  if (n >= 1000) return `R$ ${(n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return `R$ ${n.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}`;
};

// Aceita "2026-12-05" ou "2026-12-05T00:00:00.000Z" e mostra 05/12/2026
const formatarDia = (v) => {
  if (!v) return "-";
  const [a, m, d] = String(v).slice(0, 10).split("-");
  return a && m && d ? `${d}/${m}/${a}` : String(v);
};

const formatarDataHora = (v) => {
  if (!v) return "-";
  const dt = new Date(v);
  return isNaN(dt.getTime()) ? String(v) : dt.toLocaleString("pt-BR");
};

const qtdEntregas = (r) => Number(r.qtd_entregas ?? r.qtd_pedidos ?? 0);
// dia_ref vem pronto do servidor (YYYY-MM-DD, sem deslocamento de fuso)
const diaDoRepasse = (r) => r.dia_ref || r.data_turno || r.data_ref || r.criado_em;

// Percentual de desconto realmente aplicado no repasse (ex.: 2)
const pctDesconto = (r) => {
  const bruto = Number(r.valor_bruto || 0);
  return bruto > 0 ? (Number(r.valor_desconto || 0) / bruto) * 100 : 0;
};

const mesAtualYM = () => {
  const h = new Date();
  return `${h.getFullYear()}-${pad2(h.getMonth() + 1)}`;
};

const mesAnteriorYM = () => {
  const h = new Date();
  const d = new Date(h.getFullYear(), h.getMonth() - 1, 1);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
};

const rotuloMes = (ym) => {
  const [a, m] = String(ym || "").split("-");
  const idx = Number(m) - 1;
  return a && MESES[idx] ? `${MESES[idx]}/${a}` : "-";
};

const ymValido = (ym) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(ym || ""));
const diaValido = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ""));

const normalizar = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const lerValor = (s) => {
  const t = String(s ?? "").trim();
  if (!t) return null;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

const numCsv = (v) => Number(v || 0).toFixed(2).replace(".", ",");
const campoCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;

const baixarArquivo = (nome, conteudo, tipo) => {
  const blob = new Blob([conteudo], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/* ------------------------------------------------------------------ */
/* Alerta de motoboy sem chave Pix                                     */
/* ------------------------------------------------------------------ */

function AlertaPix({ motoboys }) {
  const problemas = motoboys.filter((m) => m.chave_status && m.chave_status !== "OK");
  if (problemas.length === 0) return null;

  return (
    <div className="pm-alerta" role="alert">
      <strong className="pm-alerta-titulo">
        ⚠️ {problemas.length === 1
          ? "1 motoboy sem conta Mercado Pago válida"
          : `${problemas.length} motoboys sem conta Mercado Pago válida`}
      </strong>
      <ul className="pm-alerta-lista">
        {problemas.map((m) => (
          <li key={m.id_motorista}>
            <b>{m.nome}</b>{" "}
            {m.chave_status === "SEM_CHAVE" ? "não conectou a conta Mercado Pago" : "está com a conta Mercado Pago com problema"}
            {m.entregas_sem_repasse > 0 && (
              <span className="pm-alerta-det">
                {" "}— {m.entregas_sem_repasse} {m.entregas_sem_repasse === 1 ? "entrega aguardando" : "entregas aguardando"} ({moeda(m.valor_sem_repasse)} bruto)
              </span>
            )}
          </li>
        ))}
      </ul>
      <p className="pm-alerta-dica">
        Sem a conta conectada o repasse não é gerado. Peça para o motoboy conectar o Mercado Pago em "Integrações".
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Componente principal                                                */
/* ------------------------------------------------------------------ */

function PagarMotoboy() {
  const navigate = useNavigate();

  // Atendente: tela enxuta (só QR Code + "Já paguei" + confirmação), sem relatório e sem ir para /inicio
  const isAtendente =
    (localStorage.getItem("funcao_usuario") || "").trim().toLowerCase() === "atendente";
  const autoGerouRef = useRef(false);

  // Dados
  const [pendentes, setPendentes] = useState([]);
  const [pagos, setPagos] = useState([]);
  const [motoboysPix, setMotoboysPix] = useState([]);

  // Estado de tela
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [loadingPagos, setLoadingPagos] = useState(false);
  const [erroPagos, setErroPagos] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [verHistorico, setVerHistorico] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [selecionadoId, setSelecionadoId] = useState(null); // repasse escolhido para pagar (QR Code aberto)

  // Confirmação pós-pagamento
  const [concluido, setConcluido] = useState(null); // { idRepasse, valor, bruto, nome, dia, restantes, mpPaymentId, aguardandoEnvio, erroEnvio, inicioEspera }
  const [contagem, setContagem] = useState(SEGUNDOS_ATUALIZACAO);
  const [pausado, setPausado] = useState(false);
  const [atualizando, setAtualizando] = useState(false);

  // Filtros do histórico
  const [periodo, setPeriodo] = useState("mes_atual"); // mes_atual | mes_anterior | mes | custom | todos
  const [mesEscolhido, setMesEscolhido] = useState(mesAtualYM());
  const [dataIni, setDataIni] = useState("");
  const [dataFim, setDataFim] = useState("");
  const [idMotorista, setIdMotorista] = useState("");
  const [busca, setBusca] = useState("");
  const [valorMin, setValorMin] = useState("");
  const [valorMax, setValorMax] = useState("");

  // Gráfico / exportação
  const [modoGrafico, setModoGrafico] = useState("dia"); // dia | motoboy
  const [barraSel, setBarraSel] = useState(null);
  const [msgExport, setMsgExport] = useState("");

  const reqPagosRef = useRef(0);
  const pendentesRef = useRef([]);

  /* ---------------- carregamento ---------------- */

  const carregarPendentes = useCallback(async (silencioso = false) => {
    try {
      if (!silencioso) setErro("");
      const res = await getRepassesPendentes();
      const lista = Array.isArray(res.data) ? res.data : [];
      setPendentes(lista);
      return lista;
    } catch (err) {
      console.error("Erro ao carregar repasses:", err);
      if (!silencioso) setErro(err.response?.data?.error || "Não foi possível carregar os repasses.");
      return null;
    }
  }, []);

  const carregarMotoboys = useCallback(async () => {
    try {
      const res = await getMotoboysPixStatus();
      setMotoboysPix(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      // o alerta é um extra: nunca pode travar a tela de pagamento
      console.error("Erro ao carregar situação do Pix dos motoboys:", err);
    }
  }, []);

  const carregarInicial = useCallback(async () => {
    setLoading(true);
    const [lista] = await Promise.all([carregarPendentes(), carregarMotoboys()]);

    // Atendente logo após o fechamento (ex.: 01:35, antes da rotina automática): se ainda não há repasse
    // mas o servidor confirma loja fechada + turno encerrado + entregas sem repasse, gera o QR Code na hora.
    // Só 1x por abertura da tela; se falhar, o botão "Gerar QR Code do turno" continua disponível.
    if (isAtendente && Array.isArray(lista) && lista.length === 0 && !autoGerouRef.current) {
      autoGerouRef.current = true;
      try {
        const res = await getBotaoPagamentoMotoboy();
        if (res.data && res.data.exibir && Number(res.data.entregas_sem_repasse) > 0) {
          await processarRepassesAgora();
          await Promise.all([carregarPendentes(), carregarMotoboys()]);
        }
      } catch (err) {
        console.error("Não foi possível gerar o repasse automaticamente:", err);
      }
    }
    setLoading(false);
  }, [carregarPendentes, carregarMotoboys, isAtendente]);

  useEffect(() => {
    carregarInicial();
  }, [carregarInicial]);

  // Parâmetros enviados ao servidor conforme o filtro de período/motoboy
  const consultaPagos = useMemo(() => {
    const params = { limite: LIMITE_HISTORICO };
    if (idMotorista) params.id_motorista = idMotorista;

    if (periodo === "mes_atual") params.mes = mesAtualYM();
    else if (periodo === "mes_anterior") params.mes = mesAnteriorYM();
    else if (periodo === "mes") {
      if (!ymValido(mesEscolhido)) return { valido: false, aviso: "Escolha um mês válido." };
      params.mes = mesEscolhido;
    } else if (periodo === "custom") {
      if (!diaValido(dataIni) && !diaValido(dataFim)) {
        return { valido: false, aviso: "Informe a data inicial e/ou final do período." };
      }
      if (diaValido(dataIni) && diaValido(dataFim) && dataIni > dataFim) {
        return { valido: false, aviso: "A data inicial não pode ser maior que a data final." };
      }
      if (diaValido(dataIni)) params.data_inicio = dataIni;
      if (diaValido(dataFim)) params.data_fim = dataFim;
    }
    return { valido: true, params };
  }, [periodo, mesEscolhido, dataIni, dataFim, idMotorista]);

  useEffect(() => {
    if (isAtendente) return undefined; // atendente não vê o relatório: nada de consulta ao histórico
    if (!consultaPagos.valido) {
      reqPagosRef.current += 1;
      setPagos([]);
      setLoadingPagos(false);
      setErroPagos(consultaPagos.aviso || "");
      return undefined;
    }
    const id = ++reqPagosRef.current;
    setLoadingPagos(true);
    setErroPagos("");
    const t = setTimeout(async () => {
      try {
        const res = await getRepassesPagos(consultaPagos.params);
        if (id !== reqPagosRef.current) return;
        setPagos(Array.isArray(res.data) ? res.data : []);
      } catch (err) {
        if (id !== reqPagosRef.current) return;
        console.error("Erro ao carregar histórico de pagamentos:", err);
        setPagos([]);
        setErroPagos(err.response?.data?.error || "Não foi possível carregar o histórico de pagamentos.");
      } finally {
        if (id === reqPagosRef.current) setLoadingPagos(false);
      }
    }, 250); // pequena espera: digitar datas não dispara uma consulta por tecla
    return () => clearTimeout(t);
  }, [consultaPagos, refreshKey, isAtendente]);

  /* ---------------- pagamento + confirmação ---------------- */

  const repasse = useMemo(
    () => pendentes.find((p) => p.id_repasse === selecionadoId) || null,
    [pendentes, selecionadoId]
  );
  const mostrandoPendentes = pendentes.length > 0 && (isAtendente || !verHistorico);

  // Mais antigos primeiro: é o que o dono costuma querer quitar antes
  const pendentesOrdenados = useMemo(
    () =>
      [...pendentes].sort((a, b) => {
        const da = String(diaDoRepasse(a) || "").slice(0, 10);
        const db = String(diaDoRepasse(b) || "").slice(0, 10);
        if (da !== db) return da < db ? -1 : 1;
        return Number(a.id_repasse) - Number(b.id_repasse);
      }),
    [pendentes]
  );

  const totaisPendentes = useMemo(
    () =>
      pendentes.reduce(
        (acc, r) => ({
          bruto: acc.bruto + Number(r.valor_bruto || 0),
          liquido: acc.liquido + Number(r.valor_liquido || 0),
        }),
        { bruto: 0, liquido: 0 }
      ),
    [pendentes]
  );

  const abrirRepasse = (r) => {
    setCopiado(false);
    setAviso("");
    setSelecionadoId(r.id_repasse);
    if (!r.pix_copia_e_cola) carregarPendentes(true); // o servidor devolve a cobrança já gerada
  };

  const voltarParaLista = () => {
    setSelecionadoId(null);
    setCopiado(false);
    carregarPendentes(true);
  };

  // Se o repasse escolhido sumiu da lista (pago por outra aba, cancelado...), volta para a lista
  useEffect(() => {
    if (selecionadoId !== null && !concluido && !pendentes.some((p) => p.id_repasse === selecionadoId)) {
      setSelecionadoId(null);
    }
  }, [pendentes, selecionadoId, concluido]);

  // Lista aberta (sem QR Code): mantém os pendentes em dia, sem piscar nem derrubar a tela em caso de falha
  useEffect(() => {
    if (loading || concluido || !mostrandoPendentes || repasse) return undefined;
    const t = setInterval(() => carregarPendentes(true), INTERVALO_LISTA_MS);
    return () => clearInterval(t);
  }, [loading, concluido, mostrandoPendentes, repasse, carregarPendentes]);

  useEffect(() => {
    pendentesRef.current = pendentes;
  }, [pendentes]);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(repasse.pix_copia_e_cola);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  };

  // Não existe baixa manual: enquanto o QR Code está na tela, consulta o status do repasse a cada 3 s.
  // Quem confirma o pagamento é o webhook do Mercado Pago (no servidor); a tela só acompanha e avança sozinha.
  const idRepasseAtual = repasse ? repasse.id_repasse : null;
  const temCobranca = Boolean(repasse && repasse.pix_copia_e_cola);

  useEffect(() => {
    if (loading || concluido || !temCobranca || !(isAtendente || !verHistorico)) return undefined;

    const id = idRepasseAtual;
    let ativo = true;
    let emConsulta = false;

    const consultar = async () => {
      if (emConsulta) return;
      emConsulta = true;
      try {
        const res = await getStatusRepasseMotoboy(id);
        if (!ativo) return;
        const s = res.data || {};
        if (s.pagamento_confirmado) {
          ativo = false;
          const atual = pendentesRef.current.find((p) => p.id_repasse === id) || {};
          const restantes = pendentesRef.current.filter((p) => p.id_repasse !== id);
          setPendentes(restantes);
          setSelecionadoId(null);
          setPausado(false);
          setContagem(SEGUNDOS_ATUALIZACAO);
          setConcluido({
            idRepasse: id,
            valor: Number(s.valor_liquido || atual.valor_liquido || 0),
            bruto: Number(s.valor_bruto || atual.valor_bruto || 0),
            nome: atual.nome_motorista || "MOTOBOY",
            dia: diaDoRepasse(atual),
            restantes: restantes.length,
            mpPaymentId: s.mp_payment_id || "",
            aguardandoEnvio: !s.repasse_concluido,
            erroEnvio: "",
            inicioEspera: Date.now(),
          });
        } else if (s.expirado) {
          carregarPendentes(); // cobrança venceu: o servidor gera uma nova
        }
      } catch (err) {
        console.error("Erro ao consultar o status do repasse:", err);
      } finally {
        emConsulta = false;
      }
    };

    consultar();
    const t = setInterval(consultar, INTERVALO_POLLING_MS);
    return () => {
      ativo = false;
      clearInterval(t);
    };
  }, [loading, concluido, temCobranca, idRepasseAtual, isAtendente, verHistorico, carregarPendentes]);

  // Tela verde já aberta: acompanha o envio do líquido ao motoboy até concluir (ou até o limite de espera)
  const aguardandoEnvio = Boolean(concluido && concluido.aguardandoEnvio);
  const idConcluido = concluido ? concluido.idRepasse : null;
  const inicioEspera = concluido ? concluido.inicioEspera : 0;

  useEffect(() => {
    if (!aguardandoEnvio) return undefined;
    let ativo = true;
    let emConsulta = false;

    const consultar = async () => {
      if (emConsulta) return;
      emConsulta = true;
      try {
        const res = await getStatusRepasseMotoboy(idConcluido);
        if (!ativo) return;
        const s = res.data || {};
        if (s.repasse_concluido) {
          setConcluido((c) => (c ? { ...c, aguardandoEnvio: false, erroEnvio: "" } : c));
        } else if (Date.now() - inicioEspera > LIMITE_ESPERA_ENVIO_S * 1000) {
          setConcluido((c) =>
            c ? { ...c, aguardandoEnvio: false, erroEnvio: s.erro || "O envio ainda não foi concluído." } : c
          );
        }
      } catch (err) {
        console.error("Erro ao consultar o envio ao motoboy:", err);
      } finally {
        emConsulta = false;
      }
    };

    const t = setInterval(consultar, INTERVALO_POLLING_MS);
    return () => {
      ativo = false;
      clearInterval(t);
    };
  }, [aguardandoEnvio, idConcluido, inicioEspera]);

  // Recarrega a própria tela: próximo QR pendente, ou relatório já com o novo pagamento
  const atualizarAgora = useCallback(async () => {
    if (!concluido || atualizando) return;
    setAtualizando(true);

    // garante que o pagamento recém-feito apareça no relatório (mês certo, sem filtros escondendo)
    const ym = String(concluido.dia || "").slice(0, 7);
    if (ymValido(ym) && ym !== mesAtualYM()) {
      setPeriodo("mes");
      setMesEscolhido(ym);
    } else {
      setPeriodo("mes_atual");
    }
    setIdMotorista("");
    setBusca("");
    setValorMin("");
    setValorMax("");

    await Promise.all([carregarPendentes(), carregarMotoboys()]);
    setRefreshKey((k) => k + 1);
    setVerHistorico(false);
    setSelecionadoId(null);
    setConcluido(null);
    setAtualizando(false);
  }, [concluido, atualizando, carregarPendentes, carregarMotoboys]);

  useEffect(() => {
    if (!concluido || pausado || atualizando || concluido.aguardandoEnvio) return undefined;
    if (contagem <= 0) {
      atualizarAgora();
      return undefined;
    }
    const t = setTimeout(() => setContagem((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [concluido, contagem, pausado, atualizando, atualizarAgora]);

  const gerarRepasseAgora = async () => {
    try {
      setGerando(true);
      setAviso("");
      setSelecionadoId(null);
      await processarRepassesAgora();
      const [listaPend] = await Promise.all([carregarPendentes(), carregarMotoboys()]);
      setRefreshKey((k) => k + 1);
      if (listaPend && listaPend.length > 0) {
        setVerHistorico(false); // já mostra a lista com o repasse gerado
      } else if (listaPend) {
        setAviso("Nenhum repasse novo para gerar agora. Não há entregas do turno pendentes.");
      }
    } catch (err) {
      setAviso(err.response?.data?.error || "Não foi possível gerar o repasse agora.");
    } finally {
      setGerando(false);
    }
  };

  /* ---------------- filtros no cliente + totais ---------------- */

  const opcoesMotoboy = useMemo(() => {
    const mapa = new Map();
    motoboysPix.forEach((m) => mapa.set(String(m.id_motorista), m.nome));
    pagos.forEach((r) => {
      if (r.id_motorista != null && !mapa.has(String(r.id_motorista))) {
        mapa.set(String(r.id_motorista), r.nome_motorista || "MOTOBOY");
      }
    });
    return [...mapa.entries()].map(([id, nome]) => ({ id, nome }));
  }, [motoboysPix, pagos]);

  const pagosFiltrados = useMemo(() => {
    const termo = normalizar(busca).trim();
    const min = lerValor(valorMin);
    const max = lerValor(valorMax);
    return pagos
      .filter((r) => {
        const liquido = Number(r.valor_liquido || 0);
        if (min !== null && liquido < min) return false;
        if (max !== null && liquido > max) return false;
        if (termo) {
          const palheiro = normalizar(
            `${r.nome_motorista} ${r.id_repasse} #${r.id_repasse} ${formatarDia(diaDoRepasse(r))} ${moeda(liquido)} ${liquido}`
          );
          if (!palheiro.includes(termo)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = String(diaDoRepasse(a) || "").slice(0, 10);
        const db = String(diaDoRepasse(b) || "").slice(0, 10);
        if (da !== db) return da < db ? 1 : -1;
        return Number(b.id_repasse) - Number(a.id_repasse);
      });
  }, [pagos, busca, valorMin, valorMax]);

  const resumo = useMemo(() => {
    const r = { pago: 0, entregas: 0, bruto: 0, retido: 0, pagamentos: pagosFiltrados.length };
    pagosFiltrados.forEach((x) => {
      r.pago += Number(x.valor_liquido || 0);
      r.bruto += Number(x.valor_bruto || 0);
      r.retido += Number(x.valor_desconto || 0);
      r.entregas += qtdEntregas(x);
    });
    r.ticket = r.entregas > 0 ? r.pago / r.entregas : 0;
    return r;
  }, [pagosFiltrados]);

  const porMotoboy = useMemo(() => {
    const mapa = new Map();
    pagosFiltrados.forEach((r) => {
      const chave = r.id_motorista != null ? String(r.id_motorista) : r.nome_motorista;
      const o = mapa.get(chave) || { chave, nome: r.nome_motorista || "MOTOBOY", valor: 0, entregas: 0, pagamentos: 0 };
      o.valor += Number(r.valor_liquido || 0);
      o.entregas += qtdEntregas(r);
      o.pagamentos += 1;
      mapa.set(chave, o);
    });
    return [...mapa.values()].sort((a, b) => b.valor - a.valor);
  }, [pagosFiltrados]);

  const dadosGrafico = useMemo(() => {
    const porDia = new Map();
    pagosFiltrados.forEach((r) => {
      const dia = String(diaDoRepasse(r) || "").slice(0, 10);
      if (!diaValido(dia)) return;
      const o = porDia.get(dia) || { valor: 0, entregas: 0 };
      o.valor += Number(r.valor_liquido || 0);
      o.entregas += qtdEntregas(r);
      porDia.set(dia, o);
    });
    const dias = [...porDia.keys()].sort();
    const meses = new Set(dias.map((d) => d.slice(0, 7)));
    const agruparMes = dias.length > 45 && meses.size > 1; // histórico longo: uma barra por mês

    const mapa = new Map();
    dias.forEach((d) => {
      const chave = agruparMes ? d.slice(0, 7) : d;
      const o = mapa.get(chave) || { chave, valor: 0, entregas: 0 };
      o.valor += porDia.get(d).valor;
      o.entregas += porDia.get(d).entregas;
      mapa.set(chave, o);
    });
    const barras = [...mapa.values()].map((b) => ({
      ...b,
      rotulo: agruparMes
        ? `${MESES_CURTOS[Number(b.chave.slice(5, 7)) - 1]}/${b.chave.slice(2, 4)}`
        : `${b.chave.slice(8, 10)}/${b.chave.slice(5, 7)}`,
      titulo: agruparMes ? rotuloMes(b.chave) : formatarDia(b.chave),
    }));
    return { barras, agruparMes, max: barras.reduce((m, b) => Math.max(m, b.valor), 0) };
  }, [pagosFiltrados]);

  useEffect(() => {
    setBarraSel(null);
  }, [dadosGrafico, modoGrafico]);

  const maxMotoboy = porMotoboy.reduce((m, x) => Math.max(m, x.valor), 0);
  const barraAtiva = dadosGrafico.barras.find((b) => b.chave === barraSel) || null;

  const aguardando = useMemo(
    () =>
      motoboysPix.reduce(
        (acc, m) => ({
          entregas: acc.entregas + Number(m.entregas_sem_repasse || 0),
          valor: acc.valor + Number(m.valor_sem_repasse || 0),
        }),
        { entregas: 0, valor: 0 }
      ),
    [motoboysPix]
  );

  const rotuloPeriodo = useMemo(() => {
    if (periodo === "mes_atual") return rotuloMes(mesAtualYM());
    if (periodo === "mes_anterior") return rotuloMes(mesAnteriorYM());
    if (periodo === "mes") return rotuloMes(mesEscolhido);
    if (periodo === "custom") {
      if (diaValido(dataIni) && diaValido(dataFim)) return `${formatarDia(dataIni)} a ${formatarDia(dataFim)}`;
      if (diaValido(dataIni)) return `a partir de ${formatarDia(dataIni)}`;
      if (diaValido(dataFim)) return `até ${formatarDia(dataFim)}`;
      return "Período personalizado";
    }
    return "Todo o histórico";
  }, [periodo, mesEscolhido, dataIni, dataFim]);

  const nomeMotoboyFiltro = idMotorista
    ? opcoesMotoboy.find((o) => o.id === String(idMotorista))?.nome || "Motoboy selecionado"
    : "Todos";

  const temFiltroExtra = Boolean(idMotorista || busca.trim() || valorMin.trim() || valorMax.trim());

  const limparFiltros = () => {
    setPeriodo("mes_atual");
    setMesEscolhido(mesAtualYM());
    setDataIni("");
    setDataFim("");
    setIdMotorista("");
    setBusca("");
    setValorMin("");
    setValorMax("");
  };

  /* ---------------- exportação / compartilhamento ---------------- */

  const montarTextoFechamento = () => {
    const linhas = [];
    linhas.push("FECHAMENTO — PAGAMENTO DE MOTOBOY");
    linhas.push(`Período: ${rotuloPeriodo}`);
    linhas.push(`Motoboy: ${nomeMotoboyFiltro}`);
    linhas.push("");
    linhas.push(`Pagamentos: ${resumo.pagamentos}`);
    linhas.push(`Entregas: ${resumo.entregas}`);
    linhas.push(`Total bruto das taxas: ${moeda(resumo.bruto)}`);
    linhas.push(`Retido (taxa/desconto): ${moeda(resumo.retido)}`);
    linhas.push(`TOTAL PAGO: ${moeda(resumo.pago)}`);
    linhas.push(`Ticket médio por entrega: ${moeda(resumo.ticket)}`);
    if (porMotoboy.length > 0) {
      linhas.push("");
      linhas.push("Por motoboy:");
      porMotoboy.forEach((m) => linhas.push(`• ${m.nome}: ${m.entregas} entregas — ${moeda(m.valor)}`));
    }
    if (pagosFiltrados.length > 0) {
      linhas.push("");
      linhas.push("Pagamentos:");
      pagosFiltrados.forEach((r) =>
        linhas.push(
          `${formatarDia(diaDoRepasse(r))} • ${r.nome_motorista} • ${qtdEntregas(r)} entregas • ${moeda(r.valor_liquido)}`
        )
      );
    }
    if (pagos.length >= LIMITE_HISTORICO) {
      linhas.push("");
      linhas.push(`Obs.: o histórico foi limitado aos ${LIMITE_HISTORICO} pagamentos mais recentes.`);
    }
    return linhas.join("\n");
  };

  const avisarExport = (texto) => {
    setMsgExport(texto);
    setTimeout(() => setMsgExport(""), 3000);
  };

  const copiarFechamento = async () => {
    try {
      await navigator.clipboard.writeText(montarTextoFechamento());
      avisarExport("Fechamento copiado! É só colar no WhatsApp ou onde quiser.");
    } catch {
      avisarExport("Não foi possível copiar. Use o botão de CSV.");
    }
  };

  const compartilharFechamento = async () => {
    const texto = montarTextoFechamento();
    if (navigator.share) {
      try {
        await navigator.share({ title: `Fechamento motoboy — ${rotuloPeriodo}`, text: texto });
        return;
      } catch (err) {
        if (err && err.name === "AbortError") return; // a pessoa cancelou
      }
    }
    copiarFechamento();
  };

  const baixarCsv = () => {
    const cab = ["Repasse", "Dia", "Motoboy", "Entregas", "Bruto", "Desconto", "Pago", "Pago em"];
    const linhas = pagosFiltrados.map((r) =>
      [
        r.id_repasse,
        formatarDia(diaDoRepasse(r)),
        r.nome_motorista,
        qtdEntregas(r),
        numCsv(r.valor_bruto),
        numCsv(r.valor_desconto),
        numCsv(r.valor_liquido),
        r.pago_em ? formatarDataHora(r.pago_em) : "",
      ]
        .map(campoCsv)
        .join(";")
    );
    linhas.push(
      ["TOTAL", "", "", resumo.entregas, numCsv(resumo.bruto), numCsv(resumo.retido), numCsv(resumo.pago), ""]
        .map(campoCsv)
        .join(";")
    );
    const conteudo = `\uFEFF${[cab.map(campoCsv).join(";"), ...linhas].join("\r\n")}`; // BOM + ";" abre certo no Excel BR
    const sufixo = String(rotuloPeriodo).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "periodo";
    baixarArquivo(`fechamento-motoboy-${sufixo}.csv`, conteudo, "text/csv;charset=utf-8");
    avisarExport("CSV baixado.");
  };

  /* ---------------- renderização ---------------- */

  if (loading) {
    return (
      <div className="pagar-motoboy">
        <div className="loading-inline">
          <div className="loading-spinner"></div>
        </div>
      </div>
    );
  }

  // Confirmação de pagamento concluído (com timer)
  if (concluido) {
    return (
      <div className="pagar-motoboy">
        <div className="pm-card pm-card-estreito pm-concluido" role="status" aria-live="polite">
          <div className="pm-check" aria-hidden="true">
            <svg viewBox="0 0 52 52" width="44" height="44">
              <path d="M14 27 l8 8 l16 -18" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h2 className="pm-concluido-titulo">Pagamento confirmado!</h2>
          <p className="pm-concluido-texto">
            <strong>{moeda(concluido.bruto)}</strong> recebido no Pix
            {concluido.dia ? ` (repasse do dia ${formatarDia(concluido.dia)})` : ""}.
          </p>
          <p className="pm-dica">
            {concluido.aguardandoEnvio
              ? `Enviando ${moeda(concluido.valor)} a ${concluido.nome} via Pix...`
              : concluido.erroEnvio
              ? `O envio a ${concluido.nome} ainda não foi concluído. O sistema tenta de novo sozinho; você não precisa fazer nada. (${concluido.erroEnvio})`
              : `${moeda(concluido.valor)} enviados a ${concluido.nome} via Pix.`}
          </p>
          {concluido.mpPaymentId && (
            <p className="pm-dica">Comprovante Mercado Pago nº {concluido.mpPaymentId}</p>
          )}
          <p className="pm-dica">
            {concluido.restantes > 0
              ? `Ainda ${concluido.restantes === 1 ? "há 1 repasse pendente" : `há ${concluido.restantes} repasses pendentes`}: a lista será atualizada sem este repasse.`
              : isAtendente
              ? "Nenhum repasse pendente: está tudo pago."
              : "Nenhum repasse pendente: você verá o relatório já com este pagamento contabilizado."}
          </p>

          <div className="pm-timer">
            <div className="pm-timer-barra">
              <div
                className="pm-timer-preenchido"
                style={{ width: `${(contagem / SEGUNDOS_ATUALIZACAO) * 100}%` }}
              />
            </div>
            <span className="pm-timer-texto">
              {atualizando
                ? "Atualizando..."
                : concluido.aguardandoEnvio
                ? "Aguardando o envio ao motoboy..."
                : pausado
                ? "Contagem pausada"
                : `Atualizando em ${contagem}s...`}
            </span>
          </div>

          <div className="pm-acoes pm-acoes-centro">
            <button className="pm-btn pm-btn-sec" onClick={() => setPausado((p) => !p)} disabled={atualizando}>
              {pausado ? "Continuar contagem" : "Pausar contagem"}
            </button>
            <button className="pm-btn pm-btn-pri" onClick={atualizarAgora} disabled={atualizando}>
              {atualizando ? "Atualizando..." : "Atualizar agora"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="pagar-motoboy">
        <div className="pm-card pm-card-estreito">
          <p className="pm-erro">{erro}</p>
          <div className="pm-acoes">
            {!isAtendente && (
              <button className="pm-btn pm-btn-sec" onClick={() => navigate("/inicio")}>Voltar ao início</button>
            )}
            <button className="pm-btn pm-btn-pri" onClick={carregarInicial}>Tentar de novo</button>
          </div>
        </div>
      </div>
    );
  }

  // Atendente sem repasse na tela: só avisa e deixa gerar o QR Code do turno (sem relatório)
  if (isAtendente && !mostrandoPendentes) {
    return (
      <div className="pagar-motoboy">
        <h2 className="pm-titulo">Pagamento do motoboy</h2>

        <AlertaPix motoboys={motoboysPix} />

        <div className="pm-card pm-card-estreito">
          {aguardando.entregas > 0 ? (
            <p className="pm-info">
              ⏳ {aguardando.entregas} {aguardando.entregas === 1 ? "entrega" : "entregas"} do turno ({moeda(aguardando.valor)} bruto) ainda sem repasse gerado. Toque em "Gerar repasse do turno".
            </p>
          ) : (
            <p className="pm-dica">
              <strong>Nenhum repasse pendente.</strong> Não há motoboy para pagar agora.
            </p>
          )}

          <button className="pm-btn pm-btn-pri pm-btn-gerar" onClick={gerarRepasseAgora} disabled={gerando}>
            {gerando ? "Gerando..." : "Gerar repasse do turno"}
          </button>
          {aviso && <p className="pm-aviso">{aviso}</p>}

          <button className="pm-link" onClick={carregarInicial}>Atualizar</button>
        </div>
      </div>
    );
  }

  return (
    <div className="pagar-motoboy">
      <h2 className="pm-titulo">Pagamento do motoboy</h2>

      <AlertaPix motoboys={motoboysPix} />

      {mostrandoPendentes && repasse ? (
        <div className="pm-card pm-card-estreito">

          <div className="pm-resumo">
            <div>
              <span className="pm-rotulo">Motoboy</span>
              <strong>{repasse.nome_motorista || "MOTOBOY"}</strong>
            </div>
            <div>
              <span className="pm-rotulo">Dia</span>
              <strong>{formatarDia(diaDoRepasse(repasse))}</strong>
            </div>
            <div>
              <span className="pm-rotulo">Entregas</span>
              <strong>{qtdEntregas(repasse)}</strong>
            </div>
            <div>
              <span className="pm-rotulo">Total do Pix</span>
              <strong className="pm-valor">{moeda(repasse.valor_bruto)}</strong>
            </div>
          </div>
          <p className="pm-dica">
            Repasse ao motoboy {moeda(repasse.valor_liquido)} + comissão {moeda(repasse.valor_desconto)}
          </p>

          {repasse.pix_copia_e_cola ? (
            <>
              <div className="pm-qr">
                <QRCodeSVG value={repasse.pix_copia_e_cola} size={240} includeMargin />
              </div>
              <p className="pm-dica">Abra o app do seu banco, escolha Pix → Ler QR Code e pague.</p>
              <p className="pm-info" role="status" aria-live="polite">
                ⏳ Aguardando o pagamento. Esta tela confirma sozinha assim que o Mercado Pago aprovar o Pix.
              </p>
              <div className="pm-copia">
                <input readOnly value={repasse.pix_copia_e_cola} onFocus={(e) => e.target.select()} />
                <button className="pm-btn pm-btn-sec" onClick={copiar}>
                  {copiado ? "Copiado!" : "Copiar Pix"}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="pm-erro">
                Não foi possível gerar a cobrança Pix do Mercado Pago agora
                {repasse.erro_cobranca ? ` (${repasse.erro_cobranca})` : ""}.
              </p>
              <button className="pm-btn pm-btn-pri pm-btn-gerar" onClick={carregarInicial}>
                Tentar de novo
              </button>
            </>
          )}

          <div className="pm-acoes">
            <button className="pm-btn pm-btn-sec" onClick={voltarParaLista}>
              ← Voltar para a lista
            </button>
          </div>

          {!isAtendente && (
            <button className="pm-link" onClick={() => setVerHistorico(true)}>
              Ver relatório dos dias pagos
            </button>
          )}
        </div>
      ) : mostrandoPendentes ? (
        <div className="pm-card pml-card">
          <div className="pml-topo">
            <div>
              <span className="pm-rotulo">Repasses pendentes</span>
              <strong className="pm-subtitulo">
                {pendentes.length} {pendentes.length === 1 ? "repasse" : "repasses"} • {moeda(totaisPendentes.bruto)} no Pix
              </strong>
            </div>
            {aguardando.entregas > 0 && (
              <button className="pm-btn pm-btn-pri" onClick={gerarRepasseAgora} disabled={gerando}>
                {gerando ? "Gerando..." : "Gerar repasse do turno"}
              </button>
            )}
          </div>

          {aguardando.entregas > 0 && (
            <p className="pm-info">
              ⏳ {aguardando.entregas} {aguardando.entregas === 1 ? "entrega aberta" : "entregas abertas"} ({moeda(aguardando.valor)} bruto) ainda sem repasse gerado.
            </p>
          )}
          {aviso && <p className="pm-aviso">{aviso}</p>}

          <p className="pm-dica">Escolha qual repasse pagar. O QR Code abre na hora e a tela confirma sozinha quando o Mercado Pago aprovar.</p>

          <ul className="pml-lista">
            {pendentesOrdenados.map((r) => (
              <li key={r.id_repasse} className="pml-item">
                <dl className="pml-grade">
                  <div>
                    <dt>Motoboy</dt>
                    <dd>{r.nome_motorista || "MOTOBOY"}</dd>
                  </div>
                  <div>
                    <dt>Data do turno</dt>
                    <dd>{formatarDia(diaDoRepasse(r))}</dd>
                  </div>
                  <div>
                    <dt>Qtd. de entregas</dt>
                    <dd>{qtdEntregas(r)}</dd>
                  </div>
                  <div>
                    <dt>Valor bruto</dt>
                    <dd>{moeda(r.valor_bruto)}</dd>
                  </div>
                  <div>
                    <dt>Desconto ({pctDesconto(r).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%)</dt>
                    <dd>- {moeda(r.valor_desconto)}</dd>
                  </div>
                  <div className="pml-liquido">
                    <dt>Valor líquido</dt>
                    <dd>{moeda(r.valor_liquido)}</dd>
                  </div>
                </dl>
                <button className="pm-btn pm-btn-pri pml-pagar" onClick={() => abrirRepasse(r)}>
                  Pagar este repasse
                </button>
              </li>
            ))}
          </ul>

          {!isAtendente && (
            <div className="pm-acoes">
              <button className="pm-btn pm-btn-sec" onClick={() => navigate("/inicio")}>
                Voltar ao início
              </button>
            </div>
          )}

          {!isAtendente && (
            <button className="pm-link" onClick={() => setVerHistorico(true)}>
              Ver relatório dos dias pagos
            </button>
          )}
        </div>
      ) : (
        <div className="pm-card">
          {/* Topo: ações de navegação + gerar repasse */}
          <div className="pm-topo-rel">
            <div>
              <span className="pm-rotulo">Relatório financeiro</span>
              <strong className="pm-subtitulo">{rotuloPeriodo}</strong>
            </div>
            <div className="pm-acoes-topo">
              {pendentes.length > 0 && (
                <button className="pm-btn pm-btn-pri" onClick={() => setVerHistorico(false)}>
                  Voltar aos pendentes
                </button>
              )}
              <button className="pm-btn pm-btn-sec" onClick={() => navigate("/inicio")}>
                Voltar ao início
              </button>
            </div>
          </div>

          <button className="pm-btn pm-btn-pri pm-btn-gerar" onClick={gerarRepasseAgora} disabled={gerando}>
            {gerando ? "Gerando..." : "Gerar repasse do turno agora"}
          </button>
          {aviso && <p className="pm-aviso">{aviso}</p>}

          {/* Filtros */}
          <section className="pm-filtros" aria-label="Filtros do relatório">
            <div className="pm-filtros-grade">
              <label className="pm-campo">
                <span className="pm-rotulo">Período</span>
                <select value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
                  <option value="mes_atual">Este mês ({rotuloMes(mesAtualYM())})</option>
                  <option value="mes_anterior">Mês anterior ({rotuloMes(mesAnteriorYM())})</option>
                  <option value="mes">Escolher mês/ano</option>
                  <option value="custom">Período personalizado</option>
                  <option value="todos">Todos</option>
                </select>
              </label>

              {periodo === "mes" && (
                <label className="pm-campo">
                  <span className="pm-rotulo">Mês/ano</span>
                  <input type="month" value={mesEscolhido} onChange={(e) => setMesEscolhido(e.target.value)} />
                </label>
              )}

              {periodo === "custom" && (
                <>
                  <label className="pm-campo">
                    <span className="pm-rotulo">Data inicial</span>
                    <input type="date" value={dataIni} max={dataFim || undefined} onChange={(e) => setDataIni(e.target.value)} />
                  </label>
                  <label className="pm-campo">
                    <span className="pm-rotulo">Data final</span>
                    <input type="date" value={dataFim} min={dataIni || undefined} onChange={(e) => setDataFim(e.target.value)} />
                  </label>
                </>
              )}

              {opcoesMotoboy.length > 1 && (
                <label className="pm-campo">
                  <span className="pm-rotulo">Motoboy</span>
                  <select value={idMotorista} onChange={(e) => setIdMotorista(e.target.value)}>
                    <option value="">Todos</option>
                    {opcoesMotoboy.map((o) => (
                      <option key={o.id} value={o.id}>{o.nome}</option>
                    ))}
                  </select>
                </label>
              )}

              <label className="pm-campo pm-campo-busca">
                <span className="pm-rotulo">Buscar</span>
                <input
                  type="search"
                  placeholder="Nome, nº do repasse, dia ou valor"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                />
              </label>

              <label className="pm-campo">
                <span className="pm-rotulo">Valor pago de (R$)</span>
                <input type="text" inputMode="decimal" placeholder="0,00" value={valorMin} onChange={(e) => setValorMin(e.target.value)} />
              </label>
              <label className="pm-campo">
                <span className="pm-rotulo">até (R$)</span>
                <input type="text" inputMode="decimal" placeholder="999,99" value={valorMax} onChange={(e) => setValorMax(e.target.value)} />
              </label>
            </div>

            {(temFiltroExtra || periodo !== "mes_atual") && (
              <button className="pm-link pm-link-esq" onClick={limparFiltros}>Limpar filtros</button>
            )}
          </section>

          {erroPagos && <p className="pm-erro">{erroPagos}</p>}
          {pagos.length >= LIMITE_HISTORICO && (
            <p className="pm-aviso">
              Mostrando os {LIMITE_HISTORICO} pagamentos mais recentes. Use o filtro de período para ver o restante.
            </p>
          )}

          {/* Cards de resumo */}
          <div className={`pm-cards${loadingPagos ? " pm-carregando" : ""}`}>
            <div className="pm-mini pm-mini-destaque">
              <span className="pm-rotulo">Total pago no período</span>
              <strong className="pm-mini-valor">{moeda(resumo.pago)}</strong>
              <span className="pm-mini-sub">{resumo.pagamentos} {resumo.pagamentos === 1 ? "pagamento" : "pagamentos"}</span>
            </div>
            <div className="pm-mini">
              <span className="pm-rotulo">Total de entregas</span>
              <strong className="pm-mini-valor">{resumo.entregas}</strong>
              <span className="pm-mini-sub">no período filtrado</span>
            </div>
            <div className="pm-mini">
              <span className="pm-rotulo">Ticket médio por entrega</span>
              <strong className="pm-mini-valor">{moeda(resumo.ticket)}</strong>
              <span className="pm-mini-sub">valor pago ÷ entregas</span>
            </div>
            <div className="pm-mini">
              <span className="pm-rotulo">Retido (taxa/desconto)</span>
              <strong className="pm-mini-valor pm-mini-retido">{moeda(resumo.retido)}</strong>
              <span className="pm-mini-sub">bruto {moeda(resumo.bruto)}</span>
            </div>
          </div>

          {aguardando.entregas > 0 && (
            <p className="pm-info">
              ⏳ Aguardando fechamento: {aguardando.entregas} {aguardando.entregas === 1 ? "entrega" : "entregas"} ({moeda(aguardando.valor)} bruto) ainda sem repasse gerado.
            </p>
          )}

          {/* Gráfico */}
          <section className="pm-grafico" aria-label="Gráfico de pagamentos">
            <div className="pm-grafico-topo">
              <strong>{modoGrafico === "dia" ? (dadosGrafico.agruparMes ? "Pagamentos por mês" : "Pagamentos por dia") : "Comparativo por motoboy"}</strong>
              <div className="pm-seg" role="tablist">
                <button
                  role="tab"
                  aria-selected={modoGrafico === "dia"}
                  className={`pm-seg-btn${modoGrafico === "dia" ? " ativo" : ""}`}
                  onClick={() => setModoGrafico("dia")}
                >
                  Por dia
                </button>
                <button
                  role="tab"
                  aria-selected={modoGrafico === "motoboy"}
                  className={`pm-seg-btn${modoGrafico === "motoboy" ? " ativo" : ""}`}
                  onClick={() => setModoGrafico("motoboy")}
                >
                  Por motoboy
                </button>
              </div>
            </div>

            {pagosFiltrados.length === 0 ? (
              <p className="msg-vazia">{loadingPagos ? "Carregando..." : "Sem pagamentos neste filtro para montar o gráfico."}</p>
            ) : modoGrafico === "dia" ? (
              <>
                <div className="pm-barras-wrap">
                  <div className="pm-eixo">
                    <span>{moedaCurta(dadosGrafico.max)}</span>
                    <span>{moedaCurta(dadosGrafico.max / 2)}</span>
                    <span>R$ 0</span>
                  </div>
                  <div className="pm-barras" role="list">
                    {dadosGrafico.barras.map((b) => {
                      const altura = dadosGrafico.max > 0 ? Math.max((b.valor / dadosGrafico.max) * 100, 3) : 3;
                      const ativa = barraSel === b.chave;
                      return (
                        <button
                          key={b.chave}
                          role="listitem"
                          className={`pm-col${ativa ? " ativa" : ""}`}
                          onClick={() => setBarraSel(ativa ? null : b.chave)}
                          aria-label={`${b.titulo}: ${moeda(b.valor)}, ${b.entregas} entregas`}
                        >
                          <span className="pm-col-area">
                            {dadosGrafico.barras.length <= 7 && <span className="pm-col-valor">{moedaCurta(b.valor)}</span>}
                            <span className="pm-col-barra" style={{ height: `${altura}%` }} />
                          </span>
                          <span className="pm-col-rotulo">{b.rotulo}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <p className="pm-grafico-detalhe">
                  {barraAtiva
                    ? `${barraAtiva.titulo} • ${moeda(barraAtiva.valor)} • ${barraAtiva.entregas} ${barraAtiva.entregas === 1 ? "entrega" : "entregas"}`
                    : "Toque em uma barra para ver o valor e as entregas."}
                </p>
              </>
            ) : (
              <ul className="pm-hbarras">
                {porMotoboy.map((m) => (
                  <li key={m.chave}>
                    <div className="pm-hbarra-topo">
                      <span className="pm-hbarra-nome">{m.nome}</span>
                      <span className="pm-hbarra-valor">{moeda(m.valor)}</span>
                    </div>
                    <div className="pm-hbarra-trilho">
                      <div
                        className="pm-hbarra-preenchido"
                        style={{ width: `${maxMotoboy > 0 ? Math.max((m.valor / maxMotoboy) * 100, 2) : 2}%` }}
                      />
                    </div>
                    <span className="pm-mini-sub">
                      {m.entregas} {m.entregas === 1 ? "entrega" : "entregas"} • {m.pagamentos} {m.pagamentos === 1 ? "pagamento" : "pagamentos"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Exportar / compartilhar */}
          <div className="pm-export">
            <span className="pm-rotulo">Fechamento do período</span>
            <div className="pm-export-botoes">
              <button className="pm-btn pm-btn-sec" onClick={compartilharFechamento} disabled={pagosFiltrados.length === 0}>
                Compartilhar
              </button>
              <button className="pm-btn pm-btn-sec" onClick={copiarFechamento} disabled={pagosFiltrados.length === 0}>
                Copiar texto
              </button>
              <button className="pm-btn pm-btn-sec" onClick={baixarCsv} disabled={pagosFiltrados.length === 0}>
                Baixar CSV
              </button>
            </div>
            {msgExport && <p className="pm-aviso" role="status">{msgExport}</p>}
          </div>

          {/* Tabela */}
          {pagosFiltrados.length === 0 ? (
            <p className="msg-vazia">
              {loadingPagos
                ? "Carregando pagamentos..."
                : pagos.length > 0
                ? "Nenhum pagamento corresponde à busca ou à faixa de valor."
                : "Nenhum pagamento ao motoboy registrado neste período."}
            </p>
          ) : (
            <div className="pm-tabela-wrap">
              <table className="pm-tabela">
                <thead>
                  <tr>
                    <th>Dia</th>
                    <th>Motoboy</th>
                    <th>Entregas</th>
                    <th>Bruto</th>
                    <th>Desconto</th>
                    <th>Pago</th>
                    <th>Pago em</th>
                  </tr>
                </thead>
                <tbody>
                  {pagosFiltrados.map((r) => (
                    <tr key={r.id_repasse}>
                      <td>{formatarDia(diaDoRepasse(r))}</td>
                      <td>{r.nome_motorista}</td>
                      <td>{qtdEntregas(r)}</td>
                      <td>{moeda(r.valor_bruto)}</td>
                      <td>{moeda(r.valor_desconto)}</td>
                      <td><strong>{moeda(r.valor_liquido)}</strong></td>
                      <td>{formatarDataHora(r.pago_em)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={2}><strong>Total</strong></td>
                    <td><strong>{resumo.entregas}</strong></td>
                    <td><strong>{moeda(resumo.bruto)}</strong></td>
                    <td><strong>{moeda(resumo.retido)}</strong></td>
                    <td><strong>{moeda(resumo.pago)}</strong></td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default PagarMotoboy;