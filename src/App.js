import React, { useState } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import Sidebar from "./components/sidebar/Sidebar";
import Login from "./components/login/Login";
import Inicio from "./components/inicio/Inicio";
import PerformaceGeral from "./components/gerenciar/performacegeral/PerformaceGeral";
import Faturas from "./components/gerenciar/faturas/Faturas";
import Financeiro from "./components/relatorios/financeiro/Financeiro";
import CadProdutos from "./components/produto_estoque/produtos/CadProdutos";
import Insumos from "./components/produto_estoque/insumos/Insumos";
import Vendas from "./components/relatorios/vendas/Vendas";
import Estoque from "./components/relatorios/estoque/Estoque";
import ProdutoEstoque from "./components/produto_estoque/ProdutoEstoque";
import Integracoes from "./components/integracoes/Integracoes";
import ConfigRotasMotoboy from "./components/motoboy/ConfigRotasMotoboy";
import MotoboyHome from "./components/motoboy/MotoboyHome";
import MotoboyRepasses from "./components/motoboy/MotoboyRepasses";
import MotoboyIntegracoes from "./components/motoboy/MotoboyIntegracoes";
import MotoboyEntregasMapa from "./components/motoboy/MotoboyEntregasMapa";
import PagarMotoboy from "./components/motoboy/PagarMotoboy";
import "./App.css";

function App() {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [user, setUser] = useState(localStorage.getItem("id_usuario"));
  const [funcao, setFuncao] = useState(localStorage.getItem("funcao_usuario"));

  const handleLoginSuccess = () => {
    setUser(localStorage.getItem("id_usuario"));
    setFuncao(localStorage.getItem("funcao_usuario"));
  };

  const isCozinha = (funcao || "").trim().toLowerCase() === "cozinha";
  const isMotoboy = (funcao || "").trim().toLowerCase() === "motoboy";
  const isAtendente = (funcao || "").trim().toLowerCase() === "atendente";

  return (
    <Router>
      <Routes>
        <Route path="/login" element={<Login onLoginSuccess={handleLoginSuccess} />} />

        <Route
          path="/*"
          element={
            user ? (
              <div className="dashboard-wrapper">
                <Sidebar isCollapsed={isCollapsed} setIsCollapsed={setIsCollapsed} />

                <div className={`content-container ${isCollapsed ? "collapsed" : ""}`}>
                  <Routes>
                    {isCozinha ? (
                      <>
                        <Route path="/produto-estoque" element={<ProdutoEstoque />} />
                        <Route path="/produtos" element={<CadProdutos />} />
                        <Route path="/insumos" element={<Insumos />} />
                        <Route path="*" element={<Navigate to="/produto-estoque" />} />
                      </>
                    ) : isMotoboy ? (
                      <>
                        <Route path="/motoboy-inicio" element={<MotoboyHome />} />
                        <Route path="/motoboy-entregas" element={<MotoboyEntregasMapa />} />
                        <Route path="/motoboy-repasses" element={<MotoboyRepasses />} />
                        <Route path="/motoboy-integracoes" element={<MotoboyIntegracoes />} />
                        <Route path="/configurar-rotas" element={<ConfigRotasMotoboy />} />
                        <Route path="*" element={<Navigate to="/motoboy-inicio" />} />
                      </>
                    ) : isAtendente ? (
                      <>
                        {/* Atendente: só o cardápio e o pagamento do motoboy */}
                        <Route path="/pagar-motoboy" element={<PagarMotoboy />} />
                        <Route path="/produtos" element={<CadProdutos />} />
                        <Route path="*" element={<Navigate to="/pagar-motoboy" replace />} />
                      </>
                    ) : (
                      <>
                        <Route path="/inicio" element={<Inicio />} />
                        <Route path="/performace" element={<PerformaceGeral />} />
                        <Route path="/faturas" element={<Faturas />} />
                        <Route path="/financeiro" element={<Financeiro />} />
                        <Route path="/produtos" element={<CadProdutos />} />
                        <Route path="/insumos" element={<Insumos />} />
                        <Route path="/vendas" element={<Vendas />} />
                        <Route path="/estoque" element={<Estoque />} />
                        <Route path="/produto-estoque" element={<ProdutoEstoque />} />
                        <Route path="/integracoes" element={<Integracoes />} />
                        <Route path="/pagar-motoboy" element={<PagarMotoboy />} />
                        <Route path="*" element={<Navigate to="/inicio" />} />
                      </>
                    )}
                  </Routes>
                </div>
              </div>
            ) : (
              <Navigate to="/login" />
            )
          }
        />
      </Routes>
    </Router>
  );
}

export default App;