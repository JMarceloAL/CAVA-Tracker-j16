// src/screens/Reports/reportExport.ts
//
// Conteúdo dos arquivos exportados pelo relatório. Só monta o texto;
// gravar e compartilhar fica na tela.

import type { ApiReport } from '../../services/TrackerApiService';
import type { FuelSettings } from '../../components/FuelSettingsModal';

import {
    WEEKDAY_LABELS,
    delta,
    escapeHtml,
    eventLabel,
    formatClock,
    formatDateTime,
    formatDay,
    formatDuration,
    formatKm,
    formatMoney,
    fuelEstimate,
    weekday,
} from './format';

/** Nome do arquivo, sem extensão. */
export function reportFileBaseName(trackerName: string | undefined, report: ApiReport): string {
    const name = (trackerName ?? 'rastreador')
        .normalize('NFD')
        .replace(/[^\w-]+/g, '_');

    return `relatorio_${name}_${report.from}_a_${report.to}`;
}

/** CSV com ";" e vírgula decimal: abre direto no Excel em português. */
export function buildReportCsv(report: ApiReport, fuel: FuelSettings | null): string {
    const decimal = (value: number) => value.toFixed(2).replace('.', ',');
    const estimate = fuelEstimate(report.totals.distanceKm, fuel);

    // Separador ";" e vírgula decimal: abre direto no Excel em português.
    const lines = [
        'Data;Distância (km);Tempo em movimento (min);Velocidade máxima (km/h);Rotas;Primeira saída;Última chegada;Alertas',
        ...report.days.map(day =>
            [
                formatDay(day.date, true),
                decimal(day.distanceKm),
                Math.round(day.movingSeconds / 60),
                day.maxSpeed,
                day.routes,
                day.firstDepartureAt ? formatClock(day.firstDepartureAt) : '',
                day.lastArrivalAt ? formatClock(day.lastArrivalAt) : '',
                day.events ?? '',
            ].join(';')
        ),
        [
            'TOTAL',
            decimal(report.totals.distanceKm),
            Math.round(report.totals.movingSeconds / 60),
            report.totals.maxSpeed,
            report.totals.routes,
            '',
            '',
            report.totals.events ?? '',
        ].join(';'),
    ];

    if (report.averages) {
        lines.push(
            '',
            'Médias',
            `Km por dia de uso;${decimal(report.averages.kmPerActiveDay)}`,
            `Velocidade média (km/h);${decimal(report.averages.avgSpeedKmh)}`,
            `Km por rota;${decimal(report.averages.avgRouteKm)}`,
            `Duração média da rota (min);${Math.round(report.averages.avgRouteSeconds / 60)}`
        );
    }

    if (estimate) {
        lines.push(
            '',
            'Custo estimado',
            `Consumo (km/l);${decimal(fuel!.kmPerLiter)}`,
            `Preço do litro (R$);${decimal(fuel!.pricePerLiter)}`,
            `Litros;${decimal(estimate.liters)}`,
            `Custo (R$);${decimal(estimate.cost)}`
        );
    }

    if (report.events?.byType.length) {
        lines.push('', 'Alertas por tipo;Quantidade');
        report.events.byType.forEach(item =>
            lines.push(`${eventLabel(item.type, item.title)};${item.count}`)
        );
    }

    if (report.stops?.places.length) {
        lines.push('', 'Locais onde mais parou;Latitude;Longitude;Vezes;Tempo parado (min)');
        report.stops.places.forEach((place, index) =>
            lines.push(
                [
                    `Local ${index + 1}`,
                    place.latitude.toFixed(5).replace('.', ','),
                    place.longitude.toFixed(5).replace('.', ','),
                    place.count,
                    Math.round(place.stoppedSeconds / 60),
                ].join(';')
            )
        );
    }

    lines.push('', 'Rotas;Início;Fim;Distância (km);Duração (min);Velocidade máxima (km/h)');
    report.routes.forEach(route =>
        lines.push(
            [
                '',
                formatDateTime(route.startedAt),
                formatDateTime(route.finishedAt),
                decimal(route.distanceKm),
                Math.round(route.durationSeconds / 60),
                route.maxSpeed,
            ].join(';')
        )
    );

    return lines.join('\r\n');
}

/**
 * HTML do PDF. firstStoredDay: dia mais antigo que o servidor ainda
 * guarda — antes dele não há base para comparar.
 */
