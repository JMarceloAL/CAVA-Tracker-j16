// src/services/storage/DayHistoryStorage.ts
//
// Cópia no aparelho dos dias já abertos na tela Histórico (e das rotas
// abertas no mapa), para mostrar sem internet. O servidor é a fonte de
// verdade: cada abertura com rede sobrescreve a cópia.
//
// Guarda os mais recentes (MAX_DAYS dias e MAX_ROUTES rotas, contando
// todos os rastreadores); os mais antigos saem primeiro.

import AsyncStorage from '@react-native-async-storage/async-storage';

import type {
    ApiDayHistory,
    ApiRouteDetail,
} from '../TrackerApiService';

const DAY_PREFIX = '@cavalleta:dayHistory:';
const ROUTE_PREFIX = '@cavalleta:historyRoute:';
const DAY_INDEX_KEY = '@cavalleta:dayHistoryIndex';
const ROUTE_INDEX_KEY = '@cavalleta:historyRouteIndex';

const MAX_DAYS = 60;
const MAX_ROUTES = 30;

function dayKey(trackerId: string, date: string) {
    return `${DAY_PREFIX}${trackerId}:${date}`;
}

function routeKey(trackerId: string, routeId: string) {
    return `${ROUTE_PREFIX}${trackerId}:${routeId}`;
}

async function readIndex(indexKey: string): Promise<string[]> {
    try {
        const stored = await AsyncStorage.getItem(indexKey);
        const list = stored ? JSON.parse(stored) : [];

        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

/** Salva `value` em `key` e apaga os mais antigos além de `max`. */
async function saveWithIndex(indexKey: string, key: string, value: unknown, max: number) {
    try {
        await AsyncStorage.setItem(key, JSON.stringify(value));

        // Mais recente no fim.
        const index = (await readIndex(indexKey)).filter(item => item !== key);
        index.push(key);

        const removed = index.splice(0, Math.max(0, index.length - max));

        if (removed.length) {
            await AsyncStorage.multiRemove(removed);
        }

        await AsyncStorage.setItem(indexKey, JSON.stringify(index));
    } catch (error) {
        console.warn('Erro ao salvar o histórico no aparelho:', error);
    }
}

async function read<T>(key: string): Promise<T | null> {
    try {
        const stored = await AsyncStorage.getItem(key);

        return stored ? (JSON.parse(stored) as T) : null;
    } catch {
        return null;
    }
}

export function saveCachedDay(trackerId: string, day: ApiDayHistory) {
    return saveWithIndex(DAY_INDEX_KEY, dayKey(trackerId, day.date), day, MAX_DAYS);
}

export function getCachedDay(trackerId: string, date: string) {
    return read<ApiDayHistory>(dayKey(trackerId, date));
}

export function saveCachedRoute(trackerId: string, route: ApiRouteDetail) {
    return saveWithIndex(ROUTE_INDEX_KEY, routeKey(trackerId, route.id), route, MAX_ROUTES);
}

export function getCachedRoute(trackerId: string, routeId: string) {
    return read<ApiRouteDetail>(routeKey(trackerId, routeId));
}

/** Apaga as cópias de um rastreador (ao excluir o rastreador). */
export async function clearTrackerDayHistory(trackerId: string): Promise<void> {
    try {
        for (const [indexKey, prefix] of [
            [DAY_INDEX_KEY, `${DAY_PREFIX}${trackerId}:`],
            [ROUTE_INDEX_KEY, `${ROUTE_PREFIX}${trackerId}:`],
        ]) {
            const index = await readIndex(indexKey);
            const removed = index.filter(key => key.startsWith(prefix));

            if (removed.length) {
                await AsyncStorage.multiRemove(removed);
                await AsyncStorage.setItem(
                    indexKey,
                    JSON.stringify(index.filter(key => !key.startsWith(prefix)))
                );
            }
        }
    } catch (error) {
        console.warn('Erro ao apagar o histórico do aparelho:', error);
    }
}
