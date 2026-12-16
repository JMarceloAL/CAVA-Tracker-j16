// src/services/storage/trackerStorage.ts
//
// Lista de rastreadores cadastrados neste aparelho. Único lugar que
// conhece a chave do AsyncStorage — as telas usam estas funções.

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Tracker } from '../../types/Tracker';

const TRACKERS_KEY = '@cavalleta:trackers';

/** Rastreadores salvos ([] se não houver nenhum). Erros de leitura sobem para quem chamou. */
export async function getTrackers(): Promise<Tracker[]> {
    const stored = await AsyncStorage.getItem(TRACKERS_KEY);
    const list = stored ? JSON.parse(stored) : [];

    return Array.isArray(list) ? list : [];
}

/** Substitui a lista inteira de rastreadores. */
export async function saveTrackers(trackers: Tracker[]): Promise<void> {
    await AsyncStorage.setItem(TRACKERS_KEY, JSON.stringify(trackers));
}

/** IMEI só com dígitos e sem o zero do protocolo (15 dígitos). */
function imeiKey(imei?: string): string {
    return String(imei ?? '').replace(/\D/g, '').replace(/^0(\d{15})$/, '$1');
}

export type TrackerImport = {
    /** Rastreadores que entram (sem número do chip: só servidor). */
    added: Tracker[];
    /** Nomes dos que já estavam no aparelho com o mesmo IMEI (ficam como estão). */
    existing: string[];
};

/**
 * O que acontece ao trazer rastreadores do servidor (QR "Conectar app"):
 * junta pelo IMEI. Quem já existe fica como está (nome e número do chip);
 * nada é apagado.
 */
export function planTrackerImport(
    current: Tracker[],
    incoming: { name: string; imei: string }[]
): TrackerImport {
    const byImei = new Map(current.filter(t => t.imei).map(t => [imeiKey(t.imei), t]));
    const added: Tracker[] = [];
    const existing: string[] = [];
    const now = Date.now();

    for (const item of incoming) {
        const key = imeiKey(item.imei);
        const found = byImei.get(key);

        if (found) {
            existing.push(found.name);
            continue;
        }

        const tracker: Tracker = { id: String(now + added.length), name: item.name, phone: '', imei: key };

        byImei.set(key, tracker);
        added.push(tracker);
    }

    return { added, existing };
}

/** Grava os novos no fim da lista e devolve o que foi feito. */
export async function importTrackers(incoming: { name: string; imei: string }[]): Promise<TrackerImport> {
    const current = await getTrackers();
    const result = planTrackerImport(current, incoming);

    if (result.added.length > 0) {
        await saveTrackers([...current, ...result.added]);
    }

    return result;
}
