// src/components/motoboy/MotoboyRepasses.jsx
import React, { useCallback, useEffect, useRef, useState } from "react";
import { FaSyncAlt } from "react-icons/fa";
import {
  getMeuPerfilMotoboy,
  getMeusRepassesMotoboy,
  atualizarChavePixMotoboy,
} from "../../api/Motoboy";
import "./Motoboy.css";

const brl = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// data_turno vem como DATE: pega só AAAA-MM-DD para não escorregar um dia por fuso
const dataBR = (v) => {
  if (!v) return "—";
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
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
  PENDENTE_PAGAMENTO: { rotulo: "Pendente", classe: "pendente" },
  PROCESSANDO: { rotulo: "Processando", classe: "processando" },
  ERRO: { rotulo: "Erro", classe: "erro" },
  SEM_CHAVE_PIX: { rotulo: "Sem chave Pix", classe: "erro" },
};

export default function MotoboyRepasses() {
  const [chavePix, setChavePix] = useState("");
  const [repasses, setRepasses] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState("");

  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState("");
  const [salvando, setSalvando] = useState(false);

  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const mostrarToast = useCallback((tipo, texto) => {
    clearTimeout(toastTimer.current);
    setToast({ tipo, texto });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const carregar = useCallback(async () => {
    setAtualizando(true);
    try {
      const [perfil, lista] = await Promise.all([getMeuPerfilMotoboy(), getMeusRepassesMotoboy()]);
      setChavePix(perfil.data?.motorista?.chave_pix || "");
      setRepasses(Array.isArray(lista.data) ? lista.data : []);
      setErro("");
    } catch (e) {
      setErro(e.response?.data?.error || "Não foi possível carregar seus repasses.");
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    return () => clearTimeout(toastTimer.current);
  }, [carregar]);

  const iniciarEdicao = () => {
    setRascunho(chavePix);
    setEditando(true);
  };

  const salvarChave = async () => {
    const valor = rascunho.trim();
    if (!valor) {
      mostrarToast("erro", "Digite sua chave Pix.");
      return;
    }
    setSalvando(true);
    try {
      const { data } = await atualizarChavePixMotoboy(valor);
      setChavePix(data?.chave_pix || valor);
      setEditando(false);
      mostrarToast("ok", "Chave Pix salva.");
    } catch (e) {
      mostrarToast("erro", e.response?.data?.error || "Não foi possível salvar a chave Pix.");
    } finally {
      setSalvando(false);
    }
  };

  if (carregando) {
    return (
      <div className="mb-page">
        <div className="mb-loading">Carregando…</div>
      </div>
    );
  }

  const somaCentavos = (statuses) =>
    repasses
      .filter((r) => statuses.includes(r.status))
      .reduce((acc, r) => acc + Math.round(Number(r.valor_liquido || 0) * 100), 0) / 100;

  const totalRecebido = somaCentavos(["PAGO"]);
  const aguardando = somaCentavos(["PENDENTE_PAGAMENTO", "PROCESSANDO", "SEM_CHAVE_PIX", "ERRO"]);

  return (
    <div className="mb-page">
      <div className="mb-wrap">
        <h1>Meus repasses e Pix</h1>

        {erro && <div className="mb-erro-box">{erro}</div>}

        <section className="mb-card mb-pix">
          <h2>Chave Pix</h2>
          <small>É nela que você recebe o fechamento do turno.</small>

          {editando ? (
            <div className="mb-pix-form">
              <input
                className="mb-input"
                type="text"
                inputMode="text"
                autoFocus
                value={rascunho}
                onChange={(e) => setRascunho(e.target.value)}
                placeholder="CPF, celular, e-mail ou chave aleatória"
                aria-label="Chave Pix"
              />
              <div className="mb-linha-botoes">
                <button className="mb-btn" onClick={() => setEditando(false)} disabled={salvando}>
                  Cancelar
                </button>
                <button className="mb-btn primario" onClick={salvarChave} disabled={salvando}>
                  {salvando ? "Salvando…" : "Salvar chave"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className={`mb-pix-valor ${chavePix ? "" : "vazio"}`}>
                {chavePix || "Nenhuma chave cadastrada"}
              </div>
              <div className="mb-linha-botoes">
                <button className="mb-btn primario" onClick={iniciarEdicao}>
                  {chavePix ? "Editar chave Pix" : "Cadastrar chave Pix"}
                </button>
              </div>
            </>
          )}
        </section>

        <section className="mb-grid">
          <div className="mb-card mb-num destaque">
            <span className="rotulo">Total já recebido</span>
            <span className="valor">{brl(totalRecebido)}</span>
            <span className="nota">nos últimos 30 fechamentos</span>
          </div>
          <div className="mb-card mb-num andamento">
            <span className="rotulo">Aguardando pagamento</span>
            <span className="valor">{brl(aguardando)}</span>
            <span className="nota">pendente, processando ou com erro</span>
          </div>
        </section>

        <div className="mb-secao-topo">
          <h2>Fechamentos</h2>
          <button
            type="button"
            className={`mb-btn-atualizar ${atualizando ? "girando" : ""}`}
            onClick={carregar}
            disabled={atualizando}
          >
            <FaSyncAlt /> Atualizar
          </button>
        </div>

        {repasses.length === 0 ? (
          <div className="mb-card mb-vazio">
            Nenhum fechamento ainda. Eles aparecem aqui depois que o turno termina.
          </div>
        ) : (
          <ul className="mb-lista">
            {repasses.map((r) => {
              const st = STATUS[r.status] || { rotulo: r.status || "—", classe: "pendente" };
              return (
                <li key={r.id_repasse} className="mb-repasse">
                  <div className="mb-repasse-topo">
                    <strong>Turno de {dataBR(r.data_turno)}</strong>
                    <span className={`mb-badge ${st.classe}`}>{st.rotulo}</span>
                  </div>
                  <span className="mb-repasse-sub">
                    {r.qtd_entregas} {Number(r.qtd_entregas) === 1 ? "entrega" : "entregas"}
                    {r.pago_em ? ` · pago em ${dataHoraBR(r.pago_em)}` : ""}
                  </span>

                  <div className="mb-valores">
                    <div><span>Bruto</span><b>{brl(r.valor_bruto)}</b></div>
                    <div><span>Desconto 2%</span><b>{brl(r.valor_desconto)}</b></div>
                    <div className="liq"><span>Líquido</span><b>{brl(r.valor_liquido)}</b></div>
                  </div>

                  {(r.status === "ERRO" || r.status === "SEM_CHAVE_PIX") && (
                    <span className="mb-repasse-erro">
                      {r.status === "SEM_CHAVE_PIX"
                        ? "Não havia chave Pix cadastrada neste fechamento. Cadastre acima e avise a loja."
                        : r.erro_mensagem || "Não foi possível concluir o pagamento. A loja já pode ver o erro."}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {toast && <div className={`mb-toast ${toast.tipo}`} role="status">{toast.texto}</div>}
    </div>
  );
}