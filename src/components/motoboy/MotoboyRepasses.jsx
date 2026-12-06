import React, { useEffect, useState, useCallback } from "react";
import { FaKey, FaCheckCircle, FaClock, FaExclamationTriangle, FaMotorcycle, FaSave } from "react-icons/fa";
import {
  getDadosMotoboy,
  salvarChavePixMotoboy,
  getRepassesMotoboy,
} from "../../api/Motoboy";
import "./Motoboy.css";

const moeda = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const dataBR = (v) => {
  if (!v) return "—";
  const s = String(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(v);
  return isNaN(d) ? "—" : d.toLocaleDateString("pt-BR");
};

const dataHoraBR = (v) => {
  if (!v) return "";
  const d = new Date(v);
  return isNaN(d) ? "" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

const STATUS = {
  PAGO: { rotulo: "Pago", classe: "pago" },
  PENDENTE_PAGAMENTO: { rotulo: "Aguardando pagamento", classe: "pendente" },
  PROCESSANDO: { rotulo: "Processando", classe: "pendente" },
  ERRO: { rotulo: "Erro no repasse", classe: "erro" },
};

export default function MotoboyRepasses() {
  const [chavePix, setChavePix] = useState("");
  const [salvandoPix, setSalvandoPix] = useState(false);
  const [msgPix, setMsgPix] = useState(null);
  const [repasses, setRepasses] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const [dados, lista] = await Promise.all([
        getDadosMotoboy().catch(() => null),
        getRepassesMotoboy().catch(() => []),
      ]);
      if (dados && dados.chave_pix) {
        setChavePix(dados.chave_pix);
      }
      setRepasses(Array.isArray(lista) ? lista : Array.isArray(lista?.repasses) ? lista.repasses : []);
    } catch (e) {
      setErro("Não foi possível carregar seus repasses agora.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function handleSalvarPix(e) {
    e.preventDefault();
    if (!chavePix.trim()) {
      setMsgPix({ tipo: "erro", texto: "Informe uma chave Pix válida (CPF, e-mail, celular ou chave aleatória)." });
      return;
    }
    setSalvandoPix(true);
    setMsgPix(null);
    try {
      await salvarChavePixMotoboy(chavePix.trim());
      setMsgPix({ tipo: "ok", texto: "Chave Pix salva com sucesso!" });
    } catch (err) {
      setMsgPix({
        tipo: "erro",
        texto: err?.response?.data?.error || err?.message || "Erro ao salvar a chave Pix.",
      });
    } finally {
      setSalvandoPix(false);
    }
  }

  const totalRecebido = repasses
    .filter((r) => String(r.status || "").toUpperCase() === "PAGO")
    .reduce((acc, r) => acc + Number(r.valor_liquido || 0), 0);

  const totalPendente = repasses
    .filter((r) => ["PENDENTE_PAGAMENTO", "PROCESSANDO"].includes(String(r.status || "").toUpperCase()))
    .reduce((acc, r) => acc + Number(r.valor_liquido || 0), 0);

  return (
    <div className="motoboy-page">
      <div className="motoboy-header">
        <div>
          <h2><FaMotorcycle /> Meus Repasses &amp; Pix</h2>
          <p>Cadastre sua chave Pix para receber suas taxas de entrega e acompanhe seus pagamentos.</p>
        </div>
      </div>

      {/* Card da Chave Pix */}
      <div className="motoboy-card" style={{ marginBottom: 20 }}>
        <h3 style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 0 }}>
          <FaKey /> Minha Chave Pix
        </h3>
        <form onSubmit={handleSalvarPix} style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <input
            type="text"
            value={chavePix}
            onChange={(e) => setChavePix(e.target.value)}
            placeholder="Digite seu CPF, telefone, e-mail ou chave aleatória"
            style={{
              flex: "1 1 260px",
              padding: "10px 12px",
              borderRadius: 8,
              border: "1px solid #334155",
              background: "#0f172a",
              color: "#f8fafc",
            }}
          />
          <button
            type="submit"
            disabled={salvandoPix}
            className="btn-motoboy-primary"
            style={{ display: "flex", alignItems: "center", gap: 6, padding: "10px 16px", cursor: "pointer" }}
          >
            <FaSave /> {salvandoPix ? "Salvando..." : "Salvar Chave Pix"}
          </button>
        </form>
        {msgPix && (
          <p style={{ marginTop: 10, marginBottom: 0, color: msgPix.tipo === "ok" ? "#4ade80" : "#f87171", fontWeight: 600 }}>
            {msgPix.texto}
          </p>
        )}
      </div>

      {/* Resumo Financeiro */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 20 }}>
        <div className="motoboy-card">
          <span style={{ fontSize: 13, opacity: 0.8 }}>Total já recebido</span>
          <strong style={{ display: "block", fontSize: 22, color: "#4ade80", marginTop: 4 }}>
            {moeda(totalRecebido)}
          </strong>
        </div>
        <div className="motoboy-card">
          <span style={{ fontSize: 13, opacity: 0.8 }}>Aguardando pagamento</span>
          <strong style={{ display: "block", fontSize: 22, color: "#facc15", marginTop: 4 }}>
            {moeda(totalPendente)}
          </strong>
        </div>
      </div>

      {/* Histórico de Repasses */}
      <div className="motoboy-card">
        <h3 style={{ marginTop: 0 }}>Histórico de Repasses</h3>

        {carregando ? (
          <p>Carregando repasses...</p>
        ) : erro ? (
          <p style={{ color: "#f87171" }}>{erro}</p>
        ) : repasses.length === 0 ? (
          <p style={{ opacity: 0.75 }}>Nenhum repasse registrado até o momento.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #334155", textAlign: "left" }}>
                  <th style={{ padding: "10px 8px" }}>Turno</th>
                  <th style={{ padding: "10px 8px" }}>Entregas</th>
                  <th style={{ padding: "10px 8px" }}>Bruto</th>
                  <th style={{ padding: "10px 8px" }}>Desconto</th>
                  <th style={{ padding: "10px 8px" }}>Líquido</th>
                  <th style={{ padding: "10px 8px" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {repasses.map((r) => {
                  const stKey = String(r.status || "").toUpperCase();
                  const st = STATUS[stKey] || { rotulo: r.status || "—", classe: "" };
                  return (
                    <tr key={r.id_repasse} style={{ borderBottom: "1px solid #1e293b" }}>
                      <td style={{ padding: "10px 8px" }}>{dataBR(r.data_turno)}</td>
                      <td style={{ padding: "10px 8px" }}>{r.qtd_entregas}</td>
                      <td style={{ padding: "10px 8px" }}>{moeda(r.valor_bruto)}</td>
                      <td style={{ padding: "10px 8px" }}>{moeda(r.valor_desconto)}</td>
                      <td style={{ padding: "10px 8px", fontWeight: 700, color: "#4ade80" }}>{moeda(r.valor_liquido)}</td>
                      <td style={{ padding: "10px 8px" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          {stKey === "PAGO" ? <FaCheckCircle color="#4ade80" /> : stKey === "ERRO" ? <FaExclamationTriangle color="#f87171" /> : <FaClock color="#facc15" />}
                          {st.rotulo}
                        </span>
                        {r.pago_em && (
                          <div style={{ fontSize: 11, opacity: 0.7 }}>Pago em {dataHoraBR(r.pago_em)}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
