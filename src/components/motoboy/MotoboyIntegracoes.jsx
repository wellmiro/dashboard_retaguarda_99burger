// src/components/motoboy/MotoboyIntegracoes.jsx
import React, { useCallback, useEffect, useRef, useState } from "react";
import { FaPlug, FaSyncAlt, FaLink, FaCheckCircle } from "react-icons/fa";
import api from "../../api/Api";
import "./Motoboy.css";
import "./MotoboyIntegracoes.css";

/* ------------------------------------------------------------------ */
/* Rotas do motoboy (via api, com o token do motoboy logado)           */
/* ------------------------------------------------------------------ */
const getStatusMercadoPago = () => api.get("/motoboy/integracoes/mercadopago/status");
const getLinkConexaoMercadoPago = () => api.get("/motoboy/integracoes/mercadopago/conectar");
const desconectarMercadoPago = () => api.delete("/motoboy/integracoes/mercadopago");

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const primeiro = (obj, chaves) => {
  for (const k of chaves) {
    if (obj && obj[k]) return obj[k];
  }
  return "";
};

// Aceita "2026-12-15T10:00:00Z" e também "2026-12-15 10:00:00" (Safari não lê o segundo formato)
const dataHoraBR = (v) => {
  if (!v) return "";
  const d = new Date(String(v).includes("T") ? v : String(v).replace(" ", "T"));
  return isNaN(d) ? String(v) : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

const lerStatus = (data) => {
  const d = data || {};
  const id = primeiro(d, ["mp_user_id", "user_id"]);
  const conectado = typeof d.conectado === "boolean" ? d.conectado : Boolean(id);
  return {
    conectado,
    mp_user_id: id ? String(id) : "",
    desde: primeiro(d, ["conectado_em", "data_conexao", "dt_conexao", "connected_at", "criado_em", "atualizado_em"]),
  };
};

/* ------------------------------------------------------------------ */
/* Componente                                                          */
/* ------------------------------------------------------------------ */
export default function MotoboyIntegracoes() {
  const [status, setStatus] = useState({ conectado: false, mp_user_id: "", desde: "" });
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState("");
  const [conectando, setConectando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [desconectando, setDesconectando] = useState(false);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const mostrarToast = useCallback((tipo, texto) => {
    clearTimeout(toastTimer.current);
    setToast({ tipo, texto });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const carregar = useCallback(async (manual = false) => {
    if (manual) setAtualizando(true);
    try {
      const res = await getStatusMercadoPago();
      setStatus(lerStatus(res.data));
      setErro("");
    } catch (e) {
      setErro(e.response?.data?.error || "Não foi possível consultar a integração com o Mercado Pago.");
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, []);

  useEffect(() => {
    carregar();

    // Voltou do Mercado Pago com ?mp=ok / ?mp=erro (o nome do parâmetro depende do backend)
    const params = new URLSearchParams(window.location.search);
    const retorno = String(params.get("mp") || params.get("mercadopago") || "").toLowerCase();
    if (retorno) {
      if (["ok", "sucesso", "success", "conectado"].includes(retorno)) {
        mostrarToast("ok", "Conta Mercado Pago conectada.");
      } else if (["erro", "error", "falha"].includes(retorno)) {
        mostrarToast("erro", "Não foi possível conectar o Mercado Pago. Tente de novo.");
      }
      window.history.replaceState({}, "", window.location.pathname);
    }

    const aoVoltar = () => {
      if (document.visibilityState === "visible") carregar();
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      clearTimeout(toastTimer.current);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [carregar, mostrarToast]);

  const conectar = async () => {
    setConectando(true);
    try {
      const res = await getLinkConexaoMercadoPago();
      const url = res.data?.url || res.data?.link || res.data?.auth_url;
      if (!url) throw new Error("sem link");
      window.location.href = url; // fluxo oficial de autorização do Mercado Pago
    } catch (e) {
      mostrarToast("erro", e.response?.data?.error || "Não foi possível gerar o link de conexão.");
      setConectando(false);
    }
  };

  const desconectar = async () => {
    setDesconectando(true);
    try {
      await desconectarMercadoPago();
      setConfirmando(false);
      await carregar();
      mostrarToast("ok", "Conta Mercado Pago desconectada.");
    } catch (e) {
      mostrarToast("erro", e.response?.data?.error || "Não foi possível desconectar agora.");
    } finally {
      setDesconectando(false);
    }
  };

  /* ---------------- render ---------------- */
  if (carregando) {
    return (
      <div className="mb-page mbi">
        <div className="mb-wrap" aria-busy="true" aria-live="polite">
          <div className="mbi-skel" />
          <div className="mbi-skel alto" />
        </div>
      </div>
    );
  }

  return (
    <div className="mb-page mbi">
      <div className="mb-wrap">
        <header className="mbi-head">
          <div>
            <h1>Integrações</h1>
            <p className="mbi-sub">Conecte sua conta para receber os repasses das entregas.</p>
          </div>
          <button
            type="button"
            className={`mbi-icon-btn ${atualizando ? "girando" : ""}`}
            onClick={() => carregar(true)}
            disabled={atualizando}
            aria-label="Atualizar"
          >
            <FaSyncAlt />
          </button>
        </header>

        {erro && (
          <>
            <div className="mb-erro-box">{erro}</div>
            <button type="button" className="mb-btn" onClick={() => carregar(true)}>Tentar de novo</button>
          </>
        )}

        <section className="mb-card mbi-card" aria-labelledby="mbi-mp-titulo">
          <div className="mbi-topo">
            <span className="mbi-icone"><FaPlug aria-hidden="true" /></span>
            <div className="mbi-topo-texto">
              <h2 id="mbi-mp-titulo">Mercado Pago</h2>
              <small>É por ela que você recebe o fechamento do turno via Pix.</small>
            </div>
            <span className={`mbi-status ${status.conectado ? "on" : "off"}`}>
              {status.conectado ? "Conectado" : "Não conectado"}
            </span>
          </div>

          {status.conectado ? (
            <>
              <dl className="mbi-dados">
                <div>
                  <dt>ID da conta vinculada</dt>
                  <dd className="mbi-num">{status.mp_user_id || "—"}</dd>
                </div>
                <div>
                  <dt>Conectada em</dt>
                  <dd>{dataHoraBR(status.desde) || "—"}</dd>
                </div>
              </dl>

              <p className="mbi-ok">
                <FaCheckCircle aria-hidden="true" /> Seus repasses são enviados para essa conta.
              </p>

              {confirmando ? (
                <div className="mbi-confirma" role="alertdialog" aria-labelledby="mbi-conf-t">
                  <strong id="mbi-conf-t">Desconectar sua conta Mercado Pago?</strong>
                  <p>
                    Sem conta conectada você não recebe repasses: as entregas ficam para o próximo fechamento,
                    depois que você conectar de novo.
                  </p>
                  <div className="mb-linha-botoes">
                    <button type="button" className="mb-btn" onClick={() => setConfirmando(false)} disabled={desconectando}>
                      Cancelar
                    </button>
                    <button type="button" className="mb-btn mbi-perigo" onClick={desconectar} disabled={desconectando}>
                      {desconectando ? "Desconectando…" : "Sim, desconectar"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mb-linha-botoes">
                  <button type="button" className="mb-btn mbi-perigo-borda" onClick={() => setConfirmando(true)}>
                    Desconectar
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <p className="mbi-texto">
                Conecte sua conta do Mercado Pago para receber os pagamentos. Você será levado ao site oficial
                do Mercado Pago para autorizar e volta para cá em seguida.
              </p>
              <div className="mb-linha-botoes">
                <button type="button" className="mb-btn primario mbi-conectar" onClick={conectar} disabled={conectando}>
                  <FaLink aria-hidden="true" /> {conectando ? "Abrindo Mercado Pago…" : "Conectar com Mercado Pago"}
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {toast && <div className={`mb-toast ${toast.tipo}`} role="status">{toast.texto}</div>}
    </div>
  );
}