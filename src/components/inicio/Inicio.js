import React, { useState, useEffect } from "react";
import Header from "./header/Header";
import Cards from "./cards/Cards";
import Grafico from "./grafico/Grafico";
import PedidosRecentes from "./pedidos/PedidosRecentes";
import RankingProdutos from "./rankingprodutos/RankingProdutos";
import { getEstabelecimentoDashboard } from "../../api/Api"; // Importa a nova rota
import { getPedidos } from "../../api/Pedidos";
import AvaliacoesRecentes from "./avaliacoes/AvaliacoesRecentes";
import "./Styles.css";

function Inicio() {
  const [filtro, setFiltro] = useState("hoje");
  // 🟢 Começam com valor padrão e mudam dinamicamente conforme o banco
  const [horaAbertura, setHoraAbertura] = useState("00:00");
  const [horaFechamento, setHoraFechamento] = useState("23:59");
  const [dataEspecifica, setDataEspecifica] = useState(
    new Date().toISOString().split("T")[0]
  );

  const [usuario, setUsuario] = useState(null); // Vai armazenar os dados da empresa pro Header
  const [pedidos, setPedidos] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const idUsuario = localStorage.getItem("id_usuario");
    const token = localStorage.getItem("token");

    if (!idUsuario || !token) {
      window.location.href = "/login";
      return;
    }

    const carregarTudo = async () => {
      try {
        setLoading(true);

        // Faz as duas requisições de forma segura e paralela
        const [resEmpresa, resPedidos] = await Promise.all([
          getEstabelecimentoDashboard(),
          getPedidos(),
        ]);

        if (resEmpresa && resEmpresa.data) {
          setUsuario(resEmpresa.data);

          let abertura = resEmpresa.data.horario_abertura;
          let fechamento = resEmpresa.data.horario_fechamento;

          // Se vier a grade semanal da nova tabela estabelecimento_horario, usa o turno atual
          const semana = resEmpresa.data.horarios_semana;
          if (Array.isArray(semana) && semana.length > 0) {
            const agora = new Date();
            const diaHoje = agora.getDay(); // 0=Dom ... 6=Sab
            const diaOntem = (diaHoje + 6) % 7;
            const minAtual = agora.getHours() * 60 + agora.getMinutes();

            const turnoOntem = semana.find((d) => Number(d.dia_semana) === diaOntem && !d.fechado);
            const turnoHoje = semana.find((d) => Number(d.dia_semana) === diaHoje);

            // Verifica se ainda estamos na madrugada do turno que abriu ontem (ex: Sab 18:30 -> Dom 01:00)
            let emTurnoOntem = false;
            if (turnoOntem && turnoOntem.horario_abertura && turnoOntem.horario_fechamento) {
              const [hA, mA] = turnoOntem.horario_abertura.split(":").map(Number);
              const [hF, mF] = turnoOntem.horario_fechamento.split(":").map(Number);
              const minA = hA * 60 + mA;
              const minF = hF * 60 + mF;
              if (minF <= minA && minAtual <= minF) {
                abertura = turnoOntem.horario_abertura;
                fechamento = turnoOntem.horario_fechamento;
                emTurnoOntem = true;
              }
            }

            if (!emTurnoOntem && turnoHoje && !turnoHoje.fechado) {
              abertura = turnoHoje.horario_abertura;
              fechamento = turnoHoje.horario_fechamento;
            }
          }

          if (abertura) {
            setHoraAbertura(abertura.substring(0, 5));
          }
          if (fechamento) {
            setHoraFechamento(fechamento.substring(0, 5));
          }
        }


        const lista = Array.isArray(resPedidos.data)
          ? resPedidos.data
          : resPedidos.data?.pedidos || [];

        setPedidos(lista);
      } catch (err) {
        console.error("Erro ao carregar dashboard:", err);
      } finally {
        setLoading(false);
      }
    };

    carregarTudo();
  }, []);

  return (
    <div className="dashboard-main-area">
      {loading && (
        <div className="loading-inline">
          <div className="loading-spinner"></div>
        </div>
      )}

      {!loading && (
        <>
          <Header usuario={usuario} />

          <Cards
            filtro={filtro}
            setFiltro={setFiltro}
            horaAbertura={horaAbertura}
            setHoraAbertura={setHoraAbertura}
            horaFechamento={horaFechamento}
            setHoraFechamento={setHoraFechamento}
            dataEspecifica={dataEspecifica}
            setDataEspecifica={setDataEspecifica}
            pedidosIniciais={pedidos}
          />

          <Grafico
            filtro={filtro}
            horaAbertura={horaAbertura}
            horaFechamento={horaFechamento}
            dataEspecifica={dataEspecifica}
            pedidosIniciais={pedidos}
          />

          <PedidosRecentes
            filtro={filtro}
            horaAbertura={horaAbertura}
            horaFechamento={horaFechamento}
            dataEspecifica={dataEspecifica}
            pedidosIniciais={pedidos}
          />

          <RankingProdutos
            filtro={filtro}
            horaAbertura={horaAbertura}
            horaFechamento={horaFechamento}
            dataEspecifica={dataEspecifica}
            pedidosIniciais={pedidos}
          />

          <AvaliacoesRecentes />
        </>
      )}
    </div>
  );
}

export default Inicio;