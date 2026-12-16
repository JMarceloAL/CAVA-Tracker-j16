// src/services/api/events.ts
//
// Eventos (alertas e alarmes).

import {
    apiFetch,
    normalizeImei,
} from './http';
// ============================================================
// EVENTOS (alertas e alarmes)
// ============================================================

export type TrackerEventType =
    | 'SPEEDING'
    | 'IGNITION_FORBIDDEN'
    | 'OFFLINE'
    | 'ONLINE'
    | 'POWER_CUT'
    | 'GEOFENCE_ENTER'
    | 'GEOFENCE_EXIT'
    | 'ALARM'
    // configuração do aparelho atrapalha o servidor (vibração desligada...)
    | 'DEVICE_CONFIG'
    // relógio/fuso do rastreador errado
    | 'CLOCK_OFFSET'
    // bloqueio/desbloqueio enviado pelo servidor
    | 'COMMAND';

export type ApiTrackerEvent = {
    id: string;
    imei: string;
    type: TrackerEventType | string;
    title: string;
    message: string;
    latitude: number | null;
    longitude: number | null;
    createdAt: string;
    data?: Record<string, unknown> | null;
};

/**
 * Eventos mais recentes primeiro. `since` (ISO): só os criados depois.
 */
export async function fetchTrackerEvents(
    imei: string,
    { limit = 50, since }: { limit?: number; since?: string } = {}
): Promise<ApiTrackerEvent[]> {
    const query =
        `?limit=${limit}` +
        (since ? `&since=${encodeURIComponent(since)}` : '');

    const data = await apiFetch(
        `/tracker/${normalizeImei(imei)}/events${query}`
    );

    return Array.isArray(data?.events) ? data.events : [];
}
