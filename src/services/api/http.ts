// src/services/api/http.ts
//
// Base das chamadas à API: configuração, timeout e erros.

import {
    getApiConfig,
    loadApiConfig,
    type ApiConfig,
} from '../storage/apiConfigStorage';
export const DEFAULT_TIMEOUT_MS = 8000;

export const API_TEST_TIMEOUT_MS = 10000;

// URL e chave vêm de Configurações › Servidor (apiConfigStorage).
// Sem configuração, toda chamada falha com o código API_NOT_CONFIGURED
// — as telas checam antes (useApiConfig) e avisam o usuário.

export const API_NOT_CONFIGURED = 'API_NOT_CONFIGURED';

export function isApiNotConfiguredError(error: unknown): boolean {
    return (error as any)?.code === API_NOT_CONFIGURED;
}

async function requireApiConfig(): Promise<ApiConfig> {
    const config = getApiConfig() ?? (await loadApiConfig());

    if (!config) {
        const error: any = new Error(
            'A API do servidor não está configurada. Configure em Configurações › Servidor.'
        );

        error.code = API_NOT_CONFIGURED;

        throw error;
    }

    return config;
}

export function normalizeImei(imei: string): string {
    const digits = String(imei).replace(/\D/g, '');

    return digits.padStart(16, '0');
}

/**
 * Faz a chamada à API sempre com timeout (AbortController).
 *
 * Sem isso, se o servidor cair de um jeito que não recuse a
 * conexão na hora (porta filtrada, processo travado etc.), o
 * fetch() fica pendurado indefinidamente — e qualquer polling
 * que dependa dele (como o Modo Vigilante) nunca detecta a
 * queda e nunca sai do estado de "carregando".
 */
type ApiRequestOptions = {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    headers?: Record<string, string>;
};

export async function apiFetch(
    path: string,
    timeoutMs: number = DEFAULT_TIMEOUT_MS,
    options: ApiRequestOptions = {}
) {
    return apiRequest(await requireApiConfig(), path, timeoutMs, options);
}

export async function apiRequest(
    config: ApiConfig,
    path: string,
    timeoutMs: number,
    { method = 'GET', body, headers }: ApiRequestOptions = {}
) {
    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        timeoutMs
    );

    try {
        const response = await fetch(
            `${config.url}/api${path}`,
            {
                method,
                headers: {
                    'x-api-key': config.apiKey,
                    Accept: 'application/json',
                    ...(body !== undefined
                        ? { 'Content-Type': 'application/json' }
                        : {}),
                    ...headers,
                },
                body:
                    body !== undefined
                        ? JSON.stringify(body)
                        : undefined,
                signal: controller.signal,
            }
        );

        if (!response.ok) {
            const errorBody = await response
                .json()
                .catch(() => null);

            const error: any = new Error(
                errorBody?.error ??
                `Erro ${response.status} ao consultar a API`
            );

            error.status = response.status;

            // Corpo inteiro do erro: algumas rotas mandam campos a
            // mais (exigeLogin, trocarSenha, esperarSegundos...).
            error.data = errorBody;

            throw error;
        }

        return await response.json();
    } catch (error: any) {
        if (error?.name === 'AbortError') {
            const timeoutError: any = new Error(
                `Tempo esgotado ao consultar a API (${timeoutMs}ms).`
            );

            timeoutError.code = 'TIMEOUT';

            throw timeoutError;
        }

        throw error;
    } finally {
        clearTimeout(timeout);
    }
}

export type ApiGps = {
    latitude: number;
    longitude: number;
    velocidade?: number;
    satelites?: number;
    curso?: number;
    gpsValido?: boolean;
    data?: string;
    dataUTC?: string;
};
