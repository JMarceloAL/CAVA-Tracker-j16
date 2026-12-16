// src/services/api/alerts.ts
//
// Configurações de alerta e cercas virtuais.

import {
    DEFAULT_TIMEOUT_MS,
    apiFetch,
    normalizeImei,
} from './http';
// ============================================================
// CONFIGURAÇÕES DE ALERTA
// ============================================================

export type ApiAlertSettings = {
    speed: { enabled: boolean; limitKmh: number };
    ignition: { enabled: boolean; start: string; end: string };
    offline: { enabled: boolean; minutes: number };
    powerCut: { enabled: boolean };
};

export async function fetchAlertSettings(
    imei: string
): Promise<ApiAlertSettings> {
    return apiFetch(`/tracker/${normalizeImei(imei)}/settings`);
}

export async function saveAlertSettings(
    imei: string,
    settings: ApiAlertSettings
): Promise<ApiAlertSettings> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/settings`,
        DEFAULT_TIMEOUT_MS,
        { method: 'PUT', body: settings }
    );
}

// ============================================================
// CERCAS VIRTUAIS
// ============================================================

export type ApiGeofence = {
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    notifyEnter: boolean;
    notifyExit: boolean;
    createdAt?: string;
};

export type GeofenceInput = Omit<ApiGeofence, 'id' | 'createdAt'>;

export async function fetchGeofences(
    imei: string
): Promise<ApiGeofence[]> {
    const data = await apiFetch(
        `/tracker/${normalizeImei(imei)}/geofences`
    );

    return Array.isArray(data?.geofences) ? data.geofences : [];
}

export async function createGeofence(
    imei: string,
    input: GeofenceInput
): Promise<ApiGeofence> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/geofences`,
        DEFAULT_TIMEOUT_MS,
        { method: 'POST', body: input }
    );
}

export async function updateGeofence(
    imei: string,
    id: string,
    input: Partial<GeofenceInput>
): Promise<ApiGeofence> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/geofences/${encodeURIComponent(id)}`,
        DEFAULT_TIMEOUT_MS,
        { method: 'PUT', body: input }
    );
}

export async function deleteGeofence(
    imei: string,
    id: string
): Promise<void> {
    await apiFetch(
        `/tracker/${normalizeImei(imei)}/geofences/${encodeURIComponent(id)}`,
        DEFAULT_TIMEOUT_MS,
        { method: 'DELETE' }
    );
}
