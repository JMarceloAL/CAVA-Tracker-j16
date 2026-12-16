// src/contexts/AppUpdateContext.tsx
//
// Verifica atualização ao abrir o app (e ao voltar do segundo plano,
// no máximo a cada 6 h) e controla o modal de download/instalação.
// Configurações usa checkNow() para a verificação manual.

import React, {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { AppState } from 'react-native';
import type { File } from 'expo-file-system';

import AppUpdateModal from '../components/AppUpdateModal';
import {
    checkForUpdate,
    clearDownloadedUpdates,
    downloadUpdate,
    installUpdate,
    isUpdaterEnabled,
    type AppUpdateInfo,
} from '../services/AppUpdate';

const RECHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export type UpdatePhase = 'idle' | 'downloading' | 'ready' | 'error';

export type CheckResult = 'disabled' | 'up-to-date' | 'available' | 'error';

type AppUpdateContextValue = {
    enabled: boolean;
    available: AppUpdateInfo | null;
    checking: boolean;
    checkNow: () => Promise<CheckResult>;
    openUpdate: () => void;
};

const AppUpdateContext = createContext<AppUpdateContextValue | null>(null);

export function AppUpdateProvider({ children }: { children: React.ReactNode }) {
    const enabled = isUpdaterEnabled();

    const [available, setAvailable] = useState<AppUpdateInfo | null>(null);
    const [checking, setChecking] = useState(false);
    const [modalVisible, setModalVisible] = useState(false);
    const [phase, setPhase] = useState<UpdatePhase>('idle');
    const [progress, setProgress] = useState(0);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const lastCheck = useRef(0);
    const apkRef = useRef<File | null>(null);
    const abortRef = useRef<AbortController | null>(null);

    const checkNow = useCallback(async (): Promise<CheckResult> => {
        if (!enabled) {
            return 'disabled';
        }

        setChecking(true);
        lastCheck.current = Date.now();

        try {
            const info = await checkForUpdate();

            setAvailable(info);

            if (info) {
                setModalVisible(true);
                return 'available';
            }

            return 'up-to-date';
        } catch (error) {
            console.warn('[AppUpdate] falha ao verificar:', error);
            return 'error';
        } finally {
            setChecking(false);
        }
    }, [enabled]);

    // Verificação automática: na abertura e ao voltar do segundo plano.
    useEffect(() => {
        if (!enabled) {
            return;
        }

        clearDownloadedUpdates();
        checkNow();

        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active' && Date.now() - lastCheck.current > RECHECK_INTERVAL_MS) {
                checkNow();
            }
        });

        return () => subscription.remove();
    }, [enabled, checkNow]);

    const install = useCallback(async () => {
        if (!apkRef.current) {
            return;
        }

        try {
            await installUpdate(apkRef.current);
        } catch (error) {
            console.warn('[AppUpdate] falha ao abrir instalador:', error);
            setErrorMessage('Não foi possível abrir o instalador do Android.');
            setPhase('error');
        }
    }, []);

    const startUpdate = useCallback(async () => {
        if (!available) {
            return;
        }

        const controller = new AbortController();
        abortRef.current = controller;

        setPhase('downloading');
        setProgress(0);
        setErrorMessage(null);

        try {
            apkRef.current = await downloadUpdate(available, setProgress, controller.signal);
            setPhase('ready');
            await install();
        } catch (error: any) {
            if (controller.signal.aborted) {
                setPhase('idle');
                return;
            }

            console.warn('[AppUpdate] falha no download:', error);
            setErrorMessage(error?.message ?? 'Falha ao baixar a atualização.');
            setPhase('error');
        } finally {
            abortRef.current = null;
        }
    }, [available, install]);

    const dismiss = useCallback(() => {
        abortRef.current?.abort();
        setModalVisible(false);
        setPhase(prev => (prev === 'ready' ? prev : 'idle'));
    }, []);

    const openUpdate = useCallback(() => {
        if (available) {
            setModalVisible(true);
        }
    }, [available]);

    const value = useMemo(
        () => ({ enabled, available, checking, checkNow, openUpdate }),
        [enabled, available, checking, checkNow, openUpdate],
    );

    return (
        <AppUpdateContext.Provider value={value}>
            {children}

            {available ? (
                <AppUpdateModal
                    visible={modalVisible}
                    info={available}
                    phase={phase}
                    progress={progress}
                    errorMessage={errorMessage}
                    onUpdate={startUpdate}
                    onInstall={install}
                    onDismiss={dismiss}
                />
            ) : null}
        </AppUpdateContext.Provider>
    );
}

export function useAppUpdate() {
    const context = useContext(AppUpdateContext);

    if (!context) {
        throw new Error('useAppUpdate deve ser usado dentro de AppUpdateProvider');
    }

    return context;
}
