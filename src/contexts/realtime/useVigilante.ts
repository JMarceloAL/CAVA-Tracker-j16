// src/contexts/realtime/useVigilante.ts
//
// Modo Vigilante: avisa quando o veículo se move ou o servidor gera um
// alerta, e mantém o serviço em segundo plano ligado junto.

import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';

import {
    fetchTrackerData,
    fetchTrackerEvents,
    type ApiTrackerEvent,
} from '../../services/TrackerApiService';
import type { TrackerLocation } from '../../types/Tracker';
import {
    sendMovementNotification,
    sendTrackerEventNotification,
} from '../../services/NotificationService';
import {
    RealtimeSocket,
    type RealtimeMessage,
} from '../../services/RealtimeSocket';
import { saveLastLocation } from '../../services/storage/LastlocationStorage';
import { normalizeServerDate } from '../../utils/serverDate';
import {
    addStopRequestedListener,
    startVigilanteBackground,
    stopVigilanteBackground,
} from '../../services/VigilanteBackground';

import {
    MAX_CONSECUTIVE_FAILURES,
    SOCKET_FALLBACK_POLL_MS,
    VIGILANTE_POLLING_INTERVAL,
    resolveVigilanteState,
} from './movement';

export type VigilanteData = {
    vigilanteEnabled: boolean;

    activeVigilanteTrackerId: string | null;

    activeVigilanteTrackerName: string | null;

    vigilanteError: string | null;

    startVigilante: (
        trackerId: string,
        trackerName: string,
        imei: string
    ) => Promise<boolean>;

    stopVigilante: () => void;
};

