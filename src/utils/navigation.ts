// src/utils/navigation.ts
//
// Contas da navegação guiada (tela Rotas › Iniciar rota), sem React:
//   - distância entre pontos e rumo (graus);
//   - projetar a posição do celular na linha da rota: onde estou na
//     rota, quanto falta e quão longe da linha;
//   - passo atual / próxima manobra (os passos apontam para índices da
//     linha: from/to);
//   - separar a linha em "já percorrido" e "falta".
//
// Linha no formato do servidor: [longitude, latitude].

import type { LngLat, RouteStep, TracedRoute } from '../services/api/routing';

const EARTH_M = 6371000;
const RAD = Math.PI / 180;

export function distanceM(a: LngLat, b: LngLat): number {
    const dLat = (b[1] - a[1]) * RAD;
    const dLng = (b[0] - a[0]) * RAD;
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;

    return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Rumo de a para b, 0–360 (0 = norte). */
export function bearingDeg(a: LngLat, b: LngLat): number {
    const lat1 = a[1] * RAD;
    const lat2 = b[1] * RAD;
    const dLng = (b[0] - a[0]) * RAD;
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

    return (Math.atan2(y, x) / RAD + 360) % 360;
}

/** Distância acumulada até cada ponto da linha. */
export function cumulativeM(line: LngLat[]): number[] {
    const out = [0];

    for (let i = 1; i < line.length; i++) {
        out.push(out[i - 1] + distanceM(line[i - 1], line[i]));
    }

    return out;
}

export type RouteProjection = {
    /** Trecho (line[segment] -> line[segment + 1]) mais perto. */
    segment: number;
    /** Ponto na linha mais perto da posição. */
    point: LngLat;
    /** Distância da posição até a linha. */
    offRouteM: number;
    /** Quanto da rota já foi percorrido. */
    alongM: number;
};

/** Ponto mais perto num trecho (plano local: bom para trechos curtos). */
function nearestOnSegment(p: LngLat, a: LngLat, b: LngLat): { point: LngLat; t: number } {
    const k = Math.cos(p[1] * RAD);
    const ax = a[0] * k, ay = a[1];
    const bx = b[0] * k, by = b[1];
    const px = p[0] * k, py = p[1];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));

    return { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], t };
}

function bestIn(line: LngLat[], cum: number[], p: LngLat, from: number, to: number): RouteProjection | null {
    let best: RouteProjection | null = null;

    for (let i = Math.max(0, from); i < Math.min(line.length - 1, to); i++) {
        const { point, t } = nearestOnSegment(p, line[i], line[i + 1]);
        const d = distanceM(p, point);

        if (!best || d < best.offRouteM) {
            best = {
                segment: i,
                point,
                offRouteM: d,
                alongM: cum[i] + (cum[i + 1] - cum[i]) * t,
            };
        }
    }

    return best;
}

/**
 * Onde a posição está na rota. `hint` = trecho da última vez: procura
 * primeiro dali para a frente (rota que passa duas vezes pela mesma rua
 * não volta para trás); longe demais, procura na linha toda.
 */
export function projectOnRoute(line: LngLat[], cum: number[], p: LngLat, hint = 0): RouteProjection | null {
    if (line.length < 2) return null;

    const ahead = bestIn(line, cum, p, hint - 3, line.length);

    if (ahead && ahead.offRouteM <= 60) return ahead;

    const all = bestIn(line, cum, p, 0, line.length);

    if (!ahead) return all;
    if (!all) return ahead;

    return all.offRouteM + 15 < ahead.offRouteM ? all : ahead;
}

/** Índice do passo em que o trecho está. */
export function stepIndexAt(steps: RouteStep[], segment: number): number {
    for (let i = 0; i < steps.length; i++) {
        if (segment >= steps[i].from && segment < steps[i].to) return i;
    }

    return Math.max(0, steps.length - 1);
}

export type NavigationProgress = {
    projection: RouteProjection;
    remainingM: number;
    /** Tempo que falta, proporcional ao que o servidor estimou. */
    remainingS: number;
    stepIndex: number;
    /** Próxima manobra (o passo seguinte) e a distância até ela. */
    next: RouteStep | null;
    toNextM: number;
    /** A manobra depois da próxima ("Depois…"). */
    after: RouteStep | null;
};

export function progressOn(route: TracedRoute, cum: number[], p: LngLat, hint = 0): NavigationProgress | null {
    const projection = projectOnRoute(route.geometry, cum, p, hint);

    if (!projection) return null;

    const total = cum[cum.length - 1] || route.distanceM || 1;
    const remainingM = Math.max(0, total - projection.alongM);
    const stepIndex = stepIndexAt(route.steps, projection.segment);
    const next = route.steps[stepIndex + 1] ?? null;
    const maneuverAt = next ? cum[Math.min(next.from, cum.length - 1)] : total;

    return {
        projection,
        remainingM,
        remainingS: route.durationS * (remainingM / total),
        stepIndex,
        next,
        toNextM: Math.max(0, maneuverAt - projection.alongM),
        after: route.steps[stepIndex + 2] ?? null,
    };
}

/** Linha dividida no ponto atual: [já percorrido, falta]. */
export function splitLine(line: LngLat[], projection: RouteProjection | null): [LngLat[], LngLat[]] {
    if (!projection) return [[], line];

    const cut = projection.segment + 1;

    return [
        [...line.slice(0, cut), projection.point],
        [projection.point, ...line.slice(cut)],
    ];
}

/** Velocidade em km/h a partir do GPS (m/s); null se o aparelho não deu. */
export function speedKmh(metersPerSecond: number | null | undefined): number | null {
    if (typeof metersPerSecond !== 'number' || !Number.isFinite(metersPerSecond) || metersPerSecond < 0) {
        return null;
    }

    return metersPerSecond * 3.6;
}

/** Diferença entre dois rumos, -180..180. */
export function angleDiff(a: number, b: number): number {
    return ((b - a + 540) % 360) - 180;
}
