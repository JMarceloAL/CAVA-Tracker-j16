// src/services/AppUpdate.ts
//
// Atualização do app fora da Play Store: consulta um latest.json
// (por padrão, nas Releases do GitHub), baixa o APK novo e abre o
// instalador do Android.
//
// A URL vem de EXPO_PUBLIC_UPDATE_URL, definida no build. Sem ela o
// atualizador fica desligado — cada fork publica as próprias versões,
// assinadas com a própria chave (o Android recusa APK de outra chave).

import { Platform } from 'react-native';
import * as Application from 'expo-application';
import * as IntentLauncher from 'expo-intent-launcher';
import { Directory, File, Paths } from 'expo-file-system';

export const UPDATE_URL = process.env.EXPO_PUBLIC_UPDATE_URL?.trim() || null;

const CHECK_TIMEOUT_MS = 10000;
const APK_MIME = 'application/vnd.android.package-archive';
const FLAG_GRANT_READ_URI_PERMISSION = 1;

// Formato do latest.json gerado por scripts/release.mjs.
export type AppUpdateInfo = {
    versionCode: number;
    versionName: string;
    url: string;
    size?: number;
    md5?: string;
    mandatory?: boolean;
    notes?: string;
};

export type InstalledVersion = {
    code: number;
    name: string;
};

export function isUpdaterEnabled(): boolean {
    return Platform.OS === 'android' && UPDATE_URL !== null;
}

export function getInstalledVersion(): InstalledVersion {
    return {
        code: Number(Application.nativeBuildVersion) || 0,
        name: Application.nativeApplicationVersion ?? '?',
    };
}

function parseUpdateInfo(raw: any): AppUpdateInfo {
    const versionCode = Number(raw?.versionCode);

    if (!Number.isInteger(versionCode) || versionCode <= 0) {
        throw new Error('latest.json sem versionCode válido.');
    }

    if (typeof raw?.url !== 'string' || !raw.url.startsWith('https://')) {
        throw new Error('latest.json sem URL https do APK.');
    }

    return {
        versionCode,
        versionName: String(raw.versionName ?? versionCode),
        url: raw.url,
        size: Number(raw.size) || undefined,
        md5: typeof raw.md5 === 'string' ? raw.md5.toLowerCase() : undefined,
        mandatory: raw.mandatory === true,
        notes: typeof raw.notes === 'string' ? raw.notes : undefined,
    };
}

/**
 * Consulta o latest.json. Retorna a versão nova se ela for maior que
 * a instalada, ou null se o app já está atualizado.
 */
export async function checkForUpdate(): Promise<AppUpdateInfo | null> {
    if (!isUpdaterEnabled()) {
        return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);

    try {
        const response = await fetch(UPDATE_URL!, {
            headers: { 'Cache-Control': 'no-cache' },
            signal: controller.signal,
        });

        // Repositório sem nenhuma Release publicada ainda.
        if (response.status === 404) {
            return null;
        }

        if (!response.ok) {
            throw new Error(`Servidor de atualização respondeu ${response.status}.`);
        }

        const info = parseUpdateInfo(await response.json());

        return info.versionCode > getInstalledVersion().code ? info : null;
    } finally {
        clearTimeout(timer);
    }
}

function updatesDir(): Directory {
    return new Directory(Paths.cache, 'updates');
}

/**
 * Baixa o APK para o cache e confere tamanho e MD5. Apaga downloads
 * anteriores antes de começar.
 */
export async function downloadUpdate(
    info: AppUpdateInfo,
    onProgress: (fraction: number) => void,
    signal?: AbortSignal,
): Promise<File> {
    const dir = updatesDir();

    if (dir.exists) {
        dir.delete();
    }
    dir.create();

    const destination = new File(dir, `update-${info.versionCode}.apk`);
    const task = File.createDownloadTask(info.url, destination, {
        signal,
        onProgress: ({ bytesWritten, totalBytes }) => {
            const total = totalBytes > 0 ? totalBytes : info.size ?? 0;

            if (total > 0) {
                onProgress(Math.min(bytesWritten / total, 1));
            }
        },
    });

    const apk = await task.downloadAsync();

    if (!apk) {
        throw new Error('Download interrompido.');
    }

    if (info.size && apk.size !== info.size) {
        apk.delete();
        throw new Error('O arquivo baixado está incompleto. Tente de novo.');
    }

    if (info.md5 && apk.info({ md5: true }).md5?.toLowerCase() !== info.md5) {
        apk.delete();
        throw new Error('O arquivo baixado está corrompido. Tente de novo.');
    }

    return apk;
}

/**
 * Abre o instalador do Android. Na primeira vez o sistema pede para
 * liberar "Instalar apps desconhecidos" para este app.
 */
export async function installUpdate(apk: File): Promise<void> {
    await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
        data: apk.contentUri,
        type: APK_MIME,
        flags: FLAG_GRANT_READ_URI_PERMISSION,
    });
}

/** Remove APKs baixados (chamado ao abrir o app já atualizado). */
export function clearDownloadedUpdates(): void {
    try {
        const dir = updatesDir();

        if (dir.exists) {
            dir.delete();
        }
    } catch {
        // Cache é descartável; falha aqui não importa.
    }
}
