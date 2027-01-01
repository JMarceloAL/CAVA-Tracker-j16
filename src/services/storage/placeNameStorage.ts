// src/services/storage/placeNameStorage.ts
//
// Endereço de um ponto (Histórico › Localizações, nome sugerido ao salvar
// uma viagem). Vem de /api/geocode/reverse, que gasta a cota do dia do
// OpenRouteService no servidor: cada ponto (arredondado a ~10 m) é pedido
// uma vez só e fica guardado no aparelho (no máximo MAX). Pedidos em fila,
// poucos por vez.

import AsyncStorage from '@react-native-async-storage/async-storage';

import { reverseGeocode } from '../api/routing';

const KEY = '@cavalleta:placeNames';
const MAX = 400;
/** Ponto sem endereço: tenta de novo depois de um dia. */
const RETRY_EMPTY_MS = 24 * 60 * 60 * 1000;
/** Pedidos ao mesmo tempo. */
const PARALLEL = 2;

type Entry = { label: string | null; at: number };

let memory: Record<string, Entry> | null = null;
let loading: Promise<Record<string, Entry>> | null = null;
const inFlight = new Map<string, Promise<string | null>>();
let running = 0;
const queue: (() => void)[] = [];

function keyOf(latitude: number, longitude: number) {
    return `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
}

async function load(): Promise<Record<string, Entry>> {
    if (memory) return memory;

    if (!loading) {
        loading = AsyncStorage.getItem(KEY)
            .then(raw => {
                const data = raw ? JSON.parse(raw) : {};

                memory = data && typeof data === 'object' ? data : {};

                return memory as Record<string, Entry>;
            })
            .catch(() => {
                memory = {};

                return memory;
            });
    }

    return loading;
}

async function persist() {
    if (!memory) return;

    const entries = Object.entries(memory);

    if (entries.length > MAX) {
        entries.sort((a, b) => b[1].at - a[1].at);
        memory = Object.fromEntries(entries.slice(0, MAX));
    }

    try {
        await AsyncStorage.setItem(KEY, JSON.stringify(memory));
    } catch {
        // Sem espaço: fica só na memória.
    }
}

function limited<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
        const run = () => {
            running++;
            task()
                .then(resolve, reject)
                .finally(() => {
                    running--;
                    queue.shift()?.();
                });
        };

        if (running < PARALLEL) run();
        else queue.push(run);
    });
}

/** Endereço guardado no aparelho, sem pedir ao servidor (undefined = nunca pedido). */
export async function cachedPlaceName(latitude: number, longitude: number): Promise<string | null | undefined> {
    const cache = await load();
    const entry = cache[keyOf(latitude, longitude)];

    if (!entry) return undefined;
    if (entry.label === null && Date.now() - entry.at > RETRY_EMPTY_MS) return undefined;

    return entry.label;
}

/** Endereço do ponto (null = sem endereço ou servidor sem a função). */
export async function placeName(latitude: number, longitude: number): Promise<string | null> {
    const cached = await cachedPlaceName(latitude, longitude);

    if (cached !== undefined) return cached;

    const key = keyOf(latitude, longitude);
    const pending = inFlight.get(key);

    if (pending) return pending;

    const request = limited(async () => {
        try {
            const place = await reverseGeocode(latitude, longitude);
            const label = place?.label?.trim() || null;
            const cache = await load();

            cache[key] = { label, at: Date.now() };
            void persist();

            return label;
        } catch {
            // Falha de rede ou cota: não guarda, tenta na próxima vez.
            return null;
        }
    }).finally(() => inFlight.delete(key));

    inFlight.set(key, request);

    return request;
}

/** "Rua X, 120, Bairro, Cidade" -> "Rua X, 120 · Bairro" (curto para listas). */
export function shortPlaceName(label: string): string {
    const parts = label.split(',').map(p => p.trim()).filter(Boolean);

    if (parts.length <= 2) return parts.join(', ');

    return `${parts.slice(0, 2).join(', ')} · ${parts[2]}`;
}
