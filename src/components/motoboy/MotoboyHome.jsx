import React, { useState, useEffect } from "react";
import api from "../../api/Api";
import useRastreioMotoboy from "./useRastreioMotoboy";
import "./Motoboy.css";
import "./Style.css";



function MotoboyHome({ onNavigate }) {
  const [online, setOnline] = useState(false);
  const [turno, setTurno] = useState(null);
  const [entregas, setEntregas] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toggling, setToggling] = useState(false);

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

  const buscarDados = async () => {
    try {
      const [resStatus, resEntregas] = await Promise.all([
        api.get("/motoboy/status"),
        api.get("/motoboy/entregas"),
      ]);
      setOnline(!!resStatus.data?.online);
      setTurno(resStatus.data?.turno || null);
      setEntregas(Array.isArray(resEntregas.data) ? resEntregas.data : []);
    } catch (err) {
      console.error("Erro ao carregar dados do motoboy:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    buscarDados();
    const intervalo = setInterval(buscarDados, 20000);
    return () => clearInterval(intervalo);
  }, []);

  const handleToggleOnline = async () => {
    setToggling(true);
    try {
      const novoStatus = !online;
      await api.post("/motoboy/status", { online: novoStatus });
      setOnline(novoStatus);
      await buscarDados();
    } catch (err) {
      alert(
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
      await buscarDados();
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

  const abrirMaps = (e) => {
    const endereco = [e.rua, e.numero, e.bairro, e.cidade, e.estado]
      .filter(Boolean)
      .join(", ");
    const destino =
      e.latitude && e.longitude
        ? e.latitude + "," + e.longitude
        : encodeURIComponent(endereco);
    window.open(
      "https://google.com" + destino,
      "_blank"
    );
  };

  const abrirWaze = (e) => {
    const endereco = [e.rua, e.numero, e.bairro, e.cidade, e.estado]
      .filter(Boolean)
      .join(", ");
    const url =
      e.latitude && e.longitude
        ? "https://waze.com" + e.latitude + "," + e.longitude + "&navigate=yes"
        : "https://waze.com" + encodeURIComponent(endereco) + "&navigate=yes";
    window.open(url, "_blank");
  };

  const abrirWhatsapp = (e) => {
    const fone = String(e.fone_cliente || "").replace(/\D/g, "");
    if (!fone) {
      alert("Telefone do cliente não cadastrado neste pedido.");
      return;
    }
    const numero = fone.startsWith("55") ? fone : "55" + fone;
    window.open("https://wa.me" + numero, "_blank");
  };

  if (loading) {
    return <div className="mb-loading">Carregando seu turno...</div>;
  }

  return (
    <div className="mb-home">
      <div className="mb-header">
        <div>
          <h2>Bom dia, {motoboy.nome || "Entregador"}</h2>
          <span className="mb-sub">
            {motoboy.modelo_moto || "Moto não cadastrada"}
            {motoboy.placa_moto ? ` • ${motoboy.placa_moto}` : ""}
          </span>
        </div>
        {turno?.estabelecimento && (
          <span className="mb-loja-badge">{turno.estabelecimento}</span>
        )}
      </div>

      {/* Card Status Online/Offline */}
      <div className={`mb-status-card ${online ? "is-online" : "is-offline"}`}>
        <div className="mb-status-info">
          <div className="mb-status-dot-wrap">
            <span className="mb-status-dot" />
            <strong>{online ? "Você está Online" : "Offline"}</strong>
          </div>
          <p>
            {online
              ? "Pronto para receber entregas. Seu GPS está sendo atualizado."
              : "Toque para ficar online."}
          </p>
          {turno?.horario_abertura && (
            <small>
              Turno de {String(turno.horario_abertura).slice(0, 5)} às{" "}
              {String(turno.horario_fechamento).slice(0, 5)}
            </small>
          )}
        </div>
        <button
          className={`mb-toggle-btn ${online ? "btn-off" : "btn-on"}`}
          onClick={handleToggleOnline}
          disabled={toggling}
        >
          {toggling ? "..." : online ? "Ficar Offline" : "Ficar Online"}
        </button>
      </div>

      {/* KPIs do Turno */}
      <div className="mb-kpis">
        <div className="mb-kpi-card">
          <span className="mb-kpi-label">Entregas concluídas</span>
          <strong className="mb-kpi-value">{concluidas.length}</strong>
          <button
            className="mb-kpi-link"
            onClick={() => onNavigate && onNavigate("entregas")}
          >
            Ver detalhes
          </button>
        </div>

        <div className="mb-kpi-card">
          <span className="mb-kpi-label">Em andamento</span>
          <strong className="mb-kpi-value mb-orange">{emAndamento.length}</strong>
          <button
            className="mb-kpi-link"
            onClick={() => onNavigate && onNavigate("entregas")}
          >
            Ver detalhes
          </button>
        </div>

        <div className="mb-kpi-card">
          <span className="mb-kpi-label">Bruto</span>
          <strong className="mb-kpi-value">{formatarMoeda(bruto)}</strong>
          <button
            className="mb-kpi-link"
            onClick={() => onNavigate && onNavigate("repasses")}
          >
            Extrato
          </button>
        </div>

        <div className="mb-kpi-card mb-kpi-highlight">
          <span className="mb-kpi-label">Líquido a receber</span>
          <strong className="mb-kpi-value mb-green">
            {formatarMoeda(liquido)}
          </strong>
          <small className="mb-kpi-hint">
            já descontados 2% ({formatarMoeda(taxaSistema)})
          </small>
          <button
            className="mb-kpi-link"
            onClick={() => onNavigate && onNavigate("repasses")}
          >
            Ver repasses
          </button>
        </div>
      </div>

      {/* Lista de Entregas do Turno */}
      <div className="mb-section">
        <div className="mb-section-header">
          <h3>Entregas do turno</h3>
          <button className="mb-refresh-btn" onClick={buscarDados}>
            Atualizar
          </button>
        </div>

        {entregas.length === 0 ? (
          <div className="mb-empty">
            Nenhuma entrega vinculada a este turno ainda.
          </div>
        ) : (
          <div className="mb-entregas-list">
            {entregas.map((e) => {
              const endereco = [e.rua, e.numero, e.complemento, e.bairro, e.cidade]
                .filter(Boolean)
                .join(", ");
              const finalizada = e.status === "F";

              return (
                <div
                  key={e.id_pedido}
                  className={`mb-entrega-card ${finalizada ? "is-done" : ""}`}
                >
                  <div className="mb-entrega-top">
                    <span className="mb-pedido-num">Pedido #{e.id_pedido}</span>
                    <span className={`mb-badge ${finalizada ? "done" : "active"}`}>
                      {finalizada ? "Finalizada" : "Em entrega"}
                    </span>
                    <span className="mb-hora">{formatarHora(e.dt_pedido)}</span>
                  </div>

                  <div className="mb-entrega-body">
                    <div className="mb-cliente">{e.nome_cliente || "Cliente"}</div>
                    {endereco && <div className="mb-endereco">{endereco}</div>}
                    {e.referencia && (
                      <div className="mb-ref">Ref: {e.referencia}</div>
                    )}
                    <div className="mb-meta">
                      <span>Taxa {formatarMoeda(e.vl_entrega)}</span>
                      {e.forma_pagamento && <span>• {e.forma_pagamento}</span>}
                      <span>• Total do pedido {formatarMoeda(e.vl_total)}</span>
                    </div>
                  </div>

                  {!finalizada && (
                    <div className="mb-entrega-actions">
                      <button
                        className="mb-act-btn maps"
                        onClick={() => abrirMaps(e)}
                      >
                        Maps
                      </button>
                      <button
                        className="mb-act-btn waze"
                        onClick={() => abrirWaze(e)}
                      >
                        Waze
                      </button>
                      <button
                        className="mb-act-btn finish"
                        onClick={() =>
                          handleAtualizarStatusEntrega(e.id_pedido, "F")
                        }
                      >
                        Finalizar entrega
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default MotoboyHome;

