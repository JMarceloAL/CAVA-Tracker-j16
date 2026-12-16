// src/utils/apiRequired.ts
//
// Aviso padrão para recursos que dependem do servidor quando a API
// ainda não foi configurada: explica e leva direto ao formulário em
// Configurações › Servidor.

import { Alert } from 'react-native';

import type { DrawerParamList } from '../routes/types';

/** Qualquer navegação que alcance o Drawer (telas do Drawer ou das abas). */
type SettingsNavigator = {
    navigate(name: 'Configurações', params?: DrawerParamList['Configurações']): void;
};

/** Abre Configurações já com o formulário da API aberto. */
export function openApiSettings(navigation: SettingsNavigator) {
    navigation.navigate('Configurações', { section: 'api' });
}

/** feature: nome do recurso, ex.: "O Tempo Real". */
export function alertApiNotConfigured(navigation: SettingsNavigator, feature: string) {
    Alert.alert(
        'Servidor não configurado',
        `${feature} usa o servidor de rastreamento. Informe a URL e a chave da API em Configurações › Servidor.`,
        [
            { text: 'Agora não', style: 'cancel' },
            { text: 'Configurar', onPress: () => openApiSettings(navigation) },
        ]
    );
}
