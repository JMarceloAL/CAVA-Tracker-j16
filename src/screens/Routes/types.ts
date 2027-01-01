// src/screens/Routes/types.ts
//
// Tipos compartilhados pelas partes da tela Rotas (planejar, "Para
// onde?" e navegação).

import type { GeocodePlace, LngLat, RouteVehicle } from '../../services/TrackerApiService';

/** O que vai em DE / PARA. */
export type Field =
    | { kind: 'mine' }
    | { kind: 'tracker'; trackerId: string }
    | { kind: 'address'; place: GeocodePlace }
    | { kind: 'point'; place: GeocodePlace }
    /**
     * Rota salva no servidor (só em PARA): refeita a partir da origem.
     * reverse = a volta (do fim para o começo).
     */
    | {
        kind: 'saved';
        imei: string;
        routeId: string;
        name: string;
        start: LngLat;
        end: LngLat;
        vehicle: RouteVehicle;
        distanceM: number;
        source?: 'directions' | 'history';
        reverse?: boolean;
    }
    | { kind: 'empty' };

export type Side = 'origin' | 'destination';

export type LatLng = { latitude: number; longitude: number };
