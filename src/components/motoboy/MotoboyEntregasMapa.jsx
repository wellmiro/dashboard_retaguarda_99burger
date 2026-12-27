// src/components/motoboy/MotoboyEntregasMapa.jsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  FaSyncAlt, FaMapMarkerAlt, FaWaze, FaWhatsapp, FaStore, FaRoute, FaClock,
  FaExpand, FaLocationArrow, FaDirections,
} from "react-icons/fa";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  getMinhasEntregasMotoboy,
  getRotaMapaMotoboy,
} from "../../api/Motoboy";
import FinalizarEntrega from "./FinalizarEntrega";
import { porOrdemDeEntrada } from "./ordenarEntregas";
import "./Motoboy.css";
import "./MotoboyMapa.css";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const brl = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const km = (v) =>
  Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const hora = (dt) => {
  const d = new Date(String(dt || "").replace(" ", "T"));
  return isNaN(d) ? "" : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};

// Texto que vem do banco (nome, endereço) e entra em HTML de popup do Leaflet
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const coordsValidas = (lat, lng) => {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
  if (Math.abs(la) > 90 || Math.abs(ln) > 180 || (la === 0 && ln === 0)) return null;
  return { lat: la, lng: ln };
};

// Extrai lat/lng de pedido.rota. Aceita:
//   https://www.google.com/maps?q=-23.88,-47.58   (gravado pelo checkout)
//   ...?ll=lat,lng | ?destination=lat,lng | .../@lat,lng,17z | .../place/lat,lng
//   '{"lat":-23.5,"lng":-46.6}' | "-23.5,-46.6"
const coordsDaRota = (rota) => {
  if (!rota) return null;
  const str = String(rota).trim();
  const N = "(-?\\d{1,3}(?:\\.\\d+)?)";
  const padroes = [
    new RegExp(`[?&](?:q|query|ll|destination|daddr|center)=${N}(?:%2C|,)\\s*${N}`, "i"),
    new RegExp(`@${N},${N}`),
    new RegExp(`/place/${N},${N}`),
    new RegExp(`^${N}\\s*,\\s*${N}$`),
  ];
  for (const re of padroes) {
    const m = str.match(re);
    if (m) {
      const c = coordsValidas(m[1], m[2]);
      if (c) return c;
    }
  }
  try {
    const j = JSON.parse(str);
    if (j && j.lat != null && j.lng != null) return coordsValidas(j.lat, j.lng);
  } catch (_) { /* não é JSON */ }
  return null;
};

// 1º a localização que o servidor já resolveu; 2º as coordenadas do campo rota.
// Sem coordenadas => null (NÃO se monta link só com o texto do endereço:
// o Google/Waze escolhem uma rua de mesmo nome em outra cidade).
const coordsDoPedido = (e) => {
  const l = e.localizacao;
  if (l) {
    const c = coordsValidas(l.lat, l.lng);
    if (c) return c;
  }
  return coordsDaRota(e.rota);
};

const linkMaps = ({ lat, lng }) =>
  `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
const linkWaze = ({ lat, lng }) => `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`;

// Texto de aviso sobre a localização (só para entregas ainda não finalizadas)
const avisoLocalizacao = (e, coords) => {
  const l = e.localizacao;
  if (!coords) {
    if (l?.tipo === "pendente") return "Localizando o endereço no mapa… toque em Atualizar em alguns segundos.";
    return l?.aviso || "Sem localização no mapa. Confirme o endereço com o cliente.";
  }
  if (l?.tipo === "aproximado") return l.aviso || "Local aproximado. Confirme com o cliente.";
  return null;
};

// Rota com todas as paradas no Google Maps (sem origem = posição atual do aparelho).
// O Google aceita destino + até 9 paradas intermediárias.
const linkRotaGoogle = (pinsOrdenados) => {
  const pts = pinsOrdenados.slice(0, 10);
  if (pts.length === 0) return null;
  const destino = pts[pts.length - 1];
  const paradas = pts.slice(0, -1).map((p) => `${p.latitude},${p.longitude}`).join("|");
  return (
    `https://www.google.com/maps/dir/?api=1&destination=${destino.latitude},${destino.longitude}` +
    `&travelmode=driving${paradas ? `&waypoints=${encodeURIComponent(paradas)}` : ""}`
  );
};

