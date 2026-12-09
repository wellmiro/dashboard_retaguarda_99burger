import React, { useState, useEffect } from "react";
import api from "../../api/Api";
import useRastreioMotoboy from "./useRastreioMotoboy";
import "./Motoboy.css";

function MotoboyHome({ onNavigate }) {
  const [online, setOnline] = useState(false);
  const [turno, setTurno] = useState(null);
  const [entregas, setEntregas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState("");

  const motoboy = JSON.parse(localStorage.getItem("motoboy") || "{}");

  // Envia o GPS do motoboy ao vivo enquanto estiver online ou com entrega em andamento
  const temEntregaEmAndamento = entregas.some((e) => e.status === "E");
  useRastreioMotoboy({
    ativo: online || temEntregaEmAndamento,
    apiUrl: api.defaults.baseURL,
    getToken: () =>
      localStorage.getItem("motoboy_token") ||
      localStorage.getItem("token") ||
      "",
  });

  const formatarMoeda = (valor) =>
    Number(valor || 0).toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
    });

  const formatarHora = (dataStr) => {
    if (!dataStr) return "--:--";
    const d = new Date(dataStr);
    if (isNaN(d.getTime())) return "--:--";
    return d.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Sao_Paulo",
    });
  };

  const buscarDados = async (silencioso = false) => {
    if (!silencioso) setAtualizando(true);
    try {
      const [resStatus, resEntregas] = await Promise.all([
        api.get("/motoboy/status"),
        api.get("/motoboy/entregas"),
      ]);
      setOnline(!!resStatus.data?.online);
      setTurno(resStatus.data?.turno || null);
      setEntregas(Array.isArray(resEntregas.data) ? resEntregas.data : []);
      setErro("");
    } catch (err) {
      console.error("Erro ao carregar dados do motoboy:", err);
      setErro("Não foi possível atualizar os dados agora.");
    } finally {
      setLoading(false);
      setAtualizando(false);
    }
  };

  useEffect(() => {
    buscarDados(true);
    const intervalo = setInterval(() => buscarDados(true), 20000);
    return () => clearInterval(intervalo);
  }, []);

  const handleToggleOnline = async () => {
    setToggling(true);
    setErro("");
    try {
      const novoStatus = !online;
      await api.post("/motoboy/status", { online: novoStatus });
      setOnline(novoStatus);
      await buscarDados(true);
    } catch (err) {
      setErro(
        err.response?.data?.error ||
          "Erro ao alterar status. Verifique o horário de funcionamento."
      );
    } finally {
      setToggling(false);
    }
  };

  const handleAtualizarStatusEntrega = async (idPedido, novoStatus) => {
    try {
      await api.put(`/motoboy/entregas/${idPedido}/status`, {
        status: novoStatus,
      });
      await buscarDados(true);
    } catch (err) {
      alert(err.response?.data?.error || "Erro ao atualizar entrega");
    }
  };

  const concluidas = entregas.filter((e) => e.status === "F");
  const emAndamento = entregas.filter((e) => e.status === "E");

  const bruto = concluidas.reduce(
    (acc, e) => acc + Number(e.vl_entrega || 0),
    0
  );
  const taxaSistema = bruto * 0.02;
  const liquido = bruto - taxaSistema;

  const urlMaps = (e) => {
    const endereco = [e.rua, e.numero, e.bairro, e.cidade, e.estado]
      .filter(Boolean)
      .join(", ");
    const destino =
      e.latitude && e.longitude
        ? e.latitude + "," + e.longitude
        : encodeURIComponent(endereco);
    return "https://google.com" + destino;
  };

  const urlWaze = (e) => {
    const endereco = [e.rua, e.numero, e.bairro, e.cidade, e.estado]
      .filter(Boolean)
      .join(", ");
    return e.latitude && e.longitude
      ? "https://waze.com" + e.latitude + "," + e.longitude + "&navigate=yes"
      : "https://waze.com" + encodeURIComponent(endereco) + "&navigate=yes";
  };

  const urlWhatsapp = (e) => {
    const fone = String(e.fone_cliente || "").replace(/\D/g, "");
    if (!fone) return null;
    const numero = fone.startsWith("55") ? fone : "55" + fone;
    return "https://wa.me" + numero;
  };

  if (loading) {
    return (
      <div className="mb-page">
        <div className="mb-wrap">
          <div className="mb-loading">Carregando seu turno...</div>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-page">
      <div className="mb-wrap">
        {/* Cabeçalho */}
        <header className="mb-topo">
          <div>
            <h1>Olá, {motoboy.nome || "Entregador"}</h1>
            <div className="mb-sub">
              <span>{motoboy.modelo_moto || "Moto não cadastrada"}</span>
              {motoboy.placa_moto && (
                <span className="mb-placa">{motoboy.placa_moto}</span>
              )}
            </div>
            {turno?.estabelecimento && (
              <div className="mb-loja">{turno.estabelecimento}</div>
            )}
          </div>
        </header>

        {/* Botão Online / Offline */}
        <button
          type="button"
          className={`mb-status ${online ? "on" : "off"}`}
          onClick={handleToggleOnline}
          disabled={toggling}
        >
          <span className="mb-power">⏻</span>
          <span className="mb-status-txt">
            <strong>{online ? "Você está Online" : "Você está Offline"}</strong>
            <span>
              {toggling
                ? "Atualizando status..."
                : online
                ? "GPS ativo • Toque para encerrar o turno"
                : "Toque para ficar online e receber entregas"}
            </span>
          </span>
        </button>

        {erro && <div className="mb-erro-box">{erro}</div>}

        {turno?.horario_abertura && (
          <div className="mb-janela">
            Turno de {String(turno.horario_abertura).slice(0, 5)} às{" "}
            {String(turno.horario_fechamento).slice(0, 5)}
          </div>
        )}

        {/* Cards de Números */}
        <div className="mb-grid">
          <div
            className="mb-card mb-num"
            onClick={() => onNavigate && onNavigate("entregas")}
            style={{ cursor: "pointer" }}
          >
            <span className="rotulo">Entregas concluídas</span>
            <span className="valor">{concluidas.length}</span>
            <span className="nota">Ver detalhes →</span>
          </div>

          <div
            className="mb-card mb-num andamento"
            onClick={() => onNavigate && onNavigate("entregas")}
            style={{ cursor: "pointer" }}
          >
            <span className="rotulo">Em andamento</span>
            <span className="valor">{emAndamento.length}</span>
            <span className="nota">Na rua agora</span>
          </div>

          <div
            className="mb-card mb-num"
            onClick={() => onNavigate && onNavigate("repasses")}
            style={{ cursor: "pointer" }}
          >
            <span className="rotulo">Bruto do turno</span>
            <span className="valor">{formatarMoeda(bruto)}</span>
            <span className="nota">Ver extrato →</span>
          </div>

          <div
            className="mb-card mb-num destaque"
            onClick={() => onNavigate && onNavigate("repasses")}
            style={{ cursor: "pointer" }}
          >
            <span className="rotulo">Líquido a receber</span>
            <span className="valor">{formatarMoeda(liquido)}</span>
            <span className="nota">
              Descontados 2% ({formatarMoeda(taxaSistema)})
            </span>
          </div>
        </div>

        {/* Lista de Entregas */}
        <div className="mb-secao-topo">
          <h2>Entregas do turno</h2>
          <button
            type="button"
            className={`mb-btn-atualizar ${atualizando ? "girando" : ""}`}
            onClick={() => buscarDados(false)}
            disabled={atualizando}
          >
            <span>↻</span> Atualizar
          </button>
        </div>

        {entregas.length === 0 ? (
          <div className="mb-card mb-vazio">
            Nenhuma entrega vinculada a este turno ainda.
          </div>
        ) : (
          <ul className="mb-lista">
            {entregas.map((e) => {
              const endereco = [
                e.rua,
                e.numero,
                e.complemento,
                e.bairro,
                e.cidade,
              ]
                .filter(Boolean)
                .join(", ");
              const finalizada = e.status === "F";
              const zap = urlWhatsapp(e);

              return (
                <li
                  key={e.id_pedido}
                  className={`mb-entrega ${finalizada ? "fim" : "andamento"}`}
                >
                  <div className="mb-entrega-topo">
                    <span className="mb-pedido">Pedido #{e.id_pedido}</span>
                    <span
                      className={`mb-badge ${finalizada ? "fim" : "andamento"}`}
                    >
                      {finalizada ? "Finalizada" : "Em entrega"}
                    </span>
                    <span className="mb-hora">{formatarHora(e.dt_pedido)}</span>
                  </div>

                  <strong className="mb-cliente">
                    {e.nome_cliente || "Cliente"}
                  </strong>

                  {endereco && <div className="mb-endereco">{endereco}</div>}
                  {e.referencia && (
                    <div className="mb-endereco">Ref: {e.referencia}</div>
                  )}

                  <div className="mb-chips">
                    <span className="mb-chip taxa">
                      Taxa {formatarMoeda(e.vl_entrega)}
                    </span>
                    {e.forma_pagamento && (
                      <span className="mb-chip">{e.forma_pagamento}</span>
                    )}
                    <span className="mb-chip">
                      Pedido {formatarMoeda(e.vl_total)}
                    </span>
                  </div>

                  {!finalizada && (
                    <div className="mb-acoes">
                      <a
                        href={urlMaps(e)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mb-acao"
                      >
                        Maps
                      </a>

                      <a
                        href={urlWaze(e)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mb-acao waze"
                      >
                        Waze
                      </a>

                      {zap && (
                        <a
                          href={zap}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mb-acao zap"
                        >
                          WhatsApp
                        </a>
                      )}

                      <button
                        type="button"
                        className="mb-acao"
                        style={{
                          background: "#059669",
                          borderColor: "#10b981",
                          color: "#fff",
                          cursor: "pointer",
                        }}
                        onClick={() =>
                          handleAtualizarStatusEntrega(e.id_pedido, "F")
                        }
                      >
                        Finalizar entrega
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

export default MotoboyHome;
