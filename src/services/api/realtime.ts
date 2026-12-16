// src/services/api/realtime.ts
//
// WebSocket do Tempo Real / eventos.

import {
    getApiConfig,
} from '../storage/apiConfigStorage';
import {
    normalizeImei,
} from './http';
// ============================================================
// WEBSOCKET (Tempo Real / eventos)
// ============================================================

/**
 * URL do WebSocket do servidor, filtrado pelo IMEI. Mesmo host da API
 * (https -> wss, http -> ws), autenticado pela API key. null quando a
 * API não está configurada.
 */
export function buildRealtimeSocketUrl(imei: string): string | null {
    const config = getApiConfig();

    if (!config) {
        return null;
    }

    const wsBase = config.url.replace(/^http/i, 'ws');

    return (
        `${wsBase}/ws` +
        `?apiKey=${encodeURIComponent(config.apiKey)}` +
        `&imei=${encodeURIComponent(normalizeImei(imei))}`
    );
}
