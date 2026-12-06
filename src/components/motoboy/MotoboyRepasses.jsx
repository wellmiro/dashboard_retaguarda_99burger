// src/components/motoboy/MotoboyEntregasMapa.jsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  FaSyncAlt, FaMapMarkerAlt, FaWaze, FaWhatsapp, FaStore, FaRoute, FaClock,
} from "react-icons/fa";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  getMinhasEntregasMotoboy,
  getRotaMapaMotoboy,
} from "../../api/Motoboy";
import "./Motoboy.css";

const brl = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const hora = (dt) => {
  const d = new Date(dt);
  return isNaN(d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};

const linkMaps = (end) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(end)}`;
const linkWaze = (end) =>
  `https://waze.com/ul?q=${encodeURIComponent(end)}&navigate=yes`;

const linkWhats = (fone, nome) => {
  let d = String(fone || "").replace(/\D/g, "");
  if (!d) return null;
  if (d.length <= 11) d = `55${d}`;
  const msg = `Olá ${nome || ""}, sou o entregador da Kadds Burguer's, estou a caminho com seu pedido!`;
  return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
};

const statusLabel = (s) => {
  const map = {
    P: "Pendente", A: "Aberto", F: "Finalizada", C: "Cancelado",
    E: "Em rota", R: "Pronto", W: "Aguardando pagto",
  };
  return map[s] || s;
};

