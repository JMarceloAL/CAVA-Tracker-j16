// src/services/api/trackers.ts
//
// Rastreadores, posição, rotas, status online e teste de conexão.

import type { TrackerLocation } from '../../types/Tracker';
import { normalizeServerDate } from '../../utils/serverDate';
import {
    getApiConfig,
    loadApiConfig,
    type ApiConfig,
} from '../storage/apiConfigStorage';
import {
    API_TEST_TIMEOUT_MS,
    apiFetch,
    apiRequest,
    normalizeImei,
    type ApiGps,
} from './http';
export type ApiConnectionTest =
    | { ok: true; ms: number; trackers: number }
    | {
        ok: false;
        message: string;
        /** Servidor fora do ar ou sem rede: pode valer salvar mesmo assim. */
        unreachable: boolean;
    };

/**
 * Testa uma URL + chave ANTES de salvar (Configurações › Servidor).
 * Consulta /api/trackers, que exige a chave e só existe no Gps-Server —
 * assim confirma o endereço, a porta e a chave de uma vez.
 */
export async function testApiConnection(
    config: ApiConfig
): Promise<ApiConnectionTest> {
    const startedAt = Date.now();

    try {
        const list = await apiRequest(config, '/trackers', API_TEST_TIMEOUT_MS);

        if (!Array.isArray(list)) {
            return {
                ok: false,
                unreachable: false,
                message: 'O endereço respondeu, mas não parece ser a API do servidor de rastreamento.',
            };
        }

        return { ok: true, ms: Date.now() - startedAt, trackers: list.length };
    } catch (error: any) {
        if (error?.code === 'TIMEOUT') {
            return {
                ok: false,
                unreachable: true,
                message: `O servidor não respondeu em ${API_TEST_TIMEOUT_MS / 1000} segundos.`,
            };
        }

        switch (error?.status) {
            case undefined:
                break;

            case 401:
            case 403:
                return { ok: false, unreachable: false, message: 'Chave da API recusada pelo servidor.' };

            case 404:
                return {
                    ok: false,
                    unreachable: false,
                    message: 'O endereço respondeu, mas a API não foi encontrada. Confira a URL e a porta.',
                };

            case 429:
                return {
                    ok: false,
                    unreachable: false,
                    message: 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.',
                };

            default:
                return {
                    ok: false,
                    unreachable: error.status >= 500,
                    message: `O servidor respondeu com erro ${error.status}.`,
                };
        }

        // Resposta 200 que não é JSON: outro serviço nesse endereço.
        if (error instanceof SyntaxError) {
            return {
                ok: false,
                unreachable: false,
                message: 'O endereço respondeu, mas não parece ser a API do servidor de rastreamento.',
            };
        }

        return {
            ok: false,
            unreachable: true,
            message: config.url.startsWith('https://')
                ? 'Não foi possível conectar. Confira o endereço, a porta, a internet e se o certificado HTTPS do servidor é válido.'
                : 'Não foi possível conectar. Confira o endereço, a porta e a internet.',
        };
    }
}

export type ApiMovement = {
    moving: boolean;
    alarmPending: boolean;
    routeId: string | null;
    lastMovementAt: string | null;
    lastAlarmAt: string | null;
};

/**
 * Status do aparelho (heartbeat / alarmes). Campos ausentes = ainda
 * não informados pelo rastreador.
 */
export type ApiDeviceStatus = {
    acc?: boolean;
    accChangedAt?: string;
    externalPower?: boolean;
    relayCut?: boolean;
    gpsTracking?: boolean;
    defense?: boolean;
    voltageLevel?: number;
    gsmLevel?: number;
    /** Descrições do servidor para voltageLevel / gsmLevel. */
    voltageText?: string;
    gsmText?: string;
    /** Bateria interna (resposta do STATUS#, a cada ~30 min). */
    batteryVolts?: number;
    batteryPercent?: number;
    batteryOnly?: boolean;
    batteryUpdatedAt?: string;
    /** Sinal pelo STATUS#: CSQ 0-31 (manual) ou texto (J16: "strong"). */
    gsmSignal?: number;
    gsmSignalText?: string;
    /** Tensão da alimentação externa (veículo), em volts (pacote 0x94). */
    externalVoltage?: number;
    updatedAt?: string;
};

/** Alarme configurado no aparelho (resposta de SENALM#, POWERALM#...). */
export type ApiDeviceAlarmConfig = {
    ligado: boolean;
    modo?: number | null;
    modoTexto?: string | null;
    atualizadoEm?: string;
};

