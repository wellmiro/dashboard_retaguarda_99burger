import { useEffect, useRef } from "react";

/**
 * Envia, em segundo plano, a posição GPS do motoboy para o backend
 * (POST /motoboy/localizacao) enquanto `ativo` for true.
 *
 * Use `ativo = statusTrabalho === "online" || temEntregaEmAndamento`.
 *
 * Como funciona:
 *  - watchPosition (enableHighAccuracy) mantém sempre a leitura mais recente;
 *  - a cada `intervaloMs` (padrão 8s) a última leitura é enviada, sem UI nem toasts;
 *  - leituras com mais de 30s são descartadas (evita mandar posição velha);
 *  - falhas de rede/permissão são silenciosas e tentam de novo no próximo ciclo.
 *
 * Opções:
 *  - ativo:       boolean
 *  - apiUrl:      base da API, ex.: "https://api.99burger.com.br" (sem barra no fim)
 *  - getToken:    () => string | null   (JWT do motoboy logado)
 *  - intervaloMs: number (opcional, padrão 8000)
 */
export function useRastreioMotoboy({ ativo, apiUrl, getToken, intervaloMs = 8000 }) {
  const ultimaLeitura = useRef(null);
  const enviando = useRef(false);
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  useEffect(() => {
    if (!ativo || !apiUrl || typeof navigator === "undefined" || !("geolocation" in navigator)) {
      return undefined;
    }

    let encerrado = false;

    const enviar = async () => {
      const leitura = ultimaLeitura.current;
      if (encerrado || enviando.current || !leitura) return;
      if (Date.now() - leitura.recebidaEm > 30000) return;

      const jwt = getTokenRef.current && getTokenRef.current();
      if (!jwt) return;

      enviando.current = true;
      try {
        const { latitude, longitude, accuracy, speed, heading } = leitura.coords;
        await fetch(`${apiUrl}/motoboy/localizacao`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${jwt}`,
          },
          body: JSON.stringify({
            latitude,
            longitude,
            precisao: accuracy,
            velocidade: speed,
            rumo: heading,
          }),
          keepalive: true,
        });
      } catch (_) {
        // silencioso: tenta de novo no próximo ciclo
      } finally {
        enviando.current = false;
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        ultimaLeitura.current = { coords: pos.coords, recebidaEm: Date.now() };
      },
      () => {
        /* permissão negada / sem sinal: segue tentando silenciosamente */
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 }
    );

    const timer = setInterval(enviar, intervaloMs);
    const aoVoltarParaAba = () => {
      if (document.visibilityState === "visible") enviar();
    };
    document.addEventListener("visibilitychange", aoVoltarParaAba);

    return () => {
      encerrado = true;
      navigator.geolocation.clearWatch(watchId);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", aoVoltarParaAba);
      ultimaLeitura.current = null;
    };
  }, [ativo, apiUrl, intervaloMs]);
}

export default useRastreioMotoboy;