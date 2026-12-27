// src/components/motoboy/MotoboyHome.jsx
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FaPowerOff, FaSyncAlt, FaMapMarkerAlt, FaWaze, FaWhatsapp } from "react-icons/fa";
import { getMeuPerfilMotoboy, alterarStatusMotoboy } from "../../api/Motoboy";
import api from "../../api/Api";
import useRastreioMotoboy from "./useRastreioMotoboy";
import FinalizarEntrega from "./FinalizarEntrega";
import { porOrdemDeEntrada } from "./ordenarEntregas";
import "./Motoboy.css";

const brl = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const primeiroNome = (n) => String(n || "").trim().split(/\s+/)[0] || "";

const saudacao = () => {
  const h = new Date().getHours();
  if (h < 12) return "Bom dia";
  if (h < 18) return "Boa tarde";
  return "Boa noite";
};

const hora = (dt) => {
  const d = new Date(dt);
  return isNaN(d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};

const coordsValidas = (lat, lng) => {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
  if (Math.abs(la) > 90 || Math.abs(ln) > 180 || (la === 0 && ln === 0)) return null;
  return { lat: la, lng: ln };
};

// Localização resolvida pelo servidor; senão, o pino gravado em pedido.rota.
// Nunca monta link pelo texto do endereço (pode cair em rua de mesmo nome em outra cidade).
const coordsDoPedido = (e) => {
  const c = e.localizacao && coordsValidas(e.localizacao.lat, e.localizacao.lng);
  if (c) return c;
  const m = String(e.rota || "").match(/[?&]q=(-?\d+(?:\.\d+)?)(?:%2C|,)\s*(-?\d+(?:\.\d+)?)/i);
  return m ? coordsValidas(m[1], m[2]) : null;
};

const linkMaps = ({ lat, lng }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
const linkWaze = ({ lat, lng }) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;
const linkWhats = (fone) => {
  let d = String(fone || "").replace(/\D/g, "");
  if (!d) return null;
  if (d.length <= 11) d = "55" + d;
  return "https://wa.me/" + d;
};

export default function MotoboyHome() {
  const [dados, setDados] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [alternando, setAlternando] = useState(false);
  const [erro, setErro] = useState("");
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const pedidoCargaRef = useRef(0); // ignora respostas antigas que chegam atrasadas

  const onlineAtual = dados?.motorista?.status_trabalho === "online";
  const temEntregaEmAndamento = (dados?.entregas || []).some((e) => e.status === "E");

  useRastreioMotoboy({
    ativo: onlineAtual || temEntregaEmAndamento,
    apiUrl: api.defaults.baseURL,
    getToken: () =>
      localStorage.getItem("motoboy_token") ||
      localStorage.getItem("token") ||
      "",
  });

  const mostrarToast = useCallback((tipo, texto) => {
    clearTimeout(toastTimer.current);
    setToast({ tipo, texto });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setAtualizando(true);
    const carga = ++pedidoCargaRef.current;
    try {
      const { data } = await getMeuPerfilMotoboy();
      if (carga !== pedidoCargaRef.current) return;
      setDados(data);
      setErro("");
    } catch (e) {
      if (!silencioso) {
        setErro(e.response?.data?.error || "Não foi possível carregar seu turno.");
      }
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    const timer = setInterval(() => carregar(true), 30000);
    return () => {
      clearInterval(timer);
      clearTimeout(toastTimer.current);
    };
  }, [carregar]);

  const alternarStatus = async () => {
    if (!dados || alternando) return;
    const anterior = dados.motorista.status_trabalho;
    const novo = anterior === "online" ? "offline" : "online";

    setAlternando(true);
    setDados((d) => ({ ...d, motorista: { ...d.motorista, status_trabalho: novo } }));
    try {
      const { data } = await alterarStatusMotoboy(novo);
      // Recarrega na hora para mostrar os pedidos que acabou de assumir.
      if (novo === "online") await carregar(true);
      if (data?.aviso) mostrarToast("aviso", data.aviso);
      else mostrarToast("ok", novo === "online" ? "Você está online." : "Você ficou offline.");
    } catch (e) {
      setDados((d) => ({ ...d, motorista: { ...d.motorista, status_trabalho: anterior } }));
      mostrarToast("erro", e.response?.data?.error || "Não foi possível alterar o status.");
    } finally {
      setAlternando(false);
    }
  };

  if (carregando) {
    return (
      <div className="mb-page">
        <div className="mb-loading">Carregando seu turno…</div>
      </div>
    );
  }

  if (!dados) {
    return (
      <div className="mb-page">
        <div className="mb-wrap">
          <div className="mb-erro-box">{erro || "Não foi possível carregar seus dados."}</div>
          <button className="mb-btn" onClick={() => carregar()}>Tentar de novo</button>
        </div>
      </div>
    );
  }

  const { motorista, estabelecimento, turno, entregas = [] } = dados;
  const online = motorista.status_trabalho === "online";
  const semPix = !String(motorista.chave_pix || "").trim();
  const moto = [motorista.modelo_moto, motorista.placa].filter(Boolean);
  const fila = [...entregas].sort(porOrdemDeEntrada);

  return (
    <div className="mb-page">
      <div className="mb-wrap">
        <header>
          <div className="mb-topo">
            <div>
              <h1>{saudacao()}, {primeiroNome(motorista.nome)}</h1>
              <div className="mb-sub">
                {motorista.modelo_moto && <span>{motorista.modelo_moto}</span>}
                {motorista.placa && <span className="mb-placa">{motorista.placa}</span>}
                {moto.length === 0 && <span>Moto não cadastrada</span>}
              </div>
              {estabelecimento?.nome && <div className="mb-loja">{estabelecimento.nome}</div>}
            </div>
          </div>
        </header>

        <button
          type="button"
          className={`mb-status ${online ? "on" : "off"}`}
          onClick={alternarStatus}
          disabled={alternando}
          aria-pressed={online}
        >
          <span className="mb-power"><FaPowerOff /></span>
          <span className="mb-status-txt">
            <strong>{online ? "Online" : "Offline"}</strong>
            <span>{online ? "Recebendo entregas. Toque para ficar offline." : "Toque para ficar online."}</span>
          </span>
        </button>

        {semPix && (
          <div className="mb-aviso">
            <span>Você ainda não cadastrou sua chave Pix. Sem ela não dá para pagar seus repasses.</span>
            <Link to="/motoboy-repasses">Cadastrar chave Pix</Link>
          </div>
        )}

        {erro && <div className="mb-erro-box">{erro}</div>}

        {turno?.janela && (
          <p className="mb-janela">Turno de {turno.janela.inicio} às {turno.janela.fim}</p>
        )}

        <section className="mb-grid">
          <Link className="mb-card mb-num mb-clickable" to="/motoboy-entregas?aba=concluidas" style={{ textDecoration: "none" }}>
            <span className="rotulo">Entregas concluídas</span>
            <span className="valor">{turno.qtd_entregas_concluidas}</span>
          </Link>
          <Link className="mb-card mb-num andamento mb-clickable" to="/motoboy-entregas?aba=andamento" style={{ textDecoration: "none" }}>
            <span className="rotulo">Em andamento</span>
            <span className="valor">{turno.qtd_entregas_andamento}</span>
          </Link>
          <Link className="mb-card mb-num mb-clickable" to="/motoboy-entregas?aba=concluidas" style={{ textDecoration: "none" }}>
            <span className="rotulo">Bruto</span>
            <span className="valor">{brl(turno.valor_bruto_turno)}</span>
          </Link>
          <Link className="mb-card mb-num destaque mb-clickable" to="/motoboy-repasses" style={{ textDecoration: "none" }}>
            <span className="rotulo">Líquido a receber</span>
            <span className="valor">{brl(turno.valor_liquido_turno)}</span>
            <span className="nota">já descontados 2% ({brl(turno.valor_desconto_turno)})</span>
          </Link>
        </section>

        <div className="mb-secao-topo">
          <h2>Entregas do turno</h2>
          <button
            type="button"
            className={`mb-btn-atualizar ${atualizando ? "girando" : ""}`}
            onClick={() => carregar()}
            disabled={atualizando}
          >
            <FaSyncAlt /> Atualizar
          </button>
        </div>

        {entregas.length === 0 ? (
          <div className="mb-card mb-vazio">
            Nenhuma entrega neste turno ainda. Fique online para receber.
          </div>
        ) : (
          <ul className="mb-lista">
            {fila.map((e) => {
              const finalizada = e.status === "F";
              const zap = linkWhats(e.fone_cliente);
              const coords = coordsDoPedido(e);
              return (
                <li key={e.id_pedido} className={`mb-entrega ${finalizada ? "fim" : "andamento"}`}>
                  <div className="mb-entrega-topo">
                    <span className="mb-pedido">Pedido #{e.id_pedido}</span>
                    <span className={`mb-badge ${finalizada ? "fim" : "andamento"}`}>
                      {finalizada ? "Finalizada" : "Em andamento"}
                    </span>
                    <span className="mb-hora">{hora(e.dt_pedido)}</span>
                  </div>

                  <strong className="mb-cliente">{e.nome_cliente || "Cliente"}</strong>
                  {e.endereco_entrega && <p className="mb-endereco">{e.endereco_entrega}</p>}

                  <div className="mb-chips">
                    <span className="mb-chip taxa">Taxa {brl(e.vl_entrega)}</span>
                    {e.forma_pagamento && <span className="mb-chip">{e.forma_pagamento}</span>}
                    <span className="mb-chip">Pedido {brl(e.vl_total)}</span>
                  </div>

                  {!finalizada && !coords && (
                    <p className="mb-endereco">
                      {e.localizacao?.aviso || "Sem localização no mapa. Confirme o endereço com o cliente."}
                    </p>
                  )}

                  {!finalizada && (
                    <div className="mb-acoes">
                      {coords && (
                        <>
                          <a className="mb-acao" href={linkMaps(coords)} target="_blank" rel="noopener noreferrer">
                            <FaMapMarkerAlt /> Maps
                          </a>
                          <a className="mb-acao waze" href={linkWaze(coords)} target="_blank" rel="noopener noreferrer">
                            <FaWaze /> Waze
                          </a>
                        </>
                      )}
                      {zap && (
                        <a
                          className="mb-acao zap"
                          href={zap}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <FaWhatsapp /> WhatsApp
                        </a>
                      )}
                    </div>
                  )}

                  {!finalizada && (
                    <FinalizarEntrega
                      pedido={e}
                      onFinalizado={async () => {
                        setDados((d) => ({
                          ...d,
                          entregas: d.entregas.map((x) => (x.id_pedido === e.id_pedido ? { ...x, status: "F" } : x)),
                        }));
                        mostrarToast("ok", `Pedido #${e.id_pedido} finalizado.`);
                        await carregar();
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {toast && (
          <div className={`mb-toast ${toast.tipo}`} role="status">
            {toast.texto}
          </div>
        )}
      </div>
    </div>
  );
}