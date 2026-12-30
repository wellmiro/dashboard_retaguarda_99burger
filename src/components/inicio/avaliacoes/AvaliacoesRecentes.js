import React, { useState, useEffect } from "react";
import { buscarAvaliacoesDashboard } from "../../../api/Api";
import "./AvaliacoesRecentes.css";

const linkWhatsApp = (a) => {
  let fone = String(a.telefone || "").replace(/\D/g, "");
  if (fone.length === 10 || fone.length === 11) fone = `55${fone}`;
  if (fone.length < 12 || fone.length > 13) return null;
  const nome = (a.nome_cliente || "").trim().split(" ")[0];
  const texto = `Olá${nome ? ` ${nome}` : ""}, tudo bem? Vi sua avaliação sobre o pedido #${a.id_pedido} aqui na lanchonete e queria conversar com você.`;
  return `https://wa.me/${fone}?text=${encodeURIComponent(texto)}`;
};

function AvaliacoesRecentes() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState(false);
  const [verTodas, setVerTodas] = useState(false);

  useEffect(() => {
    buscarAvaliacoesDashboard()
      .then((res) => setDados(res.data))
      .catch(() => setErro(true));
  }, []);

  if (erro) return <div className="aval-box">Não foi possível carregar as avaliações. Atualize a página.</div>;
  if (!dados || !dados.permitido) return null;

  const { resumo, comentarios } = dados;
  const lista = verTodas ? comentarios : comentarios.slice(0, 5);

  return (
    <section className="aval-box">
      <header className="aval-topo">
        <h3>Avaliações dos últimos 20 dias</h3>
        {resumo.total_avaliacoes > 0 && (
          <div className="aval-resumo">
            <strong>⭐ {resumo.media_estrelas.toFixed(2).replace(".", ",")}</strong>
            <span>{resumo.total_avaliacoes} {resumo.total_avaliacoes === 1 ? "avaliação" : "avaliações"}</span>
            {resumo.qtd_alerta > 0 && <span className="aval-alerta">{resumo.qtd_alerta} com 3 estrelas ou menos</span>}
          </div>
        )}
      </header>

      {comentarios.length === 0 && <p className="aval-vazio">Nenhum comentário nos últimos 20 dias.</p>}

      <ul className="aval-lista">
        {lista.map((a) => {
          const link = linkWhatsApp(a);
          return (
            <li key={a.id_avaliacao} className={a.estrelas <= 3 ? "aval-item ruim" : "aval-item"}>
              <div className="aval-info">
                <div className="aval-linha">
                  <span className="aval-estrelas">{"★".repeat(a.estrelas)}{"☆".repeat(5 - a.estrelas)}</span>
                  <strong>{a.nome_cliente || "Cliente"}</strong>
                  <small>#{a.id_pedido}</small>
                </div>
                <p>{a.comentario}</p>
                <small>
                  {a.criado_em}, via {a.origem === "WHATSAPP" ? "WhatsApp" : "cardápio digital"}
                  {a.nome_entregador ? `, entrega de ${a.nome_entregador}` : ""}
                </small>
              </div>
              {link && <a className="aval-zap" href={link} target="_blank" rel="noopener noreferrer">Chamar no WhatsApp</a>}
            </li>
          );
        })}
      </ul>

      {comentarios.length > 5 && (
        <button className="aval-mais" onClick={() => setVerTodas(!verTodas)}>
          {verTodas ? "Mostrar menos" : `Ver todos os ${comentarios.length} comentários`}
        </button>
      )}
    </section>
  );
}

export default AvaliacoesRecentes;