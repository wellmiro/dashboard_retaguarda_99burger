import React, { useState, useEffect, useCallback } from "react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
} from "chart.js";
import { Bar, Doughnut } from "react-chartjs-2";
import ChartDataLabels from "chartjs-plugin-datalabels";

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  ArcElement,
  Tooltip,
  Legend,
  ChartDataLabels
);

// Junta as variações gravadas no banco ("dinheiro", "PIX (Loja)", "Cartão (credito)"...)
// só na exibição: o valor salvo no pedido não muda.
const FORMAS = {
  pix: { nome: "Pix", cor: "#0f9f8f" },
  dinheiro: { nome: "Dinheiro", cor: "#2e9e44" },
  credito: { nome: "Cartão de crédito", cor: "#2563eb" },
  debito: { nome: "Cartão de débito", cor: "#7c3aed" },
  boleto: { nome: "Boleto (a receber)", cor: "#e59f00" },
  outros: { nome: "Não informado / outros", cor: "#8a8f98" },
};

const chaveForma = (forma) => {
  const f = String(forma || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return ["pix", "dinheiro", "debito", "credito", "boleto"].find((k) => f.includes(k)) || "outros";
};

function Grafico({ filtro = "hoje", horaAbertura = "08:00", horaFechamento = "03:50", dataEspecifica, pedidosIniciais = [] }) {
  const [barData, setBarData] = useState({
    labels: ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"],
    datasets: [
      {
        label: "Faturamento (R$)",
        data: [0, 0, 0, 0, 0, 0, 0],
        backgroundColor: "rgba(0,123,255,0.8)",
        borderRadius: 6,
        barPercentage: 0.6,
        categoryPercentage: 0.7,
        grouped: false,
        order: 2,
      },
      {
        label: "Boleto (R$)",
        data: [0, 0, 0, 0, 0, 0, 0],
        backgroundColor: "rgba(0,123,255,0.35)",
        borderRadius: 6,
        barPercentage: 0.6,
        categoryPercentage: 0.7,
        grouped: false,
        order: 1,
      },
    ],
  });

  const [formasData, setFormasData] = useState({ labels: [], datasets: [] });
  const [formasValores, setFormasValores] = useState({});

  const parseDataBR = (dt) => {
    if (!dt) return null;
    if (dt.includes("/")) {
      const [data, hora] = dt.split(" ");
      const [dia, mes, ano] = data.split("/");
      return new Date(`${ano}-${mes}-${dia}T${hora || "00:00:00"}`);
    }
    return new Date(dt);
  };

  const getDataDeNegocio = useCallback((dataPedido) => {
    const d = new Date(dataPedido);
    const hora = d.getHours();
    const min = d.getMinutes();
    const [hF, mF] = horaFechamento.split(":").map(Number);

    const minutosPedido = hora * 60 + min;
    const minutosFechamento = hF * 60 + mF;

    if (minutosPedido <= minutosFechamento) {
      d.setDate(d.getDate() - 1);
    }
    return d.toDateString();
  }, [horaFechamento]);

  useEffect(() => {
        const pedidos = pedidosIniciais.filter((p) => p.status !== "C");
        
        const faturamentoPorDiaNegocio = {};
        
        pedidos.forEach(p => {
          const dtOriginal = parseDataBR(p.dt_pedido || p.data_pedido);
          if (!dtOriginal) return;

          const diaNegocio = getDataDeNegocio(dtOriginal);
          const valor = parseFloat(String(p.vl_total || 0).replace(",", "."));
          
          faturamentoPorDiaNegocio[diaNegocio] = (faturamentoPorDiaNegocio[diaNegocio] || 0) + valor;
        });

        const valoresBar = [0, 0, 0, 0, 0, 0, 0];

        for (let i = 6; i >= 0; i--) {
          const d = new Date();
          d.setDate(d.getDate() - i);
          const chave = d.toDateString();
          
          const diaIndex = d.getDay();
          const pos = diaIndex === 0 ? 6 : diaIndex - 1;
          
          valoresBar[pos] = faturamentoPorDiaNegocio[chave] || 0;
        }

        setBarData({
          labels: ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"],
          datasets: [{
            label: "Faturamento (R$)",
            data: valoresBar,
            backgroundColor: "rgba(0,123,255,0.8)",
            borderRadius: 6,
          }],
        });

        // Mesmo intervalo de turno da lista de Pedidos Recentes
        const inicio = new Date();
        if (filtro === "ontem") inicio.setDate(inicio.getDate() - 1);
        if (filtro === "data_especifica" && dataEspecifica) {
          const [a, m, d] = dataEspecifica.split("-").map(Number);
          inicio.setFullYear(a, m - 1, d);
        }
        const fim = new Date(inicio);
        const [hA, mA] = horaAbertura.split(":").map(Number);
        const [hF, mF] = horaFechamento.split(":").map(Number);
        inicio.setHours(hA, mA, 0, 0);
        fim.setHours(hF, mF, 59, 999);
        if (fim <= inicio) fim.setDate(fim.getDate() + 1);

        const totais = {};
        pedidos.forEach((p) => {
          const dt = parseDataBR(p.dt_pedido || p.data_pedido);
          if (!dt || dt < inicio || dt > fim) return;
          const chave = chaveForma(p.forma_pagamento);
          const valor = parseFloat(String(p.vl_total || 0).replace(",", "."));
          totais[chave] = (totais[chave] || 0) + valor;
        });

        const chaves = Object.keys(totais).sort((a, b) => totais[b] - totais[a]);
        const labels = chaves.map((k) => FORMAS[k].nome);

        setFormasData({
          labels,
          datasets: [{
            data: chaves.map((k) => totais[k]),
            backgroundColor: chaves.map((k) => FORMAS[k].cor),
            borderWidth: 2,
            borderColor: "#ffffff"
          }],
        });

        const valoresObj = {};
        chaves.forEach((k) => (valoresObj[FORMAS[k].nome] = totais[k]));
        setFormasValores(valoresObj);
  }, [filtro, horaAbertura, horaFechamento, dataEspecifica, pedidosIniciais, getDataDeNegocio]);

  const formatValue = (value) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  const barOptions = {
    responsive: true,
    maintainAspectRatio: false,
    layout: { padding: { top: 35 } },
    scales: { 
        x: { grid: { display: false } }, 
        y: { beginAtZero: true, grid: { color: "rgba(0,0,0,0.05)" } } 
    },
    plugins: {
      legend: { display: false },
      datalabels: {
        anchor: "end",
        align: "top",
        color: "#444",
        font: { weight: "bold", size: 10 },
        formatter: (v) => v > 0 ? formatValue(v) : "",
      },
    },
  };

  const doughnutOptions = {
    responsive: true,
    maintainAspectRatio: true,
    plugins: {
      legend: { display: false },
      datalabels: { display: false }
    },
    cutout: "65%"
  };

  return (
    <div className="grafico-row">
      <div className="grafico-container">
        <h4>📊 Faturamento últimos 7 dias (Turno até {horaFechamento})</h4>
        <div className="grafico-wrapper bar-chart">
          <Bar data={barData} options={barOptions} />
        </div>
      </div>

      <div className="grafico-container">
        <h4>💳 Formas de Pagamento ({filtro === "hoje" ? "Hoje" : filtro === "ontem" ? "Ontem" : dataEspecifica?.split("-").reverse().join("/")})</h4>
        <div className="grafico-wrapper pie-chart">
          {formasData.labels.length > 0 ? (
            <>
              <Doughnut data={formasData} options={doughnutOptions} />
              <div className="legenda-pizza">
                {formasData.labels.map((lbl, i) => (
                  <div key={i} className="legenda-item">
                    <span className="legenda-label">{lbl}:</span>
                    <span className="legenda-valor">{formatValue(formasValores[lbl] || 0)}</span>
                  </div>
                ))}
                <div className="legenda-item total-pizza" style={{ borderTop: '1px solid #eee', marginTop: '5px', fontWeight: 'bold' }}>
                  <span className="legenda-label">TOTAL:</span>
                  <span className="legenda-valor">
                    {formatValue(Object.values(formasValores).reduce((a, b) => a + b, 0))}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <p className="msg-vazia">Sem dados para o período</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default Grafico;