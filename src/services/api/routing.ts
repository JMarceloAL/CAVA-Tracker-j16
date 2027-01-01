// src/services/api/routing.ts
//
// Rotas pelo servidor (OpenRouteService fica no servidor; a chave nunca
// vem para o app): traçar, buscar endereço, endereço de um ponto, o
// tipo de veículo padrão de cada rastreador e as rotas salvas.
//
//   GET  /api/routing/status
//   POST /api/directions
//   GET  /api/geocode?q=&lat=&lng=&autocomplete=1
//   GET  /api/geocode/reverse?lat=&lng=
//   GET/PUT /api/tracker/:imei/vehicle
//   GET/POST /api/tracker/:imei/saved-routes  (POST: rota traçada ou viagem do Histórico)
//   PUT/DELETE /api/tracker/:imei/saved-routes/:id
//   POST    /api/tracker/:imei/saved-routes/:id/guide  (refazer com passo a passo; reverse = volta)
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

/** Rota salva de um rastreador (a lista vem sem a linha inteira). */
export type SavedRoute = {
    id: string;
    name: string;
    source: 'directions' | 'history';
    /** Viagem do Histórico de onde veio (source "history"). */
    sourceRouteId?: string | null;
    vehicle: RouteVehicle;
    distanceM: number;
    durationS: number | null;
    start: { coordinates: LngLat; label: string };
    end: { coordinates: LngLat; label: string };
    createdAt: string;
    /** Poucos pontos da linha, para desenhar uma prévia. */
    preview?: LngLat[];
};

export type SavedRouteList = {
    vehicle: RouteVehicle;
    max: number;
    routes: SavedRoute[];
};

/** Resposta de "refazer" uma rota salva: o mesmo formato de routes[] do /directions. */
export type SavedRouteGuide = {
    vehicle: RouteVehicle;
    profile: string;
    savedRoute: { id: string; name: string };
    /** true = volta (do fim para o começo). Servidores antigos não mandam. */
    reverse?: boolean;
    /** Partida longe do início: o primeiro trecho leva até lá. */
    approach: { distanceM: number } | null;
    origin: RoutePlace;
    destination: RoutePlace;
    routes: TracedRoute[];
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

// ============================================================
// ROTAS SALVAS (por rastreador)
// ============================================================

/**
 * Rotas salvas do rastreador (mais novas primeiro). null = servidor sem a
 * função (versão antiga).
 */
export async function fetchSavedRoutes(imei: string): Promise<SavedRouteList | null> {
    try {
        const data = await apiFetch(`/tracker/${normalizeImei(imei)}/saved-routes`, 10000);

        return {
            vehicle: data?.vehicle ?? 'carro',
            max: Number(data?.max) || 50,
            routes: Array.isArray(data?.routes) ? data.routes : [],
        };
    } catch (error: any) {
        if (error?.status === 404) {
            return null;
        }

        throw error;
    }
}

/**
 * Salva uma rota traçada (o id vem de routes[] do /directions e vale
 * 30 min no servidor).
 */
export async function saveTracedRoute(
    imei: string,
    input: { directionsId: string; name: string; vehicle?: RouteVehicle; startLabel?: string; endLabel?: string }
): Promise<SavedRoute> {
    return apiFetch(`/tracker/${normalizeImei(imei)}/saved-routes`, 15000, {
        method: 'POST',
        body: {
            fromDirectionsId: input.directionsId,
            name: input.name,
            vehicle: input.vehicle,
            startLabel: input.startLabel,
            endLabel: input.endLabel,
        },
    });
}

/**
 * Salva uma viagem do Histórico (só terminada): o servidor guarda o
 * caminho que o rastreador fez.
 */
export async function saveHistoryRoute(
    imei: string,
    input: { routeId: string; name: string; vehicle?: RouteVehicle; startLabel?: string; endLabel?: string }
): Promise<SavedRoute> {
    return apiFetch(`/tracker/${normalizeImei(imei)}/saved-routes`, 20000, {
        method: 'POST',
        body: {
            fromRouteId: input.routeId,
            name: input.name,
            vehicle: input.vehicle,
            startLabel: input.startLabel,
            endLabel: input.endLabel,
        },
    });
}

/** Renomeia ou troca o veículo de uma rota salva. */
export async function updateSavedRoute(
    imei: string,
    id: string,
    changes: { name?: string; vehicle?: RouteVehicle }
): Promise<SavedRoute> {
    return apiFetch(`/tracker/${normalizeImei(imei)}/saved-routes/${encodeURIComponent(id)}`, undefined, {
        method: 'PUT',
        body: changes,
    });
}

export async function deleteSavedRoute(imei: string, id: string): Promise<void> {
    await apiFetch(`/tracker/${normalizeImei(imei)}/saved-routes/${encodeURIComponent(id)}`, undefined, {
        method: 'DELETE',
    });
}

/**
 * Refaz a rota salva com passo a passo, partindo de "from" (se dado).
 * reverse = fazer a volta (servidores antigos ignoram e fazem a ida:
 * confira "reverse" na resposta).
 */
export async function guideSavedRoute(
    imei: string,
    id: string,
    options: { from?: DirectionsPoint; vehicle?: RouteVehicle; reverse?: boolean } = {}
): Promise<SavedRouteGuide> {
    const data: SavedRouteGuide = await apiFetch(
        `/tracker/${normalizeImei(imei)}/saved-routes/${encodeURIComponent(id)}/guide`,
        20000,
        {
            method: 'POST',
            body: { from: options.from, vehicle: options.vehicle, reverse: options.reverse ? true : undefined },
        }
    );

    return { ...data, routes: Array.isArray(data?.routes) ? data.routes : [] };
}
