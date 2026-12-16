// src/services/api/history.ts
//
// Trajeto do dia e histórico por dia.

import type { ApiTrackerEvent } from './events';
import {
    apiFetch,
    normalizeImei,
    type ApiGps,
} from './http';
import type { ApiRouteDetail, ApiRouteSummary, ApiStoppedLocation } from './trackers';
// ============================================================
// TRAJETO DO DIA (todas as posições)
// ============================================================

/**
 * Posição do histórico completo do servidor. `atrasado`: chegou depois
 * (buffer do rastreador ao voltar o sinal) — não foi para o tempo real,
 * mas faz parte do trajeto.
 */
export type ApiDayPosition = ApiGps & {
    timestamp: string;
    atrasado: boolean;
};

/**
 * Todas as posições de um dia ("AAAA-MM-DD", horário de Brasília), em
 * ordem de horário.
 */
export async function fetchDayPositions(
    imei: string,
    date: string
): Promise<ApiDayPosition[]> {
    const data = await apiFetch(
        `/tracker/${normalizeImei(imei)}/positions?date=${date}`,
        20000
    );

    return Array.isArray(data?.positions) ? data.positions : [];
}

// ============================================================
// HISTÓRICO POR DIA (tela Histórico)
// ============================================================
//
// Tudo o que aconteceu num dia ("AAAA-MM-DD", Brasília), SEM limite de
// quantidade. O servidor guarda RETENCAO_DIAS (padrão 366).

export type ApiDayHistory = {
    imei: string;
    date: string;
    /** Rotas que começaram no dia, mais recente primeiro (em andamento: finishedAt null). */
    routes: ApiRouteSummary[];
    /** Paradas do dia, mais recente primeiro. */
    locations: ApiStoppedLocation[];
    /** Alertas e alarmes do dia, mais recente primeiro. */
    events: ApiTrackerEvent[];
};

/** Um dia do mês com dados, para marcar o calendário. */
export type ApiHistoryDay = {
    date: string;
    routes: number;
    events: boolean;
    positions: boolean;
};

export async function fetchDayHistory(
    imei: string,
    date: string
): Promise<ApiDayHistory> {
    const data = await apiFetch(
        `/tracker/${normalizeImei(imei)}/history/day/${date}`,
        15000
    );

    return {
        imei: data?.imei ?? normalizeImei(imei),
        date: data?.date ?? date,
        routes: Array.isArray(data?.routes) ? data.routes : [],
        locations: Array.isArray(data?.locations) ? data.locations : [],
        events: Array.isArray(data?.events) ? data.events : [],
    };
}

/** Dias com dados de um mês ("AAAA-MM"). */
export async function fetchHistoryDays(
    imei: string,
    month: string
): Promise<ApiHistoryDay[]> {
    const data = await apiFetch(
        `/tracker/${normalizeImei(imei)}/history/days?month=${month}`
    );

    return Array.isArray(data?.days) ? data.days : [];
}

/** Uma rota do histórico com TODOS os pontos. */
export async function fetchHistoryRoute(
    imei: string,
    routeId: string
): Promise<ApiRouteDetail> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/history/routes/${encodeURIComponent(routeId)}`,
        20000
    );
}
