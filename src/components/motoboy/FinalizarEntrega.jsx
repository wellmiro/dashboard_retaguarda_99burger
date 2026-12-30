// src/components/motoboy/FinalizarEntrega.jsx
// Botão "Finalizar entrega": pergunta se salva o local do cliente e, se sim, captura o GPS no portão.
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FaCheck } from "react-icons/fa";
import { finalizarEntregaMotoboy } from "../../api/Motoboy";
import "./Style.css";

const brl = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const semAcento = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

// "Rua, 12, Bairro, Cidade/UF | Ref: ..." -> campos do formulário
function lerEndereco(texto) {
  const vazio = { rua: "", numero: "", semNumero: false, referencia: "" };
  const [principal, ...resto] = String(texto || "").split("|");
  const limpo = semAcento(principal);
  if (!limpo || limpo === "turvo" || /^(retirada|localizacao marcada|\(?endereco a confirmar)/.test(limpo)) return vazio;

  const partes = principal.split(",").map((p) => p.trim()).filter(Boolean);
  // cidade/UF sai do campo: o servidor mantém a do pedido
  if (/\/\s*[A-Za-z]{2}$/.test(partes[partes.length - 1] || "")) partes.pop();

  const i = partes.findIndex((p, idx) => idx > 0 && /^(\d{1,5}\s?[a-z]?|s\s*\/?\s*n)$/i.test(p));
  const numero = i > 0 ? partes.splice(i, 1)[0] : "";
  const semNumero = /^s\s*\/?\s*n$/i.test(numero);

  // "Turvo, Pilar do Sul/SP" também é só o nome do bairro
  if (partes.length === 1 && semAcento(partes[0]) === "turvo") partes.pop();

  return {
    rua: partes.join(", "),
    numero: semNumero ? "" : numero,
    semNumero,
    referencia: resto.join("|").replace(/^\s*ref\s*:\s*/i, "").trim(),
  };
}

export default function FinalizarEntrega({ pedido, onFinalizado }) {
  const [passo, setPasso] = useState(0); // 0 fechado | 1 pergunta | 2 formulário | 3 local não salvo
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [gps, setGps] = useState({ status: "buscando" });
  const [form, setForm] = useState(() => lerEndereco(pedido.endereco_entrega));
  const buscaAtual = useRef(0); // ignora resposta atrasada do GPS

  const buscarGps = () => {
    const busca = ++buscaAtual.current;
    if (!navigator.geolocation) {
      setGps({ status: "erro", msg: "Este aparelho não informa a localização." });
      return;
    }
    setGps({ status: "buscando" });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (busca !== buscaAtual.current) return;
        setGps({
          status: "ok",
          latitude: coords.latitude,
          longitude: coords.longitude,
          precisao: Math.round(coords.accuracy),
        });
      },
      (e) => {
        if (busca !== buscaAtual.current) return;
        setGps({
          status: "erro",
          msg: e.code === 1
            ? "Localização bloqueada. Libere a permissão no navegador."
            : "Não consegui pegar o GPS.",
        });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  useEffect(() => () => { buscaAtual.current++; }, []);

  const abrir = () => {
    setErro("");
    setForm(lerEndereco(pedido.endereco_entrega));
    setPasso(1);
  };

  const fechar = () => {
    buscaAtual.current++;
    setPasso(0);
    setErro("");
  };

  const irParaFormulario = () => {
    setErro("");
    setPasso(2);
    buscarGps();
  };

  const concluir = async () => {
    try {
      await onFinalizado();
    } finally {
      setPasso(0);
    }
  };

  const finalizar = async (payload) => {
    setEnviando(true);
    setErro("");
    try {
      const res = await finalizarEntregaMotoboy(pedido.id_pedido, payload);
      if (payload && res.data?.localizacao_salva === false) setPasso(3);
      else await concluir();
    } catch (e) {
      setErro(e.response?.data?.error || "Não foi possível finalizar. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  };

  const podeSalvar = gps.status === "ok" && form.rua.trim() !== "" && !enviando;

  const salvar = (ev) => {
    ev.preventDefault();
    if (!podeSalvar) return;
    finalizar({
      salvar_localizacao: true,
      latitude: gps.latitude,
      longitude: gps.longitude,
      rua: form.rua.trim(),
      numero: form.semNumero ? "S/N" : form.numero.trim(),
      referencia: form.referencia.trim(),
    });
  };

  const campo = (nome) => (ev) => setForm((f) => ({ ...f, [nome]: ev.target.value }));

  const resumo = (
    <p className="fe-resumo">
      <strong>Pedido #{pedido.id_pedido}</strong> · {brl(pedido.vl_total)}
      {pedido.forma_pagamento ? ` (${pedido.forma_pagamento})` : ""}
      {pedido.nome_cliente && <span>{pedido.nome_cliente}</span>}
      {pedido.endereco_entrega && <span>{pedido.endereco_entrega}</span>}
    </p>
  );

  return (
    <>
      <div className="mb-linha-botoes">
        <button type="button" className="mb-btn primario" onClick={abrir}>
          <FaCheck /> Finalizar entrega
        </button>
      </div>

      {passo > 0 && createPortal(
        <div className="fe-fundo">
          <div className="fe-modal" role="dialog" aria-modal="true" aria-label={`Finalizar pedido ${pedido.id_pedido}`}>
            {passo === 1 && (
              <>
                {resumo}
                <h3>Quer salvar a localização e o endereço deste cliente para próximas entregas?</h3>
                <button type="button" className="fe-btn primario" onClick={irParaFormulario} disabled={enviando}>
                  📍 Sim, salvar local
                </button>
                <button type="button" className="fe-btn" onClick={() => finalizar()} disabled={enviando}>
                  {enviando ? "Finalizando…" : "Não, só finalizar"}
                </button>
                <button type="button" className="fe-link" onClick={fechar} disabled={enviando}>
                  Cancelar
                </button>
              </>
            )}

            {passo === 2 && (
              <form onSubmit={salvar}>
                {resumo}
                <div className={`fe-gps ${gps.status}`} role="status">
                  {gps.status === "buscando" && "Buscando GPS..."}
                  {gps.status === "ok" && `📍 Localização capturada (precisão de ${gps.precisao} m)`}
                  {gps.status === "erro" && gps.msg}
                  {(gps.status === "erro" || (gps.status === "ok" && gps.precisao > 50)) && (
                    <button type="button" onClick={buscarGps} disabled={enviando}>Tentar de novo</button>
                  )}
                </div>

                <label>
                  Rua / Bairro / Localidade
                  <input type="text" value={form.rua} onChange={campo("rua")} maxLength={200} required />
                </label>

                <div className="fe-numero">
                  <label>
                    Número
                    <input
                      type="text"
                      value={form.semNumero ? "S/N" : form.numero}
                      onChange={campo("numero")}
                      disabled={form.semNumero}
                      maxLength={20}
                    />
                  </label>
                  <label className="fe-sn">
                    <input
                      type="checkbox"
                      checked={form.semNumero}
                      onChange={(ev) => setForm((f) => ({ ...f, semNumero: ev.target.checked }))}
                    />
                    S/N
                  </label>
                </div>

                <label>
                  Ponto de referência (opcional)
                  <input
                    type="text"
                    value={form.referencia}
                    onChange={campo("referencia")}
                    placeholder="Portão azul, em frente ao mercado"
                    maxLength={200}
                  />
                </label>

                <button type="submit" className="fe-btn primario" disabled={!podeSalvar}>
                  {enviando ? "Finalizando…" : "Salvar local e finalizar"}
                </button>
                <button type="button" className="fe-btn" onClick={() => finalizar()} disabled={enviando}>
                  Finalizar sem salvar
                </button>
                <button type="button" className="fe-link" onClick={() => { buscaAtual.current++; setPasso(1); }} disabled={enviando}>
                  Voltar
                </button>
              </form>
            )}

            {passo === 3 && (
              <>
                <h3>Entrega finalizada, mas o local não foi salvo.</h3>
                <p className="fe-resumo">O GPS pode estar longe demais da loja, ou houve uma falha no servidor.</p>
                <button type="button" className="fe-btn primario" onClick={concluir}>Entendi</button>
              </>
            )}

            {erro && <div className="fe-erro" role="alert">{erro}</div>}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}