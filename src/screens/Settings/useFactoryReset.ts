// src/screens/Settings/useFactoryReset.ts
//
// Restaurar padrões de fábrica: apaga tudo o que o app guarda neste
// aparelho (rastreadores, senha, servidor, preferências) e volta ao login.

import { useState } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';

import { useTheme } from '../../contexts/ThemeContext';
import { useRealTime } from '../../contexts/RealTimeContext';
import { useTrackerServiceProvider } from '../../contexts/TrackerServiceContext';
import { clearCredentials, logout } from '../../services/storage/authStorage';
import { clearApiConfig } from '../../services/storage/apiConfigStorage';

type Options = {
    trackerCount: number;
    apiConfigured: boolean;
    /** Chamado depois de apagar tudo (volta para o login). */
    onDone: () => void;
};

export function useFactoryReset({ trackerCount, apiConfigured, onDone }: Options) {
    const { setTheme } = useTheme();
    const { stopRealTime, stopVigilante } = useRealTime();
    const { clearService } = useTrackerServiceProvider();

    const [clearing, setClearing] = useState(false);
    const [resetPasswordVisible, setResetPasswordVisible] = useState(false);

    /**
     * ========================================================
     * RESTAURAR PADRÕES DE FÁBRICA
     * ========================================================
     *
     * Duas confirmações: um aviso dizendo exatamente o que se perde
     * e, depois, a senha do app. Os rastreadores só existem neste
     * aparelho, então quem confirma precisa saber que vai ter de
     * cadastrá-los de novo.
     */
    function handleFactoryReset() {
        const lost = [
            trackerCount === 1
                ? '• 1 rastreador cadastrado (terá de ser cadastrado de novo)'
                : `• ${trackerCount} rastreadores cadastrados (terão de ser cadastrados de novo)`,
            apiConfigured
                ? '• URL e chave da API do servidor (anote-as antes)'
                : null,
            '• Usuário e senha do app (voltam para root / root)',
            '• Biometria, tema e demais preferências',
            '• Posições e histórico guardados no aparelho',
        ].filter(Boolean).join('\n');

        Alert.alert(
            'Restaurar padrões de fábrica',
            `Será apagado deste aparelho:\n${lost}\n\nNão é apagado: o histórico, as rotas e os alertas guardados no servidor.`,
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Continuar',
                    style: 'destructive',
                    onPress: () => setResetPasswordVisible(true),
                },
            ]
        );
    }

    function handleResetPasswordSuccess() {
        setResetPasswordVisible(false);
        void runFactoryReset();
    }

    async function runFactoryReset() {
        setClearing(true);

        try {
            // Para tudo que está rodando antes de apagar os dados.
            stopRealTime();
            stopVigilante();
            clearService();

            // Notificações já exibidas trazem nome e posição dos
            // rastreadores — saem junto com os dados.
            await Promise.allSettled([
                Notifications.cancelAllScheduledNotificationsAsync(),
                Notifications.dismissAllNotificationsAsync(),
            ]);

            // Cada etapa roda mesmo se outra falhar, para não deixar
            // o app pela metade. AsyncStorage.clear() não alcança o
            // SecureStore, onde ficam a senha e a configuração da API.
            const results = await Promise.allSettled([
                AsyncStorage.clear(),
                clearCredentials(),
                clearApiConfig(),
            ]);

            const failed = results.some(result => result.status === 'rejected');

            if (failed) {
                Alert.alert(
                    'Restauração incompleta',
                    'Alguns dados não puderam ser apagados. Tente novamente.'
                );
                return;
            }

            await setTheme('light');
            await logout();

            Alert.alert(
                'App restaurado',
                'Entre com usuário root e senha root e troque a senha em Configurações › Segurança.'
            );

            onDone();
        } catch (error) {
            console.warn('Erro ao restaurar padrões de fábrica:', error);
            Alert.alert('Erro', 'Não foi possível restaurar o app. Tente novamente.');
        } finally {
            setClearing(false);
        }
    }

    return {
        clearing,
        resetPasswordVisible,
        setResetPasswordVisible,
        handleFactoryReset,
        handleResetPasswordSuccess,
    };
}