export default function MotoboyEntregasMapa() {
  const [params, setParams] = useSearchParams();
  const abaUrl = params.get("aba") === "concluidas" ? "concluidas" : "andamento";
  const [aba, setAba] = useState(abaUrl);

  const [entregas, setEntregas] = useState([]);
  const [rota, setRota] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState("");
  const [modoMapa, setModoMapa] = useState("satelite");

  const mapRef = useRef(null);           // instância do L.Map
  const camadaRotaRef = useRef(null);    // L.LayerGroup das camadas
  const divMapaRef = useRef(null);

  // sincroniza aba com query string
  useEffect(() => {
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.set("aba", aba);
      return next;
    }, { replace: true });
  }, [aba, setParams]);

  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setAtualizando(true);
    try {
      const [resEntregas, resRota] = await Promise.all([
        getMinhasEntregasMotoboy("turno"),
        getRotaMapaMotoboy(),
      ]);
      setEntregas(resEntregas?.data?.entregas || resEntregas?.data || []);
      setRota(resRota?.data || null);
      setErro("");
    } catch (e) {
      if (!silencioso) {
        setErro(e.response?.data?.error || "Não foi possível carregar entregas/mapa.");
      }
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, []);

  useEffect(() => {
    carregar();
    const t = setInterval(() => carregar(true), 30000);
    return () => clearInterval(t);
  }, [carregar]);

  // monta/atualiza o mapa sempre que rota/entregas/modo mudarem
  useEffect(() => {
    if (!divMapaRef.current) return;

    // instancia uma vez
    if (!mapRef.current) {
      mapRef.current = L.map(divMapaRef.current, {
        zoomControl: true,
        attributionControl: true,
      }).setView([-23.55, -46.63], 13);
    }
    const map = mapRef.current;

    // limpa camadas antigas
    if (camadaRotaRef.current) {
      map.removeLayer(camadaRotaRef.current);
      camadaRotaRef.current = null;
    }
    camadaRotaRef.current = L.layerGroup().addTo(map);

    // tile layers
    const satelite = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19, attribution: "Esri World Imagery" }
    );
    const ruas = L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 19, opacity: 0.75 }
    );
    const street = L.tileLayer(
      "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
      { maxZoom: 19, attribution: "© OpenStreetMap" }
    );

    if (modoMapa === "satelite") {
      satelite.addTo(camadaRotaRef.current);
      ruas.addTo(camadaRotaRef.current);
    } else {
      street.addTo(camadaRotaRef.current);
    }

    // ✅ Acumula coordenadas válidas para o fitBounds (sem usar featureGroup.getBounds)
    const pontosBounds = [];

    // Ponto 0 — Lanchonete
    const loja = rota?.estabelecimento;
    if (loja?.latitude && loja?.longitude) {
      const latLngLoja = [Number(loja.latitude), Number(loja.longitude)];
      L.marker(latLngLoja, {
        icon: L.divIcon({
          className: "",
          html: `<div style="background:#f59e0b;color:#000;width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:800;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.5)">
            <svg viewBox="0 0 576 512" width="16" height="16" fill="currentColor"><path d="M547 273l-52-52c-4-4-8-6-13-6h-84l-42-42c-6-6-15-8-22-4l-32 16c-6 3-9 9-9 16v44c0 7 3 13 9 16l32 16c7 4 16 2 22-4l42-42h84c5 0 9-2 13-6l52-52c4-4 4-10 0-14zM32 176c-17 0-32 15-32 32v96c0 17 15 32 32 32h288c17 0 32-15 32-32v-96c0-17-15-32-32-32H32z"/></svg>
          </div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        }),
      }).addTo(camadaRotaRef.current).bindPopup(`<b>${loja.nome || "Lanchonete"}</b>`);
      pontosBounds.push(latLngLoja);
    }

    // Pins numerados das entregas em andamento
    const pins = rota?.pins || [];
    pins.forEach((p, idx) => {
      if (!p?.latitude || !p?.longitude) return;
      const latLngPin = [Number(p.latitude), Number(p.longitude)];
      L.marker(latLngPin, {
        icon: L.divIcon({
          className: "",
          html: `<div style="background:#10b981;color:#03251c;width:30px;height:30px;border-radius:50%;display:grid;place-items:center;font-weight:800;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.6)">${idx + 1}</div>`,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        }),
      }).addTo(camadaRotaRef.current).bindPopup(
        `<b>#${idx + 1} — Pedido ${p.id_pedido || ""}</b><br/>${p.endereco || ""}`
      );
      pontosBounds.push(latLngPin);
    });

    // Polilinha real (OSRM geometry — GeoJSON coordinates são [lng, lat])
    if (rota?.geometry?.coordinates?.length) {
      const coords = rota.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
      L.polyline(coords, {
        color: "#a3e635",
        weight: 6,
        opacity: 0.95,
        lineCap: "round",
        lineJoin: "round",
      }).addTo(camadaRotaRef.current);
      // adiciona os vértices da rota ao bounds (podem se estender além dos pins)
      coords.forEach((c) => pontosBounds.push(c));
    }

    // ✅ Ajusta bounds usando L.latLngBounds direto do array de coordenadas
    if (pontosBounds.length > 0) {
      const bounds = L.latLngBounds(pontosBounds);
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.15));
      }
    }
  }, [rota, entregas, modoMapa, carregando]);

  useEffect(() => () => {
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }
  }, []);

  // Aba concluídas = histórico; aba andamento = ativos
  const listaPorAba = useMemo(() => {
    const ativos = entregas.filter((e) => !["F", "C"].includes(e.status));
    const finalizadas = entregas.filter((e) => ["F", "C"].includes(e.status));
    return aba === "andamento" ? ativos : finalizadas;
  }, [entregas, aba]);

  const totalAba = useMemo(
    () => listaPorAba.reduce((acc, e) => acc + Number(e.vl_entrega || 0), 0),
    [listaPorAba]
  );

  if (carregando) {
    return (
      <div className="mb-page">
        <div className="mb-loading">Carregando entregas e mapa…</div>
      </div>
    );
  }

  return (
    <div className="mb-page">
      <div className="mb-wrap" style={{ maxWidth: 960 }}>
        <header className="mb-topo">
          <div>
            <h1>Entregas &amp; Mapa</h1>
            <div className="mb-sub">
              <span>Acompanhe suas rotas e pedidos em tempo real</span>
            </div>
          </div>
          <button
            type="button"
            className={`mb-btn-atualizar ${atualizando ? "girando" : ""}`}
            onClick={() => carregar()}
            disabled={atualizando}
          >
            <FaSyncAlt /> Atualizar
          </button>
        </header>

        {erro && <div className="mb-erro-box">{erro}</div>}

        {/* Banner de distância / tempo */}
        {rota?.distancia_km != null && (
          <div className="mb-banner-rota">
            <div>
              <FaRoute /> <b>Distância total:</b> {Number(rota.distancia_km).toFixed(2)} km
            </div>
            <div>
              <FaClock /> <b>Tempo estimado:</b> {Math.round(rota.duracao_min || 0)} min
            </div>
            <div>
              <FaStore /> <b>Entregas ativas:</b> {rota.pins?.length || 0}
            </div>
          </div>
        )}

        {/* Mapa */}
        <div className="mb-mapa-wrap">
          <div ref={divMapaRef} className="mb-mapa" />
          <div className="mb-mapa-toggle">
            <button
              type="button"
              className={modoMapa === "satelite" ? "ativo" : ""}
              onClick={() => setModoMapa("satelite")}
            >
              Satélite
            </button>
            <button
              type="button"
              className={modoMapa === "rua" ? "ativo" : ""}
              onClick={() => setModoMapa("rua")}
            >
              Ruas
            </button>
          </div>
        </div>

        {/* Abas internas */}
        <div className="mb-abas">
          <button
            type="button"
            className={aba === "andamento" ? "ativo" : ""}
            onClick={() => setAba("andamento")}
          >
            Em Andamento ({entregas.filter((e) => !["F", "C"].includes(e.status)).length})
          </button>
          <button
            type="button"
            className={aba === "concluidas" ? "ativo" : ""}
            onClick={() => setAba("concluidas")}
          >
            Concluídas / Histórico ({entregas.filter((e) => ["F", "C"].includes(e.status)).length})
          </button>
        </div>

        {/* Lista de pedidos */}
        {listaPorAba.length === 0 ? (
          <div className="mb-card mb-vazio">
            {aba === "andamento"
              ? "Nenhuma entrega em andamento agora."
              : "Nenhuma entrega concluída no histórico."}
          </div>
        ) : (
          <ul className="mb-lista">
            {listaPorAba.map((e) => {
              const finalizada = ["F", "C"].includes(e.status);
              const zap = linkWhats(e.fone_cliente, e.nome_cliente);
              return (
                <li key={e.id_pedido} className={`mb-entrega ${finalizada ? "fim" : "andamento"}`}>
                  <div className="mb-entrega-topo">
                    <span className="mb-pedido">Pedido #{e.id_pedido}</span>
                    <span className={`mb-badge ${finalizada ? "fim" : "andamento"}`}>
                      {statusLabel(e.status)}
                    </span>
                    <span className="mb-hora">{hora(e.dt_pedido)}</span>
                  </div>

                  <strong className="mb-cliente">{e.nome_cliente || "Cliente"}</strong>
                  {e.endereco_entrega && <p className="mb-endereco">{e.endereco_entrega}</p>}

                  <div className="mb-chips">
                    <span className="mb-chip taxa">Taxa {brl(e.vl_entrega)}</span>
                    {e.forma_pagamento && <span className="mb-chip">{e.forma_pagamento}</span>}
                    {Number(e.troco) > 0 && <span className="mb-chip">Troco {brl(e.troco)}</span>}
                    <span className="mb-chip">Total {brl(e.vl_total)}</span>
                  </div>

                  <div className="mb-acoes">
                    {e.endereco_entrega && (
                      <>
                        <a className="mb-acao" href={linkMaps(e.endereco_entrega)} target="_blank" rel="noopener noreferrer">
                          <FaMapMarkerAlt /> Maps
                        </a>
                        <a className="mb-acao waze" href={linkWaze(e.endereco_entrega)} target="_blank" rel="noopener noreferrer">
                          <FaWaze /> Waze
                        </a>
                      </>
                    )}
                    {zap && (
                      <a className="mb-acao zap" href={zap} target="_blank" rel="noopener noreferrer">
                        <FaWhatsapp /> WhatsApp
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Barra de soma */}
        <div className="mb-total-aba">
          <span>Total da aba ({aba === "andamento" ? "Em andamento" : "Concluídas"})</span>
          <b>{brl(totalAba)}</b>
        </div>
      </div>
    </div>
  );
}