export function useVigilante(): VigilanteData {
    // ============================================================
    // VIGILANTE
    // ============================================================

    const [
        vigilanteEnabled,
        setVigilanteEnabledState,
    ] = useState(false);

    const [
        activeVigilanteTrackerId,
        setActiveVigilanteTrackerId,
    ] = useState<string | null>(null);

    const [
        activeVigilanteTrackerName,
        setActiveVigilanteTrackerName,
    ] = useState<string | null>(null);

    const [
        vigilanteError,
        setVigilanteError,
    ] = useState<string | null>(null);

    const vigilanteImeiRef =
        useRef<string | null>(null);

    const vigilanteTrackerNameRef =
        useRef('O rastreador');

    const vigilanteTrackerIdRef =
        useRef<string | null>(null);

    const vigilantePollingRef =
        useRef<ReturnType<typeof setInterval> | null>(
            null
        );

    const vigilanteCheckingRef =
        useRef(false);

    const vigilanteFailuresRef =
        useRef(0);

    const vigilanteSocketRef =
        useRef<RealtimeSocket | null>(null);

    const lastVigilantePollRef =
        useRef(0);

    // Eventos (alertas/alarmes do servidor) já notificados, e o
    // horário do mais recente — evita notificar duas vezes o mesmo
    // evento (chega pelo WebSocket E pelo polling).
    const notifiedEventIdsRef =
        useRef<Set<string>>(new Set());

    const vigilanteEventsSinceRef =
        useRef<string | null>(null);

    const vigilanteMovingRef =
        useRef(false);

    const vigilanteAlarmRef =
        useRef(false);

    const vigilantePreviousLocationRef =
        useRef<TrackerLocation | null>(null);

    // ============================================================
    // LIMPAR VIGILANTE
    // ============================================================

    const clearVigilantePolling =
        useCallback(() => {
            if (
                vigilantePollingRef.current
            ) {
                clearInterval(
                    vigilantePollingRef.current
                );

                vigilantePollingRef.current =
                    null;
            }

            // Todo caminho que desliga o Vigilante passa por aqui.
            vigilanteSocketRef.current?.close();
            vigilanteSocketRef.current = null;
        }, []);

    // ============================================================
    // EVENTOS DO SERVIDOR (alertas e alarmes)
    // ============================================================

    const notifyVigilanteEvent =
        useCallback((event: ApiTrackerEvent) => {
            if (
                !event?.id ||
                notifiedEventIdsRef.current.has(event.id)
            ) {
                return;
            }

            notifiedEventIdsRef.current.add(event.id);

            if (
                !vigilanteEventsSinceRef.current ||
                event.createdAt > vigilanteEventsSinceRef.current
            ) {
                vigilanteEventsSinceRef.current =
                    event.createdAt;
            }

            void sendTrackerEventNotification(
                vigilanteTrackerNameRef.current,
                event
            );
        }, []);

    const handleVigilanteMessage =
        useCallback(
            (message: RealtimeMessage) => {
                if (message.tipo === 'EVENT' && message.event) {
                    notifyVigilanteEvent(
                        message.event as ApiTrackerEvent
                    );
                    return;
                }

                // Servidor confirmou início/fim de movimento (rota).
                if (message.tipo === 'MOVEMENT') {
                    if (
                        message.moving === true &&
                        !vigilanteMovingRef.current
                    ) {
                        void sendMovementNotification(
                            vigilanteTrackerNameRef.current
                        );
                    }

                    vigilanteMovingRef.current =
                        message.moving === true;
                }
            },
            [notifyVigilanteEvent]
        );

    // ============================================================
    // POLLING VIGILANTE
    // ============================================================

    const pollVigilante =
        useCallback(async () => {
            const imei =
                vigilanteImeiRef.current;

            if (
                !imei ||
                vigilanteCheckingRef.current
            ) {
                return;
            }

            if (
                vigilanteSocketRef.current?.isConnected &&
                Date.now() - lastVigilantePollRef.current <
                SOCKET_FALLBACK_POLL_MS
            ) {
                return;
            }

            lastVigilantePollRef.current = Date.now();

            vigilanteCheckingRef.current =
                true;

            try {
                const tracker =
                    await fetchTrackerData(
                        imei
                    );

                vigilanteFailuresRef.current = 0;

                // Alertas/alarmes gerados pelo servidor desde a última
                // consulta (garantia, caso o WebSocket tenha caído).
                const events =
                    await fetchTrackerEvents(imei, {
                        limit: 20,
                        since:
                            vigilanteEventsSinceRef.current ??
                            undefined,
                    });

                [...events]
                    .reverse()
                    .forEach(notifyVigilanteEvent);

                // Rastreador offline NÃO desliga o Vigilante: o J16
                // costuma entrar em modo sleep / perder o GPRS com o
                // veículo parado — exatamente quando a vigilância
                // importa. O polling continua e, quando ele voltar a
                // mandar dados (ex: movimento), a notificação sai.

                const status = resolveVigilanteState(
                    tracker,
                    vigilantePreviousLocationRef.current
                );

                if (
                    status.moving &&
                    !vigilanteMovingRef.current
                ) {
                    void sendMovementNotification(
                        vigilanteTrackerNameRef.current
                    );
                }

                // Alarmes são notificados pelos eventos do servidor
                // (com o tipo do alarme), não mais por alarmPending.

                vigilanteMovingRef.current =
                    status.moving;

                vigilanteAlarmRef.current =
                    status.alarmPending;

                if (
                    tracker.gps &&
                    typeof tracker.gps.latitude === 'number' &&
                    typeof tracker.gps.longitude === 'number'
                ) {
                    const currentLocation: TrackerLocation = {
                        latitude: tracker.gps.latitude,
                        longitude: tracker.gps.longitude,
                        speed: Number(tracker.gps.velocidade ?? 0),
                        satellites: tracker.gps.satelites,
                        lastUpdate:
                            normalizeServerDate(tracker.gps.dataUTC) ??
                            new Date().toISOString(),
                    };

                    vigilantePreviousLocationRef.current =
                        currentLocation;

                    if (vigilanteTrackerIdRef.current) {
                        void saveLastLocation(
                            vigilanteTrackerIdRef.current,
                            currentLocation
                        );
                    }
                }
            } catch (error) {
                console.warn(
                    'Erro no polling do Modo Vigilante:',
                    error
                );

                vigilanteFailuresRef.current += 1;

                if (
                    vigilanteFailuresRef.current <
                    MAX_CONSECUTIVE_FAILURES
                ) {
                    return;
                }

                clearVigilantePolling();

                setVigilanteEnabledState(
                    false
                );

                vigilanteImeiRef.current =
                    null;

                setVigilanteError(
                    'A conexão com o servidor foi perdida. O Modo Vigilante foi desligado.'
                );
            } finally {
                vigilanteCheckingRef.current =
                    false;
            }
        }, [
            clearVigilantePolling,
            notifyVigilanteEvent,
        ]);

    // ============================================================
    // INICIAR VIGILANTE
    // ============================================================

    const startVigilante =
        useCallback(
            async (
                trackerId: string,
                trackerName: string,
                imei: string
            ): Promise<boolean> => {
                clearVigilantePolling();

                setVigilanteError(null);

                vigilanteCheckingRef.current =
                    false;

                setActiveVigilanteTrackerId(
                    trackerId
                );

                setActiveVigilanteTrackerName(
                    trackerName
                );

                vigilanteTrackerNameRef.current =
                    trackerName;

                vigilanteTrackerIdRef.current =
                    trackerId;

                vigilanteImeiRef.current =
                    imei;

                vigilanteFailuresRef.current = 0;

                try {
                    // Pode iniciar com o rastreador offline (em modo
                    // sleep, por exemplo) — basta o servidor responder.
                    const tracker =
                        await fetchTrackerData(
                            imei
                        );

                    const initialStatus = resolveVigilanteState(
                        tracker,
                        vigilantePreviousLocationRef.current
                    );

                    vigilanteMovingRef.current =
                        initialStatus.moving;

                    vigilanteAlarmRef.current =
                        initialStatus.alarmPending;

                    if (
                        tracker.gps &&
                        typeof tracker.gps.latitude === 'number' &&
                        typeof tracker.gps.longitude === 'number'
                    ) {
                        vigilantePreviousLocationRef.current = {
                            latitude: tracker.gps.latitude,
                            longitude: tracker.gps.longitude,
                            speed: Number(tracker.gps.velocidade ?? 0),
                            lastUpdate:
                                normalizeServerDate(tracker.gps.dataUTC) ??
                                new Date().toISOString(),
                        };
                    }

                    // Só notifica eventos criados a partir de agora.
                    notifiedEventIdsRef.current = new Set();

                    const latestEvents =
                        await fetchTrackerEvents(imei, { limit: 1 })
                            .catch(() => []);

                    vigilanteEventsSinceRef.current =
                        latestEvents[0]?.createdAt ??
                        new Date().toISOString();

                    setVigilanteEnabledState(
                        true
                    );

                    /*
                     * Faz uma primeira consulta imediatamente.
                     * Depois continua a cada 5 segundos.
                     */
                    vigilantePollingRef.current =
                        setInterval(() => {
                            void pollVigilante();
                        }, VIGILANTE_POLLING_INTERVAL);

                    // Alertas e movimento na hora, pelo WebSocket.
                    vigilanteSocketRef.current =
                        new RealtimeSocket(imei, {
                            onMessage: handleVigilanteMessage,
                        });

                    return true;
                } catch (error) {
                    console.warn(
                        'Erro ao iniciar Modo Vigilante:',
                        error
                    );

                    vigilanteImeiRef.current =
                        null;

                    setVigilanteEnabledState(
                        false
                    );

                    setActiveVigilanteTrackerId(
                        null
                    );

                    setActiveVigilanteTrackerName(
                        null
                    );

                    setVigilanteError(
                        'Não foi possível conectar ao servidor. Verifique a conexão e tente novamente.'
                    );

                    return false;
                }
            },
            [
                clearVigilantePolling,
                pollVigilante,
                handleVigilanteMessage,
            ]
        );

    // ============================================================
    // PARAR VIGILANTE
    // ============================================================

    const stopVigilante =
        useCallback(() => {
            clearVigilantePolling();

            vigilanteImeiRef.current =
                null;

            vigilanteTrackerIdRef.current =
                null;

            vigilanteMovingRef.current =
                false;

            vigilanteAlarmRef.current =
                false;

            vigilanteCheckingRef.current =
                false;

            vigilantePreviousLocationRef.current =
                null;

            setVigilanteEnabledState(
                false
            );

            setActiveVigilanteTrackerId(
                null
            );

            setActiveVigilanteTrackerName(
                null
            );

            setVigilanteError(null);
        }, [
            clearVigilantePolling,
        ]);

    // ============================================================
    // VIGILANTE EM SEGUNDO PLANO (serviço em primeiro plano)
    // ============================================================
    //
    // Segue o estado do Vigilante: qualquer caminho que liga ou
    // desliga o Vigilante (botão, logout, exclusão do rastreador,
    // falhas de rede, reset) liga/desliga o serviço junto.

    useEffect(() => {
        if (!vigilanteEnabled) {
            stopVigilanteBackground();
            return;
        }

        startVigilanteBackground(
            activeVigilanteTrackerName ??
            'o rastreador'
        );
    }, [
        vigilanteEnabled,
        activeVigilanteTrackerName,
    ]);

    // Botão "Desligar" da notificação do serviço.
    useEffect(() => {
        const subscription =
            addStopRequestedListener(() => {
                stopVigilante();
            });

        return () => {
            subscription.remove();
        };
    }, [
        stopVigilante,
    ]);

    // Ao desmontar o provider, nada fica rodando.
    useEffect(() => {
        return () => {
            clearVigilantePolling();
        };
    }, [clearVigilantePolling]);

    return {
        vigilanteEnabled,
        activeVigilanteTrackerId,
        activeVigilanteTrackerName,
        vigilanteError,
        startVigilante,
        stopVigilante,
    };
}
