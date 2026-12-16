// src/services/storage/apiConfigStorage.ts
//
// URL e chave da API do servidor, configuradas pelo usuário em
// Configurações › Servidor. Ficam juntas no SecureStore (a chave dá
// acesso a todos os rastreadores do servidor, não pode ficar em texto
// puro no AsyncStorage).
//
// A configuração também fica em memória: o serviço da API e as telas
// leem dela sem esperar o SecureStore a cada chamada. Quem precisa
// reagir a mudanças (telas) usa o hook useApiConfig().

import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';

// SecureStore: só letras, números, '.', '-' e '_'.
const API_CONFIG_KEY = 'cavalleta_api_config';

export type ApiConfig = {
    /** Sem "/" no final e sem "/api" (ex.: https://meuservidor.com:9443). */
    url: string;
    apiKey: string;
};

type ApiConfigState = {
    /** false até a primeira leitura do SecureStore terminar. */
    loaded: boolean;
    config: ApiConfig | null;
};

let state: ApiConfigState = { loaded: false, config: null };
let loadPromise: Promise<ApiConfig | null> | null = null;

const listeners = new Set<() => void>();

function setState(config: ApiConfig | null) {
    state = { loaded: true, config };
    listeners.forEach(listener => listener());
}

function parse(raw: string | null): ApiConfig | null {
    if (!raw) {
        return null;
    }

    try {
        const data = JSON.parse(raw);

        if (typeof data?.url === 'string' && data.url && typeof data?.apiKey === 'string' && data.apiKey) {
            return { url: data.url, apiKey: data.apiKey };
        }
    } catch {
        // valor corrompido: trata como não configurada
    }

    return null;
}

/**
 * Lê a configuração do SecureStore (uma vez; as próximas chamadas
 * reaproveitam a mesma leitura). Também roda na tarefa em segundo
 * plano do Modo Vigilante, onde as telas não foram montadas.
 */
export function loadApiConfig(): Promise<ApiConfig | null> {
    if (!loadPromise) {
        loadPromise = SecureStore.getItemAsync(API_CONFIG_KEY)
            .then(raw => {
                const config = parse(raw);
                setState(config);
                return config;
            })
            .catch(error => {
                console.warn('Erro ao ler a configuração da API:', error);
                setState(null);
                return null;
            });
    }

    return loadPromise;
}

/** Configuração atual em memória (null se não configurada ou ainda não lida). */
export function getApiConfig(): ApiConfig | null {
    return state.config;
}

export async function saveApiConfig(config: ApiConfig): Promise<void> {
    await SecureStore.setItemAsync(API_CONFIG_KEY, JSON.stringify(config));

    loadPromise = Promise.resolve(config);
    setState(config);
}

export async function clearApiConfig(): Promise<void> {
    await SecureStore.deleteItemAsync(API_CONFIG_KEY);

    loadPromise = Promise.resolve(null);
    setState(null);
}

/**
 * Padroniza a URL digitada. Aceita colar com "/api" ou "/" no final, e
 * sem o "https://" (assume https). Retorna null se não for um endereço
 * http(s) válido.
 */
export function normalizeApiUrl(input: string): string | null {
    let url = input.trim();

    if (!url) {
        return null;
    }

    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) {
        url = `https://${url}`;
    }

    url = url.replace(/\/+$/, '').replace(/\/api$/i, '').replace(/\/+$/, '');

    // esquema://host[:porta][/caminho], sem espaços, query ou fragmento
    if (!/^https?:\/\/[a-z0-9.-]+(:\d{1,5})?(\/[^\s?#]*)?$/i.test(url)) {
        return null;
    }

    return url.replace(/^https?/i, scheme => scheme.toLowerCase());
}

/**
 * Quão protegida é a conexão com o servidor. http e IP continuam
 * permitidos; o app só informa que existe um jeito mais seguro.
 *
 * - secure:  https:// — chave e posições criptografadas.
 * - local:   http:// na rede local (Wi-Fi de casa, VPN).
 * - exposed: http:// pela internet — a chave e as posições
 *            trafegam sem criptografia.
 */
export type ApiUrlSecurity = 'secure' | 'local' | 'exposed';

export function getApiUrlSecurity(url: string): ApiUrlSecurity {
    const match = /^http:\/\/([^/:]+)/i.exec(url);

    if (!match) {
        return 'secure';
    }

    const host = match[1].toLowerCase();

    const isLocal =
        host === 'localhost' ||
        /^127\./.test(host) ||
        /^10\./.test(host) ||
        /^192\.168\./.test(host) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
        // Faixa usada por VPNs como Tailscale (CGNAT).
        /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host);

    return isLocal ? 'local' : 'exposed';
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    void loadApiConfig();

    return () => {
        listeners.delete(listener);
    };
}

function getSnapshot() {
    return state;
}

/**
 * Configuração da API para as telas, atualizada na hora quando o
 * usuário salva ou remove a configuração.
 */
export function useApiConfig(): ApiConfigState & { configured: boolean } {
    const current = useSyncExternalStore(subscribe, getSnapshot);

    return { ...current, configured: !!current.config };
}
