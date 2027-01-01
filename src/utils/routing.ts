// src/utils/routing.ts
//
// Tipos de veículo, formatação (tempo, distância, chegada) e ícones das
// manobras da tela Rotas. O painel web tem o mesmo em web/src/tracado.ts
// do Gps-Server: mudou aqui, mude lá.

import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type React from 'react';

import type { RouteManeuver, RouteVehicle, TracedRoute } from '../services/api/routing';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export type VehicleInfo = {
    id: RouteVehicle;
    name: string;
    /** Linha de ajuda na escolha do veículo. */
    help: string;
    icon: IconName;
    /** Usa ruas de carro (pedágio faz sentido). */
    motorized: boolean;
    /** Mostra quanto da rota é ciclovia. */
    bicycle: boolean;
};

export const VEHICLES: VehicleInfo[] = [
    { id: 'carro', name: 'Carro', help: 'Vias para carro, respeitando a mão', icon: 'car', motorized: true, bicycle: false },
    { id: 'moto', name: 'Moto', help: 'Mesmas vias do carro', icon: 'motorbike', motorized: true, bicycle: false },
    { id: 'caminhao', name: 'Caminhão', help: 'Evita ruas estreitas e limites de altura e peso', icon: 'truck', motorized: true, bicycle: false },
    { id: 'bicicleta', name: 'Bicicleta', help: 'Prefere ciclovias e ruas tranquilas', icon: 'bicycle', motorized: false, bicycle: true },
    { id: 'bicicleta_eletrica', name: 'Bicicleta elétrica', help: 'Como a bicicleta, com velocidade maior', icon: 'bicycle-electric', motorized: false, bicycle: true },
    { id: 'a_pe', name: 'A pé', help: 'Calçadas, passarelas e caminhos', icon: 'walk', motorized: false, bicycle: false },
];

export function vehicleInfo(id: RouteVehicle | null | undefined): VehicleInfo {
    return VEHICLES.find(v => v.id === id) ?? VEHICLES[0];
}

/** "17 min", "2 h 20 min". */
export function formatDuration(seconds: number): string {
    const minutes = Math.max(1, Math.round(seconds / 60));

    if (minutes < 60) {
        return `${minutes} min`;
    }

    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;

    return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/** "850 m", "12,4 km". */
export function formatMeters(meters: number): string {
    if (meters < 1000) {
        return `${Math.round(meters / 10) * 10} m`;
    }

    const km = meters / 1000;

    return `${km.toFixed(km < 100 ? 1 : 0).replace('.', ',')} km`;
}

/** Hora de chegada saindo agora, no horário de Brasília ("14:32"). */
export function arrivalTime(seconds: number): string {
    const date = new Date(Date.now() + seconds * 1000);

    // UTC-3 fixo (sem horário de verão), como o resto do app.
    const brasilia = new Date(date.getTime() - 3 * 3600 * 1000);

    return `${String(brasilia.getUTCHours()).padStart(2, '0')}:${String(brasilia.getUTCMinutes()).padStart(2, '0')}`;
}

/** A via com o maior trecho da rota (para "pela BR-050"). */
export function mainRoad(route: TracedRoute): string | null {
    const totals = new Map<string, number>();

    for (const step of route.steps) {
        const name = (step.name || '').trim();

        if (name && name !== '-') {
            totals.set(name, (totals.get(name) ?? 0) + step.distanceM);
        }
    }

    let best: string | null = null;
    let bestMeters = 0;

    totals.forEach((meters, name) => {
        if (meters > bestMeters) {
            best = name;
            bestMeters = meters;
        }
    });

    return best;
}

export function maneuverIcon(maneuver: RouteManeuver): IconName {
    switch (maneuver) {
        case 'left':
        case 'sharp_left':
            return 'arrow-left-top';
        case 'right':
        case 'sharp_right':
            return 'arrow-right-top';
        case 'slight_left':
        case 'keep_left':
            return 'arrow-top-left';
        case 'slight_right':
        case 'keep_right':
            return 'arrow-top-right';
        case 'roundabout_enter':
        case 'roundabout_exit':
            return 'rotate-right';
        case 'uturn':
            return 'arrow-u-left-top';
        case 'arrive':
            return 'flag-checkered';
        case 'depart':
            return 'navigation-variant';
        default:
            return 'arrow-up';
    }
}
