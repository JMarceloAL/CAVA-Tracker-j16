// src/screens/History/dayMath.ts
//
// Contas do dia na tela Histórico, a partir das rotas, paradas e alertas
// que o servidor manda (/history/day): quanto tempo cada parada durou,
// tempo em movimento e a "linha do dia" (0h–24h, horário de Brasília).

import type {
    ApiRouteSummary,
    ApiStoppedLocation,
    ApiTrackerEvent,
} from '../../services/TrackerApiService';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Início do dia "AAAA-MM-DD" em Brasília (UTC-3), em ms. */
export function dayStartMs(dayKey: string): number {
    return Date.parse(`${dayKey}T00:00:00-03:00`);
}

function ms(value: string | null | undefined): number | null {
    if (!value) return null;

    const t = Date.parse(value);

    return Number.isFinite(t) ? t : null;
}

export type StopInfo = {
    stop: ApiStoppedLocation;
    startMs: number;
    /** Até quando ficou parado (null = não se sabe). */
    endMs: number | null;
    /** Ainda parado agora (última parada de hoje, sem rota depois). */
    ongoing: boolean;
};

/**
 * Paradas em ordem de horário, com o fim de cada uma = início da primeira
 * rota que começou depois dela.
 */
export function stopsWithDuration(
    stops: ApiStoppedLocation[],
    routes: ApiRouteSummary[],
    isToday: boolean
): StopInfo[] {
    const starts = routes
        .map(r => ms(r.startedAt))
        .filter((t): t is number => t !== null)
        .sort((a, b) => a - b);
    const moving = routes.some(r => !r.finishedAt);

    return stops
        .map(stop => ({ stop, startMs: ms(stop.stoppedAt) }))
        .filter((s): s is { stop: ApiStoppedLocation; startMs: number } => s.startMs !== null)
        .sort((a, b) => a.startMs - b.startMs)
        .map((item, index, list) => {
            const next = starts.find(t => t > item.startMs + 30 * 1000) ?? null;
            const last = index === list.length - 1;
            const ongoing = next === null && last && isToday && !moving;

            return {
                stop: item.stop,
                startMs: item.startMs,
                endMs: next ?? (ongoing ? Date.now() : null),
                ongoing,
            };
        });
}

/** "3 h 05 min", "12 min", "menos de 1 min". */
export function formatSpan(milliseconds: number): string {
    const minutes = Math.round(milliseconds / 60000);

    if (minutes < 1) return 'menos de 1 min';
    if (minutes < 60) return `${minutes} min`;

    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;

    return rest ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${hours} h`;
}

/** Soma do tempo das rotas do dia (em andamento conta até agora). */
export function movingMs(routes: ApiRouteSummary[]): number {
    return routes.reduce((sum, route) => {
        const start = ms(route.startedAt);
        const end = route.finishedAt ? ms(route.finishedAt) : Date.now();

        return start !== null && end !== null && end > start ? sum + (end - start) : sum;
    }, 0);
}

export type TimelinePiece = { from: number; to: number };

/** Trechos andando e marcas de alerta, de 0 a 1 ao longo do dia. */
export function dayTimeline(dayKey: string, routes: ApiRouteSummary[], events: ApiTrackerEvent[]) {
    const start = dayStartMs(dayKey);
    const clamp = (t: number) => Math.min(1, Math.max(0, (t - start) / DAY_MS));

    const moving: TimelinePiece[] = routes
        .map(route => {
            const a = ms(route.startedAt);
            const b = route.finishedAt ? ms(route.finishedAt) : Date.now();

            return a !== null && b !== null ? { from: clamp(a), to: clamp(b) } : null;
        })
        .filter((p): p is TimelinePiece => p !== null && p.to >= p.from);

    const alerts = events
        .map(event => ms(event.createdAt))
        .filter((t): t is number => t !== null)
        .map(clamp);

    return { moving, alerts };
}
