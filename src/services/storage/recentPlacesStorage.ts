// src/services/storage/recentPlacesStorage.ts
//
// Endereços e pontos escolhidos por último na tela Rotas ("Para onde?"
// › Endereços recentes). Ficam só no aparelho; no máximo MAX.

import AsyncStorage from '@react-native-async-storage/async-storage';

import type { GeocodePlace } from '../api/routing';

const KEY = '@cavalleta:routes:recentPlaces';
const MAX = 6;

export async function getRecentPlaces(): Promise<GeocodePlace[]> {
    try {
        const raw = await AsyncStorage.getItem(KEY);
        const list = raw ? JSON.parse(raw) : [];

        return Array.isArray(list)
            ? list.filter(
                (p: any) =>
                    typeof p?.label === 'string' &&
                    Array.isArray(p?.coordinates) &&
                    p.coordinates.length === 2 &&
                    p.coordinates.every((n: unknown) => typeof n === 'number' && Number.isFinite(n))
            )
            : [];
    } catch {
        return [];
    }
}

/** Põe o lugar no topo (sem repetir o mesmo endereço). */
export async function addRecentPlace(place: GeocodePlace): Promise<void> {
    try {
        const list = await getRecentPlaces();
        const same = (p: GeocodePlace) =>
            p.label === place.label ||
            (Math.abs(p.coordinates[0] - place.coordinates[0]) < 1e-5 &&
                Math.abs(p.coordinates[1] - place.coordinates[1]) < 1e-5);

        await AsyncStorage.setItem(KEY, JSON.stringify([place, ...list.filter(p => !same(p))].slice(0, MAX)));
    } catch {
        // Só um atalho: sem gravar, a busca continua funcionando.
    }
}

export async function removeRecentPlace(place: GeocodePlace): Promise<void> {
    try {
        const list = await getRecentPlaces();

        await AsyncStorage.setItem(KEY, JSON.stringify(list.filter(p => p.label !== place.label)));
    } catch {
        // Sem gravar: fica na lista.
    }
}
