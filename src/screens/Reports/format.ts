// src/screens/Reports/format.ts
//
// Períodos e formatação dos números do relatório (tela, CSV e PDF).

import { shiftDay, todayKey } from '../../utils/dayTrack';
import { eventAppearance } from '../../utils/trackerEvents';
import type { FuelSettings } from '../../components/FuelSettingsModal';

export type PeriodKey = '7d' | '30d' | 'month' | 'lastMonth' | 'year' | '12m' | 'custom';

export const PERIODS: { key: PeriodKey; label: string }[] = [
    { key: '7d', label: '7 dias' },
    { key: '30d', label: '30 dias' },
    { key: 'month', label: 'Este mês' },
    { key: 'lastMonth', label: 'Mês passado' },
    { key: 'year', label: 'Este ano' },
    { key: '12m', label: '12 meses' },
    { key: 'custom', label: 'Personalizado' },
];

// Período máximo que o servidor aceita (e guarda).
export const MAX_PERIOD_DAYS = 366;

// Lista de rotas: mostra aos poucos.
export const ROUTES_PAGE = 20;

export const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

// Nomes por tipo de alerta no relatório (agrupado, sem nome de cerca).
export const EVENT_TYPE_LABELS: Record<string, string> = {
    SPEEDING: 'Excesso de velocidade',
    GEOFENCE_ENTER: 'Entrada em cerca virtual',
    GEOFENCE_EXIT: 'Saída de cerca virtual',
    IGNITION_FORBIDDEN: 'Ignição fora do horário',
    POWER_CUT: 'Corte de alimentação',
    OFFLINE: 'Rastreador sem comunicação',
    ONLINE: 'Comunicação retomada',
    ALARM: 'Alarmes do rastreador',
    DEVICE_CONFIG: 'Configuração do aparelho',
    CLOCK_OFFSET: 'Relógio do rastreador',
    COMMAND: 'Comandos enviados',
};

export type Range = { from: string; to: string };

export function periodRange(period: PeriodKey, custom: Range | null): Range {
    const today = todayKey();
    const [year] = today.split('-').map(Number);

    switch (period) {
        case '30d':
            return { from: shiftDay(today, -29), to: today };

        case 'month':
            return { from: `${today.slice(0, 7)}-01`, to: today };

        case 'lastMonth': {
            const firstOfMonth = `${today.slice(0, 7)}-01`;
            const lastOfPrevious = shiftDay(firstOfMonth, -1);

            return { from: `${lastOfPrevious.slice(0, 7)}-01`, to: lastOfPrevious };
        }

        case 'year':
            return { from: `${year}-01-01`, to: today };

        case '12m':
            return { from: shiftDay(today, -(MAX_PERIOD_DAYS - 1)), to: today };

        case 'custom':
            if (custom) return custom;
            return { from: shiftDay(today, -6), to: today };

        case '7d':
        default:
            return { from: shiftDay(today, -6), to: today };
    }
}

export function formatKm(km: number): string {
    return `${km.toFixed(km >= 100 ? 0 : 1).replace('.', ',')} km`;
}

export function formatDuration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.round((seconds % 3600) / 60);

    if (hours >= 48) {
        const days = Math.floor(hours / 24);
        return `${days}d ${hours % 24}h`;
    }

    if (hours === 0) return `${minutes} min`;

    return `${hours}h ${String(minutes).padStart(2, '0')}min`;
}

export function formatMoney(value: number): string {
    return `R$ ${value.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

/** "2026-10-06" -> "06/10" */
export function formatDay(key: string, withYear = false): string {
    const [year, month, day] = key.split('-');

    return withYear ? `${day}/${month}/${year}` : `${day}/${month}`;
}

export function weekday(key: string): string {
    return ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][
        new Date(`${key}T12:00:00Z`).getUTCDay()
    ];
}

/** Hora local "HH:MM" de um ISO (ou "—"). */
export function formatClock(iso?: string | null): string {
    if (!iso) return '—';

    const date = new Date(iso);

    return isNaN(date.getTime())
        ? '—'
        : date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

/** "06/10 07:12" de um ISO. */
export function formatDateTime(iso?: string | null): string {
    if (!iso) return '—';

    const date = new Date(iso);

    if (isNaN(date.getTime())) return '—';

    return `${date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${formatClock(iso)}`;
}

/** "+12%" / "-5%" / "igual" em relação ao período anterior (null = sem base). */
export function delta(current: number, previous?: number): string | null {
    if (previous === undefined) return null;

    if (previous === 0) return current > 0 ? 'novo' : null;

    const percent = Math.round(((current - previous) / previous) * 100);

    if (percent === 0) return 'igual';

    return `${percent > 0 ? '+' : ''}${percent}%`;
}

export function eventLabel(type: string, title: string): string {
    return EVENT_TYPE_LABELS[type] ?? title ?? eventAppearance({ type }).label;
}

export function escapeHtml(value: string): string {
    return value.replace(/[&<>"]/g, char => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char] as string
    ));
}

/** Litros e custo estimados para uma distância (null sem consumo configurado). */
export function fuelEstimate(km: number, fuel: FuelSettings | null) {
    if (!fuel) return null;

    const liters = km / fuel.kmPerLiter;

    return { liters, cost: liters * fuel.pricePerLiter };
}
