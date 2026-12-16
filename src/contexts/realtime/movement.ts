// src/contexts/realtime/movement.ts
//
// Constantes e cálculos puros do Tempo Real e do Modo Vigilante
// (sem estado, sem React).

import type { TrackerLocation } from '../../types/Tracker';

export const POLLING_INTERVAL = 5000;

export const VIGILANTE_POLLING_INTERVAL = 5000;

export const MOVEMENT_DISTANCE_METERS = 10;

// O Vigilante usa um raio maior: com o veículo parado, a oscilação
// normal do GPS passa fácil de 10 m e geraria alerta falso de
// movimento. 30 m é o mesmo raio que o servidor usa.
export const VIGILANTE_MOVEMENT_DISTANCE_METERS = 30;

// Falhas de rede seguidas toleradas antes de desligar o Tempo Real
// ou o Vigilante (3 x 5 s = ~15 s sem resposta do servidor).
export const MAX_CONSECUTIVE_FAILURES = 3;

// Com o WebSocket conectado, os dados chegam sozinhos na hora — o
// polling HTTP vira só uma garantia, a cada 30 s.
export const SOCKET_FALLBACK_POLL_MS = 30 * 1000;

export const MOVEMENT_SPEED_KMH = 3;

export const RECENT_ROUTE_WINDOW_MS = 10 * 60 * 1000;

// ============================================================
// DISTÂNCIA
// ============================================================

export function calculateDistanceKm(
    first: TrackerLocation,
    second: TrackerLocation
): number {
    const earthRadiusKm = 6371;

    const lat1 =
        (first.latitude * Math.PI) / 180;

    const lat2 =
        (second.latitude * Math.PI) / 180;

    const deltaLat =
        ((second.latitude - first.latitude) *
            Math.PI) /
        180;

    const deltaLng =
        ((second.longitude - first.longitude) *
            Math.PI) /
        180;

    const a =
        Math.sin(deltaLat / 2) *
        Math.sin(deltaLat / 2) +
        Math.cos(lat1) *
        Math.cos(lat2) *
        Math.sin(deltaLng / 2) *
        Math.sin(deltaLng / 2);

    const c =
        2 *
        Math.atan2(
            Math.sqrt(a),
            Math.sqrt(1 - a)
        );

    return earthRadiusKm * c;
}

export function resolveVigilanteState(
    tracker: {
        movement?: {
            moving?: boolean;
            alarmPending?: boolean;
        } | null;
        gps?: {
            velocidade?: number | null;
            latitude?: number | null;
            longitude?: number | null;
        } | null;
        routes?: Array<{
            startSource?: string | null;
            startedAt?: string | null;
        }> | null;
    },
    previousLocation: TrackerLocation | null
): {
    moving: boolean;
    alarmPending: boolean;
} {
    const movement = tracker.movement;
    const gps = tracker.gps;
    const speedKmh = Number(gps?.velocidade ?? 0);

    const latestRoute =
        Array.isArray(tracker.routes) &&
            tracker.routes.length > 0
            ? tracker.routes[0]
            : null;

    const hasRecentAlarmRoute =
        !!latestRoute &&
        latestRoute.startSource === 'ALARM_AND_SPEED' &&
        !!latestRoute.startedAt &&
        Date.now() - Date.parse(latestRoute.startedAt) <= RECENT_ROUTE_WINDOW_MS;

    let moving =
        movement?.moving ??
        speedKmh > MOVEMENT_SPEED_KMH;

    if (
        !movement?.moving &&
        previousLocation &&
        typeof gps?.latitude === 'number' &&
        typeof gps?.longitude === 'number'
    ) {
        const distanceKm = calculateDistanceKm(
            previousLocation,
            {
                latitude: gps.latitude,
                longitude: gps.longitude,
                speed: speedKmh,
                lastUpdate: new Date().toISOString(),
            }
        );

        moving = moving || distanceKm * 1000 > VIGILANTE_MOVEMENT_DISTANCE_METERS;
    }

    const alarmPending =
        movement?.alarmPending ??
        hasRecentAlarmRoute;

    return {
        moving,
        alarmPending,
    };
}