const linkWhats = (fone, nome) => {
  let d = String(fone || "").replace(/\D/g, "");
  if (!d) return null;
  if (d.length <= 11) d = `55${d}`;
  const msg = `Olá ${nome || ""}, sou o entregador da Kadds Burguer's, estou a caminho com seu pedido!`;
  return `https://wa.me/${d}?text=${encodeURIComponent(msg)}`;
};

// Abre o WhatsApp do motoboy com o link para o cliente enviar o GPS
const linkPedirLocalizacao = (zap, idPedido) =>
  `${zap.split("?")[0]}?text=${encodeURIComponent(
    `Olá! Sou o motoboy do seu pedido #${idPedido}. Toque no link para me enviar sua localização: https://cardapio-cliente.vercel.app/localizacao/${idPedido}`
  )}`;

const statusLabel = (s) => {
  const map = {
    P: "Pendente", A: "Aberto", F: "Finalizada", C: "Cancelado",
    E: "Em rota", R: "Pronto", W: "Aguardando pagto",
  };
  return map[s] || s;
};

// GeoJSON [lng, lat] -> Leaflet [lat, lng]
const paraLatLng = (geometry) =>
  (geometry?.coordinates || []).map(([lng, lat]) => [lat, lng]);

const mesmoConteudo = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const ESRI_IMAGEM = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_RUAS = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}";
const OSM = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";

// Esri só tem imagem até ~z17 em cidades menores: acima disso o tile vira "Map data not yet available".
// Por isso o tile nativo para em 17 (o Leaflet só amplia a imagem) e o enquadramento nunca passa de 17.
const ZOOM_NATIVO = 17;
const ZOOM_MAX_ENQUADRAR = 17;

/* ------------------------------------------------------------------ */
/* Componente                                                          */
/* ------------------------------------------------------------------ */
export default function MotoboyEntregasMapa() {
  const [params, setParams] = useSearchParams();
  const abaUrl = params.get("aba") === "concluidas" ? "concluidas" : "andamento";
  const [aba, setAba] = useState(abaUrl);

  const [entregas, setEntregas] = useState([]);
  const [rota, setRota] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [modoMapa, setModoMapa] = useState("satelite");
  const [rotaSelId, setRotaSelId] = useState("pedidos");
  const [mapaPronto, setMapaPronto] = useState(false);
  const [minhaPos, setMinhaPos] = useState(null);
  const [localizando, setLocalizando] = useState(false);

  const mapRef = useRef(null);
  const divMapaRef = useRef(null);
  const baseRef = useRef(null);          // tiles (satélite ou ruas)
  const overlayRef = useRef(null);       // rotas + pins
  const posLayerRef = useRef(null);      // bolinha "você está aqui"
  const marcadoresRef = useRef(new Map());
  const assinaturaRef = useRef(null);    // só reenquadra quando as entregas/rota mudam de verdade
  const watchRef = useRef(null);
  const primeiraPosRef = useRef(false);
  const avisoTimer = useRef(null);
  const pedidoCargaRef = useRef(0);      // ignora respostas antigas que chegam atrasadas

  const mostrarAviso = useCallback((texto) => {
    clearTimeout(avisoTimer.current);
    setAviso(texto);
    avisoTimer.current = setTimeout(() => setAviso(""), 6000);
  }, []);

  // sincroniza aba com query string
  useEffect(() => {
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.set("aba", aba);
      return next;
    }, { replace: true });
  }, [aba, setParams]);

  /* ---------------- dados ---------------- */
  const carregar = useCallback(async (silencioso = false) => {
    if (!silencioso) setAtualizando(true);
    const carga = ++pedidoCargaRef.current;
    try {
      const [resEntregas, resRota] = await Promise.all([
        getMinhasEntregasMotoboy("turno"),
        getRotaMapaMotoboy(),
      ]);
      if (carga !== pedidoCargaRef.current) return;
      const lista = resEntregas?.data?.entregas || (Array.isArray(resEntregas?.data) ? resEntregas.data : []);
      // só troca o estado se mudou: evita redesenhar o mapa (e fechar popup) a cada atualização automática
      setEntregas((prev) => (mesmoConteudo(prev, lista) ? prev : lista));
      setRota((prev) => (mesmoConteudo(prev, resRota?.data) ? prev : resRota?.data || null));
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
    return () => {
      clearInterval(t);
      clearTimeout(avisoTimer.current);
    };
  }, [carregar]);

  // tira o pedido da fila e do mapa na hora, sem esperar o servidor recalcular a rota
  const aoFinalizar = (id) => {
    setEntregas((prev) => prev.map((e) => (e.id_pedido === id ? { ...e, status: "F" } : e)));
    setRota((prev) => prev && { ...prev, pins: (prev.pins || []).filter((p) => p.id_pedido !== id) });
    carregar();
  };

  /* ---------------- valores derivados ---------------- */
  const loja = useMemo(() => {
    const e = rota?.estabelecimento;
    if (!e || e.latitude == null || e.longitude == null) return null;
    return { nome: e.nome, lat: Number(e.latitude), lng: Number(e.longitude) };
  }, [rota]);

  const pins = useMemo(
    () => (rota?.pins || []).filter((p) => p?.latitude != null && p?.longitude != null),
    [rota]
  );

  // Várias opções vindas do backend; se o backend for o antigo, monta uma só com a rota única.
  const rotas = useMemo(() => {
    if (Array.isArray(rota?.rotas) && rota.rotas.length > 0) return rota.rotas;
    if (pins.length > 0 && rota?.geometry?.coordinates?.length) {
      return [{
        id: "rapida",
        titulo: "Melhor rota",
        descricao: "",
        ordem: pins.map((p) => p.id_pedido),
        paradas: [],
        geometry: rota.geometry,
        distancia_km: rota.distancia_km,
        duracao_min: rota.duracao_min,
      }];
    }
    return [];
  }, [rota, pins]);

  const rotaAtiva = useMemo(
    () => rotas.find((r) => r.id === rotaSelId) || rotas[0] || null,
    [rotas, rotaSelId]
  );

  // pins na ordem da rota escolhida (os que não entraram na rota vão no fim)
  const pinsOrdenados = useMemo(() => {
    if (!rotaAtiva) return pins;
    const porId = new Map(pins.map((p) => [p.id_pedido, p]));
    const ordenados = rotaAtiva.ordem.map((id) => porId.get(id)).filter(Boolean);
    const usados = new Set(ordenados.map((p) => p.id_pedido));
    return [...ordenados, ...pins.filter((p) => !usados.has(p.id_pedido))];
  }, [pins, rotaAtiva]);

  const paradaPorPedido = useMemo(() => {
    const m = new Map();
    pinsOrdenados.forEach((p, i) => m.set(p.id_pedido, i + 1));
    return m;
  }, [pinsOrdenados]);

  const etaPorPedido = useMemo(() => {
    const m = new Map();
    (rotaAtiva?.paradas || []).forEach((p) => m.set(p.id_pedido, p.duracao_min_acum));
    return m;
  }, [rotaAtiva]);

  /* ---------------- mapa: criação ---------------- */
  useEffect(() => {
    if (carregando || !divMapaRef.current || mapRef.current) return;

    const map = L.map(divMapaRef.current, {
      zoomControl: true,
      attributionControl: true,
      maxZoom: 19,
    }).setView([-23.55, -46.63], 13);
    mapRef.current = map;
    setMapaPronto(true);

    // o container nasce dentro de um layout flex: recalcula o tamanho depois de pintar
    const t = setTimeout(() => map.invalidateSize(), 250);
    const onResize = () => map.invalidateSize();
    window.addEventListener("resize", onResize);

    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", onResize);
    };
  }, [carregando]);

  useEffect(() => () => {
    if (watchRef.current != null && navigator.geolocation) navigator.geolocation.clearWatch(watchRef.current);
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }
  }, []);

  /* ---------------- mapa: base (satélite / ruas) ---------------- */
  useEffect(() => {
    const map = mapRef.current;
    if (!mapaPronto || !map) return;
    if (baseRef.current) map.removeLayer(baseRef.current);

    const grupo = L.layerGroup();
    if (modoMapa === "satelite") {
      L.tileLayer(ESRI_IMAGEM, { maxZoom: 19, maxNativeZoom: ZOOM_NATIVO, attribution: "Esri World Imagery" }).addTo(grupo);
      L.tileLayer(ESRI_RUAS, { maxZoom: 19, maxNativeZoom: ZOOM_NATIVO, opacity: 0.75 }).addTo(grupo);
    } else {
      L.tileLayer(OSM, { maxZoom: 19, attribution: "© OpenStreetMap" }).addTo(grupo);
    }
    grupo.addTo(map);
    baseRef.current = grupo;
  }, [modoMapa, mapaPronto]);

  /* ---------------- mapa: enquadrar tudo ---------------- */
  const enquadrar = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const pontos = [];
    if (loja) pontos.push([loja.lat, loja.lng]);
    pinsOrdenados.forEach((p) => pontos.push([Number(p.latitude), Number(p.longitude)]));
    paraLatLng(rotaAtiva?.geometry).forEach((c) => pontos.push(c));

    if (pontos.length === 0) return;
    if (pontos.length === 1) {
      // um ponto só (ex.: sem entregas): fitBounds iria para o zoom máximo e o satélite fica sem imagem
      map.setView(pontos[0], 15);
      return;
    }
    const bounds = L.latLngBounds(pontos);
    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: ZOOM_MAX_ENQUADRAR });
    }
  }, [loja, pinsOrdenados, rotaAtiva]);

  /* ---------------- mapa: rotas + pins ---------------- */
  useEffect(() => {
    const map = mapRef.current;
    if (!mapaPronto || !map) return;

    if (overlayRef.current) map.removeLayer(overlayRef.current);
    const grupo = L.layerGroup().addTo(map);
    overlayRef.current = grupo;
    marcadoresRef.current = new Map();

    // opções que não estão selecionadas: traço fraco, só para comparar
    rotas.forEach((r) => {
      if (r.id === rotaAtiva?.id) return;
      const c = paraLatLng(r.geometry);
      if (c.length) {
        L.polyline(c, {
          color: "#cbd5e1", weight: 5, opacity: 0.55, dashArray: "4 10", lineCap: "round", interactive: false,
        }).addTo(grupo);
      }
    });

    // rota escolhida: borda escura + faixa verde + "cobrinha" de traços correndo
    const coords = paraLatLng(rotaAtiva?.geometry);
    if (coords.length) {
      L.polyline(coords, { color: "#052e1f", weight: 11, opacity: 0.55, lineCap: "round", lineJoin: "round", interactive: false }).addTo(grupo);
      L.polyline(coords, { color: "#10b981", weight: 7, opacity: 0.95, lineCap: "round", lineJoin: "round", interactive: false }).addTo(grupo);
      L.polyline(coords, { color: "#ecfdf5", weight: 3, opacity: 0.95, className: "mbm-cobra", interactive: false }).addTo(grupo);
    }

    // lanchonete
    if (loja) {
      L.marker([loja.lat, loja.lng], {
        icon: L.divIcon({ className: "mbm-loja", html: "<span>🍔</span>", iconSize: [36, 36], iconAnchor: [18, 18] }),
        zIndexOffset: 500,
      }).addTo(grupo).bindPopup(`<b>${esc(loja.nome || "Lanchonete")}</b>`);
    }

    // paradas numeradas na ordem da rota escolhida
    pinsOrdenados.forEach((p, idx) => {
      const n = idx + 1;
      const eta = (rotaAtiva?.paradas || []).find((x) => x.id_pedido === p.id_pedido)?.duracao_min_acum;
      const marker = L.marker([Number(p.latitude), Number(p.longitude)], {
        icon: L.divIcon({
          className: `mbm-pin ${n === 1 ? "proxima" : ""}`,
          html: `<span>${n}</span>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
        zIndexOffset: 1000 - n,
      }).addTo(grupo);
      marker.bindPopup(
        `<b>Parada ${n} — Pedido ${esc(p.id_pedido)}</b><br/>${esc(p.nome_cliente)}<br/>${esc(p.endereco)}` +
        (eta ? `<br/><small>Chegada estimada em ~${eta} min</small>` : "")
      );
      marcadoresRef.current.set(p.id_pedido, marker);
    });

    // enquadra só quando as entregas ou a opção de rota mudam; não briga com o zoom do motoboy
    const assinatura = `${pinsOrdenados.map((p) => p.id_pedido).join(",")}|${rotaAtiva?.id || ""}|${loja ? "l" : ""}`;
    if (assinatura !== assinaturaRef.current) {
      assinaturaRef.current = assinatura;
      enquadrar();
    }
  }, [mapaPronto, rotas, rotaAtiva, pinsOrdenados, loja, enquadrar]);

  /* ---------------- mapa: minha posição ---------------- */
  useEffect(() => {
    const map = mapRef.current;
    if (!mapaPronto || !map) return;
    if (posLayerRef.current) {
      map.removeLayer(posLayerRef.current);
      posLayerRef.current = null;
    }
    if (minhaPos) {
      posLayerRef.current = L.marker([minhaPos.lat, minhaPos.lng], {
        icon: L.divIcon({ className: "mbm-eu", html: "<span></span>", iconSize: [20, 20], iconAnchor: [10, 10] }),
        interactive: false,
        zIndexOffset: 2000,
      }).addTo(map);
    }
  }, [minhaPos, mapaPronto]);

  const alternarMinhaPosicao = () => {
    if (watchRef.current != null) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
      setMinhaPos(null);
      setLocalizando(false);
      return;
    }
    if (!navigator.geolocation) {
      mostrarAviso("Este aparelho não permite localização.");
      return;
    }
    setLocalizando(true);
    primeiraPosRef.current = true;
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMinhaPos(p);
        if (primeiraPosRef.current && mapRef.current) {
          primeiraPosRef.current = false;
          mapRef.current.flyTo([p.lat, p.lng], Math.max(mapRef.current.getZoom(), 15));
        }
      },
      () => {
        mostrarAviso("Não foi possível pegar sua localização. Libere a permissão de localização no navegador.");
        if (watchRef.current != null) navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
        setMinhaPos(null);
        setLocalizando(false);
      },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }
    );
  };

  const focarPedido = (id) => {
    const map = mapRef.current;
    const marker = marcadoresRef.current.get(id);
    if (!map || !marker) return;
    divMapaRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    map.flyTo(marker.getLatLng(), Math.max(map.getZoom(), 16));
    marker.openPopup();
  };

  /* ---------------- lista ---------------- */
  const listaPorAba = useMemo(() => {
    const ativos = entregas.filter((e) => !["F", "C"].includes(e.status));
    const finalizadas = entregas.filter((e) => ["F", "C"].includes(e.status));
    // sempre por ordem de entrada, com ou sem pino no mapa
    return (aba === "andamento" ? ativos : finalizadas).sort(porOrdemDeEntrada);
  }, [entregas, aba]);

  const totalAba = useMemo(
    () => listaPorAba.reduce((acc, e) => acc + Number(e.vl_entrega || 0), 0),
    [listaPorAba]
  );

  const semLocalizacao = rota?.sem_localizacao || [];
  const linkNavegar = linkRotaGoogle(pinsOrdenados);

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
        {aviso && <div className="mb-aviso" role="status"><span>{aviso}</span></div>}

        {semLocalizacao.length > 0 && (
          <div className="mb-aviso" role="status">
            <span>
              {semLocalizacao.length === 1
                ? `O pedido #${semLocalizacao[0].id_pedido} não tem localização no mapa.`
                : `${semLocalizacao.length} pedidos não têm localização no mapa: ${semLocalizacao.map((s) => `#${s.id_pedido}`).join(", ")}.`}{" "}
              Confirme o endereço com o cliente pelo WhatsApp.
            </span>
          </div>
        )}

        {/* Resumo da rota escolhida */}
        {rotaAtiva && (
          <div className="mb-banner-rota">
            <div>
              <FaRoute /> <b>Distância total:</b> {km(rotaAtiva.distancia_km)} km
            </div>
            <div>
              <FaClock /> <b>Tempo estimado:</b> {Math.round(rotaAtiva.duracao_min || 0)} min
            </div>
            <div>
              <FaStore /> <b>Entregas ativas:</b> {pinsOrdenados.length}
            </div>
          </div>
        )}

        {/* Opções de rota */}
        {rotas.length > 1 && (
          <div className="mbm-opcoes" role="radiogroup" aria-label="Opções de rota">
            {rotas.map((r, i) => {
              const ativa = r.id === rotaAtiva?.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="radio"
                  aria-checked={ativa}
                  className={`mbm-opcao ${ativa ? "ativa" : ""}`}
                  onClick={() => setRotaSelId(r.id)}
                >
                  <span className="mbm-opcao-n">{i + 1}</span>
                  <span className="mbm-opcao-txt">
                    <strong>{r.titulo}</strong>
                    <span>{Math.round(r.duracao_min || 0)} min, {km(r.distancia_km)} km</span>
                  </span>
                </button>
              );
            })}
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

          <div className="mbm-acoes">
            <button type="button" className="mbm-acao-mapa" onClick={enquadrar} aria-label="Ver todas as entregas no mapa" title="Ver tudo">
              <FaExpand />
            </button>
            <button
              type="button"
              className={`mbm-acao-mapa ${localizando ? "ativo" : ""}`}
              onClick={alternarMinhaPosicao}
              aria-pressed={localizando}
              aria-label="Mostrar minha posição"
              title="Minha posição"
            >
              <FaLocationArrow />
            </button>
          </div>

          {pinsOrdenados.length === 0 && (
            <div className="mbm-vazio-mapa">Nenhuma entrega em andamento. O mapa mostra só a lanchonete.</div>
          )}
        </div>

        {linkNavegar && (
          <>
            <a className="mbm-nav" href={linkNavegar} target="_blank" rel="noopener noreferrer">
              <FaDirections /> Navegar pela rota no Google Maps
            </a>
            {pinsOrdenados.length > 10 && (
              <p className="mbm-nav-nota">O Google Maps aceita até 10 paradas: o botão leva só as 10 primeiras.</p>
            )}
          </>
        )}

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
              const parada = !finalizada ? paradaPorPedido.get(e.id_pedido) : null;
              const eta = !finalizada ? etaPorPedido.get(e.id_pedido) : null;
              const temPin = !finalizada && marcadoresRef.current.has(e.id_pedido);
              const coords = coordsDoPedido(e);
              const avisoLoc = finalizada ? null : avisoLocalizacao(e, coords);
              return (
                <li key={e.id_pedido} className={`mb-entrega ${finalizada ? "fim" : "andamento"}`}>
                  <div className="mb-entrega-topo">
                    {parada && (
                      <span className={`mbm-parada ${parada === 1 ? "proxima" : ""}`}>
                        Parada {parada}{eta ? `, ~${eta} min` : ""}
                      </span>
                    )}
                    <span className="mb-pedido">Pedido #{e.id_pedido}</span>
                    <span className={`mb-badge ${finalizada ? "fim" : "andamento"}`}>
                      {statusLabel(e.status)}
                    </span>
                    <span className="mb-hora">{hora(e.dt_pedido)}</span>
                  </div>

                  <strong className="mb-cliente">{e.nome_cliente || "Cliente"}</strong>
                  {e.endereco_entrega && <p className="mb-endereco">{e.endereco_entrega}</p>}
                  {avisoLoc && <p className="mbm-sem-loc">{avisoLoc}</p>}

                  <div className="mb-chips">
                    <span className="mb-chip taxa">Taxa {brl(e.vl_entrega)}</span>
                    {e.forma_pagamento && <span className="mb-chip">{e.forma_pagamento}</span>}
                    {Number(e.troco) > 0 && <span className="mb-chip">Troco {brl(e.troco)}</span>}
                    <span className="mb-chip">Total {brl(e.vl_total)}</span>
                  </div>

                  <div className="mb-acoes">
                    {parada && (
                      <button type="button" className="mb-acao mbm-ver" onClick={() => focarPedido(e.id_pedido)} disabled={!temPin && !mapaPronto}>
                        <FaMapMarkerAlt /> Ver no mapa
                      </button>
                    )}
                    {coords && (
                      <>
                        <a className="mb-acao" href={linkMaps(coords)} target="_blank" rel="noopener noreferrer">
                          <FaMapMarkerAlt /> Maps
                        </a>
                        <a className="mb-acao waze" href={linkWaze(coords)} target="_blank" rel="noopener noreferrer">
                          <FaWaze /> Waze
                        </a>
                      </>
                    )}
                    {!finalizada && zap && (
                      <a className="mb-acao zap" href={linkPedirLocalizacao(zap, e.id_pedido)} target="_blank" rel="noopener noreferrer">
                        <FaMapMarkerAlt /> Pedir localização
                      </a>
                    )}
                    {zap && (
                      <a className="mb-acao zap" href={zap} target="_blank" rel="noopener noreferrer">
                        <FaWhatsapp /> WhatsApp
                      </a>
                    )}
                  </div>

                  {!finalizada && (
                    <FinalizarEntrega pedido={e} onFinalizado={() => aoFinalizar(e.id_pedido)} />
                  )}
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