/**
 * Configuração lida do PRÓPRIO rastreador pelo servidor (respostas dos
 * comandos PARAM#, TIMER#, SENALM#...). Campos ausentes = ainda não lidos.
 */
export type ApiDeviceConfig = {
    timer?: { accOnSeg: number; accOffSeg: number };
    hbt?: { accOnSeg: number; accOffMin: number };
    vibracao?: ApiDeviceAlarmConfig;
    corteEnergia?: ApiDeviceAlarmConfig & { deteccaoSeg?: number | null; recargaSeg?: number | null };
    bateriaBaixa?: ApiDeviceAlarmConfig;
    deslocamento?: ApiDeviceAlarmConfig & { raioM?: number | null };
    excessoVelocidade?: ApiDeviceAlarmConfig & { limiteKmh?: number | null; tempoSeg?: number | null };
    rele?: { cortado: boolean };
    fusoSms?: { texto: string; minutos: number };
    telefones?: { sos: number; center: number };
    chip?: { imsi?: string; iccid?: string };
    lidoDoAparelhoEm?: string;
    atualizadoEm?: string;
};

export type ApiTracker = {
    imei: string;
    online: boolean;
    lastSeen: string | null;
    gps: ApiGps | null;
    deviceStatus?: ApiDeviceStatus;
    deviceConfig?: ApiDeviceConfig;
    heartbeat: {
        status: number;
        serial: string;
    } | null;
    movement?: ApiMovement | null;
    routes?: ApiRouteSummary[];
    stoppedLocations?: ApiStoppedLocation[];
};

/**
 * ========================================================
 * HISTÓRICO — LOCALIZAÇÕES PARADAS
 * ========================================================
 */
export type ApiStoppedLocation = ApiGps & {
    id: string;
    imei: string;
    stoppedAt: string;
};

/**
 * ========================================================
 * HISTÓRICO — ROTAS
 * ========================================================
 *
 * O resumo (retornado por /tracker/:imei/routes) não traz os
 * pontos, só `totalPoints`. Pra ter a linha completa da rota
 * é preciso buscar o detalhe via fetchRouteDetail.
 */
export type ApiRoutePoint = ApiGps & {
    timestamp: string;
};

export type ApiRouteSummary = {
    id: string;
    imei: string;
    startedAt: string;
    finishedAt: string | null;
    startSource: string;
    startLocation: ApiGps | null;
    endLocation: ApiGps | null;
    distanceKm: number;
    maxSpeed: number;
    durationSeconds?: number;
    // Só nas rotas recentes (/routes); o histórico por dia não manda.
    totalPoints?: number;
};

export type ApiRouteDetail = Omit<ApiRouteSummary, 'totalPoints'> & {
    points: ApiRoutePoint[];
};

export async function fetchAllTrackers(): Promise<ApiTracker[]> {
    return apiFetch('/trackers');
}

export async function fetchTrackerData(
    imei: string,
    timeoutMs?: number
): Promise<ApiTracker> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}`,
        timeoutMs
    );
}

export type ApiTrackerStatus = Pick<ApiTracker, 'imei' | 'online' | 'lastSeen' | 'gps' | 'deviceStatus'>;

/**
 * Só o status atual (online, última posição, ignição, bateria...), sem
 * histórico — leve o bastante para a barra de informações do mapa
 * consultar a cada poucos segundos.
 */
export async function fetchTrackerStatus(
    imei: string,
    timeoutMs?: number
): Promise<ApiTrackerStatus> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/status`,
        timeoutMs
    );
}

export async function fetchTrackerLocationFromApi(
    imei: string
): Promise<TrackerLocation> {
    const data = await apiFetch(
        `/location/${normalizeImei(imei)}`
    );

    const payload = data?.location ?? data;

    if (
        typeof payload?.latitude !== 'number' ||
        typeof payload?.longitude !== 'number'
    ) {
        throw new Error(
            `Resposta inválida da API para localização do rastreador ${imei}.`
        );
    }

    return {
        latitude: payload.latitude,
        longitude: payload.longitude,

        speed:
            typeof payload.velocidade === 'number'
                ? payload.velocidade
                : payload.speed,

        satellites:
            typeof payload.satelites === 'number'
                ? payload.satelites
                : payload.satellites,

        lastUpdate:
            normalizeServerDate(payload.dataUTC) ??
            payload.lastSeen ??
            new Date().toISOString(),
    };
}

