// src/services/api/routing.ts
//
// Rotas pelo servidor (OpenRouteService fica no servidor; a chave nunca
// vem para o app): traçar, buscar endereço, endereço de um ponto e o
// tipo de veículo padrão de cada rastreador.
//
//   GET  /api/routing/status
//   POST /api/directions
//   GET  /api/geocode?q=&lat=&lng=&autocomplete=1
//   GET  /api/geocode/reverse?lat=&lng=
//   GET/PUT /api/tracker/:imei/vehicle
//
// Servidor sem rotas (versão antiga ou sem a chave): 404/503; as telas
// mostram o aviso em vez do conteúdo.

import { apiFetch, normalizeImei } from './http';

// ============================================================
// TIPOS
// ============================================================

/** Coordenada no formato do servidor: [longitude, latitude]. */
export type LngLat = [number, number];

export type RouteVehicle =
    | 'carro'
    | 'moto'
    | 'caminhao'
    | 'bicicleta'
    | 'bicicleta_eletrica'
    | 'a_pe';

export type RouteManeuver =
    | 'left'
    | 'right'
    | 'sharp_left'
    | 'sharp_right'
    | 'slight_left'
    | 'slight_right'
    | 'straight'
    | 'roundabout_enter'
    | 'roundabout_exit'
    | 'uturn'
    | 'arrive'
    | 'depart'
    | 'keep_left'
    | 'keep_right';

export type RouteStep = {
    instruction: string;
    name: string;
    distanceM: number;
    durationS: number;
    maneuver: RouteManeuver;
    /** Índices em geometry. */
    from: number;
    to: number;
    exit?: number;
};

export type RouteWayType = {
    from: number;
    to: number;
    /** cycleway, street, road, state_road, path, footway... */
    type: string;
};

export type TracedRoute = {
    /** Guardada no servidor por 30 min (para salvar a rota, fase 3). */
    id: string;
    distanceM: number;
    durationS: number;
    bbox: [number, number, number, number] | null;
    geometry: LngLat[];
    steps: RouteStep[];
    wayTypes: RouteWayType[];
    cycleway?: { distanceM: number; percent: number };
};

export type RoutePlace = {
    coordinates: LngLat;
    label?: string;
    /** Ponto que é um rastreador (posição atual no servidor). */
    imei?: string;
};

export type DirectionsResponse = {
    vehicle: RouteVehicle;
    /** De onde veio o veículo: pedido, padrão do rastreador ou geral. */
    vehicleSource: 'request' | 'tracker' | 'default';
    profile: string;
    origin: RoutePlace;
    destination: RoutePlace;
    stops: RoutePlace[];
    routes: TracedRoute[];
};

/** Ponto de um pedido: um rastreador (o servidor usa a posição atual) ou uma coordenada. */
export type DirectionsPoint =
    | { imei: string; label?: string }
    | { latitude: number; longitude: number; label?: string };

export type DirectionsRequest = {
    origin: DirectionsPoint;
    destination: DirectionsPoint;
    stops?: DirectionsPoint[];
    /** Sem veículo = padrão do rastreador da rota (ou carro). */
    vehicle?: RouteVehicle;
    avoidTolls?: boolean;
    alternatives?: boolean;
};

export type RoutingStatus = {
    configured: boolean;
    provider: string;
    defaultVehicle: RouteVehicle;
    vehicles: { id: RouteVehicle; name: string }[];
};

export type GeocodePlace = {
    label: string;
    coordinates: LngLat;
};

// ============================================================
// CHAMADAS
// ============================================================

/**
 * O servidor tem rotas? null = servidor sem a função (versão antiga).
 */
export async function fetchRoutingStatus(): Promise<RoutingStatus | null> {
    try {
        return await apiFetch('/routing/status');
    } catch (error: any) {
        if (error?.status === 404) {
            return null;
        }

        throw error;
    }
}

/** Traça a rota (pode levar alguns segundos no plano gratuito). */
export async function traceRoute(request: DirectionsRequest): Promise<DirectionsResponse> {
    const data: DirectionsResponse = await apiFetch('/directions', 20000, {
        method: 'POST',
        body: request,
    });

    return {
        ...data,
        stops: Array.isArray(data?.stops) ? data.stops : [],
        routes: Array.isArray(data?.routes) ? data.routes : [],
    };
}

/** Busca endereços (Brasil), mais perto do ponto dado primeiro. */
export async function searchAddress(
    text: string,
    near?: { latitude: number; longitude: number } | null,
    autocomplete = true
): Promise<GeocodePlace[]> {
    const params = [`q=${encodeURIComponent(text)}`];

    if (near) {
        params.push(`lat=${near.latitude.toFixed(4)}`, `lng=${near.longitude.toFixed(4)}`);
    }

    if (autocomplete) {
        params.push('autocomplete=1');
    }

    const data = await apiFetch(`/geocode?${params.join('&')}`, 10000);

    return Array.isArray(data?.results) ? data.results : [];
}

/** Endereço de um ponto (null se não houver). */
export async function reverseGeocode(latitude: number, longitude: number): Promise<GeocodePlace | null> {
    const data = await apiFetch(
        `/geocode/reverse?lat=${latitude.toFixed(6)}&lng=${longitude.toFixed(6)}`,
        10000
    );

    return data?.result ?? null;
}

/** Tipo de veículo padrão do rastreador (carro se nunca foi escolhido). */
export async function fetchTrackerVehicle(imei: string): Promise<RouteVehicle> {
    const data = await apiFetch(`/tracker/${normalizeImei(imei)}/vehicle`);

    return data?.vehicle ?? 'carro';
}

export async function saveTrackerVehicle(imei: string, vehicle: RouteVehicle): Promise<RouteVehicle> {
    const data = await apiFetch(`/tracker/${normalizeImei(imei)}/vehicle`, undefined, {
        method: 'PUT',
        body: { vehicle },
    });

    return data?.vehicle ?? vehicle;
}