export function buildReportPdfHtml(
    report: ApiReport,
    fuel: FuelSettings | null,
    trackerName: string,
    firstStoredDay: string
): string {
    const estimate = fuelEstimate(report.totals.distanceKm, fuel);

    const rows = report.days
        .map(day => `
            <tr${day.routes === 0 ? ' class="empty"' : ''}>
                <td>${formatDay(day.date, true)} (${weekday(day.date)})</td>
                <td>${formatKm(day.distanceKm)}</td>
                <td>${formatDuration(day.movingSeconds)}</td>
                <td>${day.maxSpeed} km/h</td>
                <td>${day.routes}</td>
                <td>${formatClock(day.firstDepartureAt)} – ${formatClock(day.lastArrivalAt)}</td>
                <td>${day.events ?? ''}</td>
            </tr>`)
        .join('');

    const card = (value: string, label: string, compare?: string | null) =>
        `<div class="card"><b>${value}</b><span>${label}${compare ? ` · ${compare}` : ''}</span></div>`;

    const comparable =
        report.previous && report.previous.from >= firstStoredDay ? report.previous : null;
    const previous = comparable?.totals;

    const averages = report.averages
        ? `<h2>Médias e destaques</h2>
           <div class="cards">
               ${card(formatKm(report.averages.kmPerActiveDay), 'por dia de uso')}
               ${card(`${report.averages.avgSpeedKmh.toFixed(0)} km/h`, 'velocidade média')}
               ${card(formatKm(report.averages.avgRouteKm), 'por rota')}
               ${card(formatDuration(report.averages.avgRouteSeconds), 'duração média da rota')}
           </div>
           ${report.highlights?.longestRoute
                ? `<p>Maior rota: ${formatKm(report.highlights.longestRoute.distanceKm)} em ${formatDateTime(report.highlights.longestRoute.startedAt)} (${formatDuration(report.highlights.longestRoute.durationSeconds)})</p>`
                : ''}`
        : '';

    const fuelHtml = estimate
        ? `<h2>Custo estimado</h2>
           <p>${formatKm(report.totals.distanceKm)} ÷ ${String(fuel!.kmPerLiter).replace('.', ',')} km/l = ${estimate.liters.toFixed(1).replace('.', ',')} litros × ${formatMoney(fuel!.pricePerLiter)} = <b>${formatMoney(estimate.cost)}</b></p>`
        : '';

    const usage = report.dayParts && report.weekdays
        ? `<h2>Horários de uso</h2>
           <table><tr><th>Período do dia</th><th>Distância</th><th>Em movimento</th><th>Rotas</th></tr>
           ${report.dayParts.map(part => `<tr><td>${part.label}</td><td>${formatKm(part.distanceKm)}</td><td>${formatDuration(part.movingSeconds)}</td><td>${part.routes}</td></tr>`).join('')}
           </table>
           <table><tr><th>Dia da semana</th><th>Distância</th><th>Em movimento</th><th>Rotas</th></tr>
           ${report.weekdays.map(item => `<tr><td>${WEEKDAY_LABELS[item.weekday]}</td><td>${formatKm(item.distanceKm)}</td><td>${formatDuration(item.movingSeconds)}</td><td>${item.routes}</td></tr>`).join('')}
           </table>`
        : '';

    const alerts = report.events
        ? `<h2>Alertas (${report.events.total})</h2>
           ${report.events.byType.length
                ? `<table><tr><th>Tipo</th><th>Quantidade</th></tr>${report.events.byType.map(item => `<tr><td>${escapeHtml(eventLabel(item.type, item.title))}</td><td>${item.count}</td></tr>`).join('')}</table>`
                : '<p>Nenhum alerta no período.</p>'}`
        : '';

    const stops = report.stops
        ? `<h2>Paradas</h2>
           <p>${report.stops.count} paradas · ${formatDuration(report.stops.stoppedSeconds)} parado</p>
           ${report.stops.places.length
                ? `<table><tr><th>Local</th><th>Coordenadas</th><th>Vezes</th><th>Tempo parado</th></tr>${report.stops.places.map((place, index) => `<tr><td>Local ${index + 1}</td><td>${place.latitude.toFixed(5)}, ${place.longitude.toFixed(5)}</td><td>${place.count}</td><td>${formatDuration(place.stoppedSeconds)}</td></tr>`).join('')}</table>`
                : ''}`
        : '';

    const html = `
        <html><head><meta charset="utf-8" />
        <style>
            body { font-family: sans-serif; color: #1F241C; padding: 24px; }
            h1 { font-size: 20px; margin: 0 0 4px; }
            h2 { font-size: 15px; margin: 22px 0 8px; }
            .sub { color: #6B7280; margin-bottom: 20px; }
            .cards { display: flex; gap: 12px; margin-bottom: 12px; }
            .card { flex: 1; border: 1px solid #E5E7EB; border-radius: 8px; padding: 10px; }
            .card b { display: block; font-size: 18px; }
            .card span { color: #6B7280; font-size: 11px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 10px; }
            th, td { border-bottom: 1px solid #E5E7EB; padding: 6px; text-align: left; }
            th { background: #F2F7EC; }
            tr.empty td { color: #9CA3AF; }
            p { font-size: 13px; }
        </style></head><body>
            <h1>Relatório — ${escapeHtml(trackerName)}</h1>
            <div class="sub">Período: ${formatDay(report.from, true)} a ${formatDay(report.to, true)}${comparable ? ` · comparado com ${formatDay(comparable.from, true)} a ${formatDay(comparable.to, true)}` : ''}</div>
            <div class="cards">
                ${card(formatKm(report.totals.distanceKm), 'Distância', delta(report.totals.distanceKm, previous?.distanceKm))}
                ${card(formatDuration(report.totals.movingSeconds), 'Em movimento', delta(report.totals.movingSeconds, previous?.movingSeconds))}
                ${card(`${report.totals.maxSpeed} km/h`, 'Velocidade máxima')}
                ${card(String(report.totals.routes), 'Rotas', delta(report.totals.routes, previous?.routes))}
            </div>
            ${averages}
            ${fuelHtml}
            ${usage}
            ${alerts}
            ${stops}
            <h2>Por dia</h2>
            <table>
                <tr><th>Dia</th><th>Distância</th><th>Em movimento</th><th>Vel. máxima</th><th>Rotas</th><th>Saída – chegada</th><th>Alertas</th></tr>
                ${rows}
            </table>
        </body></html>`;

    return html;
}