/**
 * Busca as últimas localizações "paradas" registradas pelo
 * servidor para o IMEI informado (até 10, mais recente primeiro).
 */
export async function fetchStoppedLocations(
    imei: string
): Promise<ApiStoppedLocation[]> {
    const data = await apiFetch(
        `/tracker/${normalizeImei(imei)}/stopped-locations`
    );

    return Array.isArray(data?.locations) ? data.locations : [];
}

/**
 * Busca o resumo das últimas rotas (até 10, mais recente primeiro).
 * Não traz os pontos — use fetchRouteDetail para isso.
 */
export async function fetchRoutes(
    imei: string
): Promise<ApiRouteSummary[]> {
    const data = await apiFetch(
        `/tracker/${normalizeImei(imei)}/routes`
    );

    return Array.isArray(data?.routes) ? data.routes : [];
}

/**
 * Busca uma rota específica, com todos os pontos.
 */
export async function fetchRouteDetail(
    imei: string,
    routeId: string
): Promise<ApiRouteDetail> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/routes/${routeId}`
    );
}

export async function checkTrackerOnline(
    imei: string,
    timeoutMs = 6000
): Promise<boolean> {
    const normalizedImei = normalizeImei(imei);

    const config = getApiConfig() ?? (await loadApiConfig());

    if (!config) {
        return false;
    }

    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        timeoutMs
    );

    try {
        const response = await fetch(
            `${config.url}/api/tracker/${normalizedImei}`,
            {
                headers: {
                    'x-api-key': config.apiKey,
                },
                signal: controller.signal,
            }
        );

        if (!response.ok) {
            return false;
        }

        const data: Partial<ApiTracker> =
            await response.json();

        if (data.online === true) {
            return true;
        }

        if (typeof data.online === 'string') {
            const value = (
                data.online as string
            ).toLowerCase();

            if (
                value === 'true' ||
                value === 'online'
            ) {
                return true;
            }

            if (
                value === 'false' ||
                value === 'offline'
            ) {
                return false;
            }
        }

        if (data.lastSeen) {
            return true;
        }

        if (data.gps) {
            return true;
        }

        if (data.heartbeat) {
            return true;
        }

        return false;
    } catch {
        return false;
    } finally {
        clearTimeout(timeout);
    }
}

export type RealtimeAvailability =
    | {
        status: 'no-connection';
    }
    | {
        status: 'no-location';
    }
    | {
        status: 'available';
        location: TrackerLocation;
    };

export async function checkRealtimeAvailability(
    imei: string,
    timeoutMs = 6000
): Promise<RealtimeAvailability> {
    const normalizedImei = normalizeImei(imei);

    // Sem API configurada é o mesmo que sem conexão: o Tempo Real não
    // inicia (as telas já avisam antes de chegar aqui).
    const config = getApiConfig() ?? (await loadApiConfig());

    if (!config) {
        return {
            status: 'no-connection',
        };
    }

    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        timeoutMs
    );

    try {
        // Usa /location (só a posição atual) em vez de /tracker, que
        // traz também histórico — isso roda a cada 5 segundos.
        const response = await fetch(
            `${config.url}/api/location/${normalizedImei}`,
            {
                headers: {
                    'x-api-key': config.apiKey,
                },
                signal: controller.signal,
            }
        );

        // 404 = servidor respondeu, mas ainda não há posição válida
        // para esse IMEI.
        if (response.status === 404) {
            return {
                status: 'no-location',
            };
        }

        if (!response.ok) {
            return {
                status: 'no-connection',
            };
        }

        const data: Partial<ApiGps> & {
            lastSeen?: string | null;
        } = await response.json();

        const gps = data;

        if (
            !gps ||
            typeof gps.latitude !== 'number' ||
            typeof gps.longitude !== 'number' ||
            !Number.isFinite(gps.latitude) ||
            !Number.isFinite(gps.longitude)
        ) {
            return {
                status: 'no-location',
            };
        }

        return {
            status: 'available',

            location: {
                latitude: gps.latitude,
                longitude: gps.longitude,

                speed: gps.velocidade,

                satellites: gps.satelites,

                lastUpdate:
                    normalizeServerDate(gps.dataUTC) ??
                    data.lastSeen ??
                    new Date().toISOString(),
            },
        };
    } catch {
        return {
            status: 'no-connection',
        };
    } finally {
        clearTimeout(timeout);
    }
}
