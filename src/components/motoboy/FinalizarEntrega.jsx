// src/components/motoboy/FinalizarEntrega.jsx
// Botão "Finalizar entrega" com confirmação em dois toques (evita baixa sem querer).
import React, { useState } from "react";
import { FaCheck } from "react-icons/fa";
import { finalizarEntregaMotoboy } from "../../api/Motoboy";

const brl = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function FinalizarEntrega({ pedido, onFinalizado }) {
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  const finalizar = async () => {
    setEnviando(true);
    setErro("");
    try {
      await finalizarEntregaMotoboy(pedido.id_pedido);
      await onFinalizado();
    } catch (e) {
      setErro(e.response?.data?.error || "Não foi possível finalizar. Tente de novo.");
    } finally {
      setEnviando(false);
      setConfirmando(false);
    }
  };

  return (
    <>
      {confirmando ? (
        <>
          <p className="mb-endereco">
            Entregou o pedido #{pedido.id_pedido}? Total {brl(pedido.vl_total)}
            {pedido.forma_pagamento ? ` (${pedido.forma_pagamento})` : ""}.
          </p>
          <div className="mb-linha-botoes">
            <button type="button" className="mb-btn" onClick={() => setConfirmando(false)} disabled={enviando}>
              Voltar
            </button>
            <button type="button" className="mb-btn primario" onClick={finalizar} disabled={enviando}>
              {enviando ? "Finalizando…" : "Sim, entreguei"}
            </button>
          </div>
        </>
      ) : (
        <div className="mb-linha-botoes">
          <button type="button" className="mb-btn primario" onClick={() => setConfirmando(true)}>
            <FaCheck /> Finalizar entrega
          </button>
        </div>
      )}
      {erro && <div className="mb-erro-box" role="alert">{erro}</div>}
    </>
  );
}