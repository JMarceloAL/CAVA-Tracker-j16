// src/components/ApiRequiredNotice/index.tsx
//
// Cartão exibido no lugar de um conteúdo que vem do servidor quando a
// API não está configurada, com atalho para Configurações › Servidor.

import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { DrawerScreenNavigation } from '../../routes/types';

import { useTheme } from '../../contexts/ThemeContext';
import { openApiSettings } from '../../utils/apiRequired';

type Props = {
    /** O que depende do servidor, ex.: "Os relatórios". */
    feature: string;
};

export default function ApiRequiredNotice({ feature }: Props) {
    const { colors } = useTheme();
    const navigation = useNavigation<DrawerScreenNavigation>();

    return (
        <View
            style={{
                alignItems: 'center',
                marginTop: 24,
                padding: 20,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surface,
            }}
        >
            <View
                style={{
                    width: 48,
                    height: 48,
                    borderRadius: 24,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.backgroundAlt,
                }}
            >
                <MaterialIcons name="cloud-off" size={26} color={colors.primary} />
            </View>

            <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 12 }}>
                Servidor não configurado
            </Text>

            <Text style={{ color: colors.textMuted, fontSize: 13, textAlign: 'center', marginTop: 6 }}>
                {feature} vêm do servidor de rastreamento. Informe a URL e a chave da API para usar.
            </Text>

            <TouchableOpacity
                onPress={() => openApiSettings(navigation)}
                activeOpacity={0.85}
                style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    backgroundColor: colors.primary,
                    borderRadius: 10,
                    paddingVertical: 10,
                    paddingHorizontal: 16,
                    marginTop: 14,
                }}
            >
                <MaterialIcons name="settings" size={18} color={colors.buttonText} />
                <Text style={{ color: colors.buttonText, fontWeight: '700', marginLeft: 6 }}>
                    Configurar API
                </Text>
            </TouchableOpacity>
        </View>
    );
}
