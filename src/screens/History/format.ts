// src/screens/History/format.ts
//
// Conversões e textos da tela de Histórico.

import type { ApiStoppedLocation } from '../../services/TrackerApiService';
import type { TrackerLocation } from '../../types/Tracker';
import { normalizeServerDate } from '../../utils/serverDate';

/** Parada do servidor no formato de localização do app (mapa). */
export function stopToLocation(stop: ApiStoppedLocation): TrackerLocation {
    return {
        latitude: stop.latitude,
        longitude: stop.longitude,
        speed: stop.velocidade,
        satellites: stop.satelites,
        // stoppedAt = quando o veículo chegou e parou (ISO).
        lastUpdate: stop.stoppedAt ?? normalizeServerDate(stop.dataUTC),
    };
}

export function formatTime(value: string | null) {
    if (!value) {
        return '—';
    }

    const date = new Date(value);

    return isNaN(date.getTime())
        ? value
        : date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function formatDistance(
    km: number
) {
    return `${km
        .toFixed(2)
        .replace('.', ',')} km`;
}

export function formatRouteDuration(
    startTime?: string,
    endTime?: string
) {
    if (!startTime) {
        return 'Duração não disponível';
    }

    const start = new Date(startTime);
    const end = new Date(endTime ?? startTime);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return 'Duração não disponível';
    }

    const diffMs = Math.max(0, end.getTime() - start.getTime());
    const totalSeconds = Math.floor(diffMs / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
        return `Tempo: ${hours}h ${minutes}m`;
    }

    if (minutes > 0) {
        return `Tempo: ${minutes}m ${seconds}s`;
    }

    return `Tempo: ${seconds}s`;
}
