import React, { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import {
  getRepassesPendentes,
  getRepassesPagos,
  marcarRepassePago,
  processarRepassesAgora,
} from "../../api/Api";
import "./PagarMotoboy.css";

const moeda = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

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
const diaDoRepasse = (r) => r.data_turno || r.data_ref || r.criado_em;

function PagarMotoboy() {
  const navigate = useNavigate();
  const [pendentes, setPendentes] = useState([]);
  const [pagos, setPagos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [verHistorico, setVerHistorico] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [aviso, setAviso] = useState("");

  const carregar = useCallback(async () => {
    try {
      setLoading(true);
      setErro("");
      const [resPend, resPagos] = await Promise.all([
        getRepassesPendentes(),
        getRepassesPagos().catch(() => ({ data: [] })), // histórico não pode travar o QR
      ]);
      const listaPend = Array.isArray(resPend.data) ? resPend.data : [];
      setPendentes(listaPend);
      setPagos(Array.isArray(resPagos.data) ? resPagos.data : []);
      return listaPend;
    } catch (err) {
      console.error("Erro ao carregar repasses:", err);
      setErro(err.response?.data?.error || "Não foi possível carregar os repasses.");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const repasse = pendentes[0];

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(repasse.pix_copia_e_cola);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      setCopiado(false);
    }
  };

  const jaPaguei = async () => {
    if (!window.confirm(`Confirmar que você já pagou ${moeda(repasse.valor_liquido)} ao motoboy?`)) {
      return;
    }
    try {
      setSalvando(true);
      await marcarRepassePago(repasse.id_repasse);
      const restantes = pendentes.filter((p) => p.id_repasse !== repasse.id_repasse);
      if (restantes.length === 0) {
        navigate("/inicio");
        return;
      }
      setPendentes(restantes);
      carregar();
    } catch (err) {
      alert(err.response?.data?.error || "Não foi possível marcar como pago.");
    } finally {
      setSalvando(false);
    }
  };

  const gerarRepasseAgora = async () => {
    try {
      setGerando(true);
      setAviso("");
      await processarRepassesAgora();
      const listaPend = await carregar();
      if (listaPend && listaPend.length > 0) {
        setVerHistorico(false); // já mostra o QR Code do repasse gerado
      } else if (listaPend) {
        setAviso("Nenhum repasse novo para gerar agora. Não há entregas do turno pendentes.");
      }
    } catch (err) {
      setAviso(err.response?.data?.error || "Não foi possível gerar o repasse agora.");
    } finally {
      setGerando(false);
    }
  };

  const mostrandoQr = pendentes.length > 0 && !verHistorico;
  const totalPago = pagos.reduce((acc, r) => acc + Number(r.valor_liquido || 0), 0);

  if (loading) {
    return (
      <div className="pagar-motoboy">
        <div className="loading-inline">
          <div className="loading-spinner"></div>
        </div>
      </div>
    );
  }

  if (erro) {
    return (
      <div className="pagar-motoboy">
        <div className="pm-card">
          <p className="pm-erro">{erro}</p>
          <div className="pm-acoes">
            <button className="pm-btn pm-btn-sec" onClick={() => navigate("/inicio")}>Voltar ao início</button>
            <button className="pm-btn pm-btn-pri" onClick={carregar}>Tentar de novo</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pagar-motoboy">
      <h2 className="pm-titulo">Pagamento do motoboy</h2>

      {mostrandoQr ? (
        <div className="pm-card">
          {pendentes.length > 1 && (
            <p className="pm-contador">Repasse 1 de {pendentes.length} pendentes</p>
          )}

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
              <span className="pm-rotulo">Valor a pagar</span>
              <strong className="pm-valor">{moeda(repasse.valor_liquido)}</strong>
            </div>
          </div>

          {repasse.pix_copia_e_cola ? (
            <>
              <div className="pm-qr">
                <QRCodeSVG value={repasse.pix_copia_e_cola} size={240} includeMargin />
              </div>
              <p className="pm-dica">Abra o app do seu banco, escolha Pix → Ler QR Code e pague.</p>
              <div className="pm-copia">
                <input readOnly value={repasse.pix_copia_e_cola} onFocus={(e) => e.target.select()} />
                <button className="pm-btn pm-btn-sec" onClick={copiar}>
                  {copiado ? "Copiado!" : "Copiar Pix"}
                </button>
              </div>
            </>
          ) : (
            <p className="pm-erro">
              Não foi possível gerar o QR Code: a chave Pix do motoboy está inválida ou vazia.
              Peça para ele corrigir em "Meus Repasses & Pix".
            </p>
          )}

          <div className="pm-acoes">
            <button className="pm-btn pm-btn-sec" onClick={() => navigate("/inicio")} disabled={salvando}>
              Cancelar QR Code
            </button>
            <button
              className="pm-btn pm-btn-pri"
              onClick={jaPaguei}
              disabled={salvando || !repasse.pix_copia_e_cola}
            >
              {salvando ? "Salvando..." : "Já paguei"}
            </button>
          </div>

          <button className="pm-link" onClick={() => setVerHistorico(true)}>
            Ver relatório dos dias pagos
          </button>
        </div>
      ) : (
        <div className="pm-card">
          <div className="pm-topo-rel">
            <div>
              <span className="pm-rotulo">Total pago ({pagos.length === 1 ? "último repasse" : `últimos ${pagos.length} repasses`})</span>
              <strong className="pm-valor">{moeda(totalPago)}</strong>
            </div>
            <div className="pm-acoes-topo">
              {pendentes.length > 0 && (
                <button className="pm-btn pm-btn-pri" onClick={() => setVerHistorico(false)}>
                  Voltar ao QR Code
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

          {pagos.length === 0 ? (
            <p className="msg-vazia">Nenhum pagamento ao motoboy registrado ainda.</p>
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
                  {pagos.map((r) => (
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
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default PagarMotoboy;