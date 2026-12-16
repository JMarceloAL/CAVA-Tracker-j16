// src/services/api/reports.ts
//
// Relatórios.

import {
    apiFetch,
    normalizeImei,
} from './http';
// ============================================================
// RELATÓRIOS
// ============================================================

export type ApiReportDay = {
    date: string;
    distanceKm: number;
    movingSeconds: number;
    maxSpeed: number;
    routes: number;
    // Relatório completo (servidor atualizado):
    firstDepartureAt?: string | null;
    lastArrivalAt?: string | null;
    events?: number;
};

export type ApiReportTotals = {
    distanceKm: number;
    movingSeconds: number;
    maxSpeed: number;
    routes: number;
    activeDays: number;
    events?: number;
};

export type ApiReportRoute = {
    id: string;
    startedAt: string;
    finishedAt: string;
    durationSeconds: number;
    distanceKm: number;
    maxSpeed: number;
};

/** Km, tempo e rotas de um período do dia ou de um dia da semana. */
export type ApiReportUsage = {
    distanceKm: number;
    movingSeconds: number;
    routes: number;
};

export type ApiReportPlace = {
    latitude: number;
    longitude: number;
    count: number;
    stoppedSeconds: number;
    lastAt: string;
};

export type ApiReport = {
    imei: string;
    from: string;
    to: string;
    totals: ApiReportTotals;
    days: ApiReportDay[];
    /** Rotas do período, mais recente primeiro. */
    routes: ApiReportRoute[];

    // ---- Relatório completo (campos novos; ausentes num servidor antigo)
    averages?: {
        kmPerActiveDay: number;
        avgSpeedKmh: number;
        avgRouteKm: number;
        avgRouteSeconds: number;
    };
    highlights?: {
        longestRoute: ApiReportRoute | null;
        longestDurationRoute: ApiReportRoute | null;
    };
    /** madrugada (0–6h), manha, tarde, noite — horário de Brasília. */
    dayParts?: Array<ApiReportUsage & { key: string; label: string }>;
    /** 0 = domingo … 6 = sábado. */
    weekdays?: Array<ApiReportUsage & { weekday: number }>;
    events?: {
        total: number;
        byType: Array<{ type: string; title: string; count: number }>;
    };
    /** Do fim de uma rota ao começo da seguinte. */
    stops?: {
        count: number;
        stoppedSeconds: number;
        longest: {
            latitude: number;
            longitude: number;
            startedAt: string;
            endedAt: string;
            seconds: number;
        } | null;
        places: ApiReportPlace[];
    };
    /** Período anterior de mesmo tamanho, para comparar. */
    previous?: {
        from: string;
        to: string;
        totals: ApiReportTotals;
    } | null;
};

/** Datas "AAAA-MM-DD" (horário de Brasília, inclusivas). */
export async function fetchReport(
    imei: string,
    from: string,
    to: string
): Promise<ApiReport> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/report?from=${from}&to=${to}`,
        15000
    );
}
