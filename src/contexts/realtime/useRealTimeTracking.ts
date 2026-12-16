// src/contexts/realtime/useRealTimeTracking.ts
//
// Tempo Real: posição ao vivo pelo WebSocket, com polling HTTP de garantia.

import {
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';

import { checkRealtimeAvailability } from '../../services/TrackerApiService';
import type { TrackerLocation } from '../../types/Tracker';
import {
    RealtimeSocket,
    type RealtimeMessage,
} from '../../services/RealtimeSocket';
import { saveLastLocation } from '../../services/storage/LastlocationStorage';
import { normalizeServerDate } from '../../utils/serverDate';

import {
    MAX_CONSECUTIVE_FAILURES,
    MOVEMENT_DISTANCE_METERS,
    MOVEMENT_SPEED_KMH,
    POLLING_INTERVAL,
    SOCKET_FALLBACK_POLL_MS,
    calculateDistanceKm,
} from './movement';

export type RealTimeTrackingData = {
    realTimeEnabled: boolean;

    activeTrackerId: string | null;

    activeTrackerName: string | null;

    latestLocation: TrackerLocation | null;

    isMoving: boolean;

    currentTripDistanceKm: number;

    routePoints: TrackerLocation[];

    realTimeError: string | null;

    setRealTimeEnabled: (
        enabled: boolean,
        trackerId?: string,
        trackerName?: string,
        imei?: string
    ) => void;

    startRealTime: (
        trackerId: string,
        trackerName: string,
        imei: string
    ) => Promise<boolean>;

    stopRealTime: () => void;

    updateLocation: (
        location: TrackerLocation
    ) => void;
};

export function useRealTimeTracking(): RealTimeTrackingData {
    // ============================================================
    // TEMPO REAL
    // ============================================================

    const [
        realTimeEnabled,
        setRealTimeEnabledState,
    ] = useState(false);

    const [
        activeTrackerId,
        setActiveTrackerId,
    ] = useState<string | null>(null);

    const [
        activeTrackerName,
        setActiveTrackerName,
    ] = useState<string | null>(null);

    const [
        latestLocation,
        setLatestLocation,
    ] = useState<TrackerLocation | null>(
        null
    );

    const [
        isMoving,
        setIsMoving,
    ] = useState(false);

    const [
        currentTripDistanceKm,
        setCurrentTripDistanceKm,
    ] = useState(0);

    const [
        routePoints,
        setRoutePoints,
    ] = useState<TrackerLocation[]>([]);

    const [
        realTimeError,
        setRealTimeError,
    ] = useState<string | null>(null);

    const activeImeiRef =
        useRef<string | null>(null);

    // Id do rastreador do Tempo Real, pra salvar a última posição
    // no cache local a cada leitura do polling.
    const activeTrackerIdRef =
        useRef<string | null>(null);

    const pollingRef =
        useRef<ReturnType<typeof setInterval> | null>(
            null
        );

    const checkingRef =
        useRef(false);

    const realTimeFailuresRef =
        useRef(0);

    const realTimeSocketRef =
        useRef<RealtimeSocket | null>(null);

    const lastRealTimePollRef =
        useRef(0);

    const previousLocationRef =
        useRef<TrackerLocation | null>(null);

    const tripDistanceRef =
        useRef(0);

    // ============================================================
    // ATUALIZA LOCALIZAÇÃO
    // ============================================================

    const updateLocation = useCallback(
        (newLocation: TrackerLocation) => {
            const previous =
                previousLocationRef.current;

            if (previous) {
                const distanceKm =
                    calculateDistanceKm(
                        previous,
                        newLocation
                    );

                const distanceMeters =
                    distanceKm * 1000;

                const speed =
                    typeof newLocation.speed ===
                        'number'
                        ? newLocation.speed
                        : 0;

                const moving =
                    distanceMeters >=
                    MOVEMENT_DISTANCE_METERS ||
                    speed >= MOVEMENT_SPEED_KMH;

                if (moving) {
                    tripDistanceRef.current +=
                        distanceKm;

                    setCurrentTripDistanceKm(
                        tripDistanceRef.current
                    );

                    setIsMoving(true);

                    setRoutePoints(
                        previousPoints => {
                            const last =
                                previousPoints[
                                previousPoints.length -
                                1
                                ];

                            if (
                                last &&
                                last.latitude ===
                                newLocation.latitude &&
                                last.longitude ===
                                newLocation.longitude
                            ) {
                                return previousPoints;
                            }

                            return [
                                ...previousPoints,
                                newLocation,
                            ];
                        }
                    );
                } else {
                    setIsMoving(false);
                }
            } else {
                setRoutePoints([
                    newLocation,
                ]);
            }

            previousLocationRef.current =
                newLocation;

            setLatestLocation(
                newLocation
            );
        },
        []
    );

    // ============================================================
    // WEBSOCKET TEMPO REAL
    // ============================================================

    const handleRealTimeMessage =
        useCallback(
            (message: RealtimeMessage) => {
                if (message.tipo !== 'LOCATION') {
                    return;
                }

                const latitude = Number(message.latitude);
                const longitude = Number(message.longitude);

                if (
                    !Number.isFinite(latitude) ||
                    !Number.isFinite(longitude)
                ) {
                    return;
                }

                const location: TrackerLocation = {
                    latitude,
                    longitude,
                    speed: Number(message.velocidade ?? 0),
                    satellites:
                        typeof message.satelites === 'number'
                            ? message.satelites
                            : undefined,
                    lastUpdate:
                        normalizeServerDate(
                            typeof message.dataUTC === 'string'
                                ? message.dataUTC
                                : undefined
                        ) ??
                        new Date().toISOString(),
                };

                updateLocation(location);

                if (activeTrackerIdRef.current) {
                    void saveLastLocation(
                        activeTrackerIdRef.current,
                        location
                    );
                }
            },
            [updateLocation]
        );

    // ============================================================
    // LIMPAR TEMPO REAL
    // ============================================================

    const clearPolling =
        useCallback(() => {
            if (pollingRef.current) {
                clearInterval(
                    pollingRef.current
                );

                pollingRef.current =
                    null;
            }

            // Todo caminho que desliga o Tempo Real passa por aqui.
            realTimeSocketRef.current?.close();
            realTimeSocketRef.current = null;
        }, []);

    const clearRoute =
        useCallback(() => {
            setRoutePoints([]);

            previousLocationRef.current =
                null;

            tripDistanceRef.current =
                0;

            setCurrentTripDistanceKm(0);

            setIsMoving(false);
        }, []);

    // ============================================================
    // POLLING TEMPO REAL
    // ============================================================

    const pollLocation =
        useCallback(async () => {
            const imei =
                activeImeiRef.current;

            if (
                !imei ||
                checkingRef.current
            ) {
                return;
            }

            if (
                realTimeSocketRef.current?.isConnected &&
                Date.now() - lastRealTimePollRef.current <
                SOCKET_FALLBACK_POLL_MS
            ) {
                return;
            }

            lastRealTimePollRef.current = Date.now();

            checkingRef.current = true;

            // Só desliga depois de várias falhas seguidas — uma
            // oscilação isolada do 4G não derruba o Tempo Real.
            const registerFailure = () => {
                realTimeFailuresRef.current += 1;

                if (
                    realTimeFailuresRef.current <
                    MAX_CONSECUTIVE_FAILURES
                ) {
                    return;
                }

                clearPolling();

                setRealTimeEnabledState(
                    false
                );

                activeImeiRef.current =
                    null;

                setRealTimeError(
                    'A conexão com o servidor foi perdida. O Tempo Real foi desligado.'
                );
            };

            try {
                const availability =
                    await checkRealtimeAvailability(
                        imei
                    );

                if (
                    availability.status ===
                    'no-connection'
                ) {
                    registerFailure();

                    return;
                }

                realTimeFailuresRef.current = 0;

                if (
                    availability.status ===
                    'no-location'
                ) {
                    return;
                }

                if (
                    availability.status ===
                    'available' &&
                    availability.location
                ) {
                    updateLocation(
                        availability.location
                    );

                    if (activeTrackerIdRef.current) {
                        void saveLastLocation(
                            activeTrackerIdRef.current,
                            availability.location
                        );
                    }
                }
            } catch (error) {
                console.warn(
                    'Erro no polling do Tempo Real:',
                    error
                );

                registerFailure();
            } finally {
                checkingRef.current =
                    false;
            }
        }, [
            clearPolling,
            updateLocation,
        ]);

    // ============================================================
    // SET TEMPO REAL
    // ============================================================

    const setRealTimeEnabled =
        useCallback(
            (
                enabled: boolean,
                trackerId?: string,
                trackerName?: string,
                imei?: string
            ) => {
                if (!enabled) {
                    clearPolling();

                    activeImeiRef.current =
                        null;

                    setRealTimeEnabledState(
                        false
                    );

                    return;
                }

                setRealTimeError(null);

                setRealTimeEnabledState(
                    true
                );

                if (trackerId) {
                    setActiveTrackerId(
                        trackerId
                    );

                    activeTrackerIdRef.current =
                        trackerId;
                }

                if (trackerName) {
                    setActiveTrackerName(
                        trackerName
                    );
                }

                if (imei) {
                    activeImeiRef.current =
                        imei;
                }
            },
            [clearPolling]
        );

    // ============================================================
    // INICIAR TEMPO REAL
    // ============================================================

    const startRealTime =
        useCallback(
            async (
                trackerId: string,
                trackerName: string,
                imei: string
            ): Promise<boolean> => {
                clearPolling();

                setRealTimeError(null);

                setActiveTrackerId(
                    trackerId
                );

                setActiveTrackerName(
                    trackerName
                );

                activeImeiRef.current =
                    imei;

                activeTrackerIdRef.current =
                    trackerId;

                realTimeFailuresRef.current = 0;

                clearRoute();

                setLatestLocation(null);

                try {
                    const availability =
                        await checkRealtimeAvailability(
                            imei
                        );

                    if (
                        availability.status ===
                        'no-connection'
                    ) {
                        activeImeiRef.current =
                            null;

                        setRealTimeEnabledState(
                            false
                        );

                        setRealTimeError(
                            'Não foi possível conectar ao servidor. O Tempo Real não foi iniciado.'
                        );

                        return false;
                    }

                    if (
                        availability.status ===
                        'available' &&
                        availability.location
                    ) {
                        updateLocation(
                            availability.location
                        );
                    }

                    setRealTimeEnabledState(
                        true
                    );

                    pollingRef.current =
                        setInterval(() => {
                            void pollLocation();
                        }, POLLING_INTERVAL);

                    // Posição em tempo real pelo WebSocket; o polling
                    // acima vira garantia enquanto ele estiver conectado.
                    realTimeSocketRef.current =
                        new RealtimeSocket(imei, {
                            onMessage: handleRealTimeMessage,
                        });

                    return true;
                } catch (error) {
                    console.warn(
                        'Erro ao iniciar Tempo Real:',
                        error
                    );

                    activeImeiRef.current =
                        null;

                    setRealTimeEnabledState(
                        false
                    );

                    setRealTimeError(
                        'Não foi possível conectar ao servidor. Verifique a conexão e tente novamente.'
                    );

                    return false;
                }
            },
            [
                clearPolling,
                clearRoute,
                pollLocation,
                updateLocation,
                handleRealTimeMessage,
            ]
        );

    // ============================================================
    // PARAR TEMPO REAL
    // ============================================================

    const stopRealTime =
        useCallback(() => {
            clearPolling();

            activeImeiRef.current =
                null;

            activeTrackerIdRef.current =
                null;

            previousLocationRef.current =
                null;

            setRealTimeEnabledState(
                false
            );

            setLatestLocation(null);

            setIsMoving(false);

            setCurrentTripDistanceKm(0);

            setActiveTrackerId(null);

            setActiveTrackerName(null);

            tripDistanceRef.current =
                0;

            setRoutePoints([]);

            setRealTimeError(null);
        }, [clearPolling]);

    // Ao desmontar o provider, nada fica rodando.
    useEffect(() => {
        return () => {
            clearPolling();
        };
    }, [clearPolling]);

    return {
        realTimeEnabled,
        activeTrackerId,
        activeTrackerName,
        latestLocation,
        isMoving,
        currentTripDistanceKm,
        routePoints,
        realTimeError,
        setRealTimeEnabled,
        startRealTime,
        stopRealTime,
        updateLocation,
    };
}
