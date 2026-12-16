// src/screens/History/components.tsx
//
// Peças visuais da tela de Histórico.

import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { styles } from './styles';
import { useTheme } from '../../contexts/ThemeContext';

export type HistoryTabKey = 'locations' | 'routes' | 'day' | 'alerts';

export const HISTORY_TABS: {
    key: HistoryTabKey;
    icon: React.ComponentProps<typeof MaterialIcons>['name'];
    label: string;
}[] = [
    { key: 'locations', icon: 'place', label: 'Localizações' },
    { key: 'routes', icon: 'alt-route', label: 'Rotas' },
    { key: 'day', icon: 'insights', label: 'Resumo' },
    { key: 'alerts', icon: 'notifications', label: 'Alertas' },
];

export function HistoryTabButton({
    icon,
    label,
    active,
    onPress,
}: {
    icon: React.ComponentProps<typeof MaterialIcons>['name'];
    label: string;
    active: boolean;
    onPress: () => void;
}) {
    const { isDark, colors } = useTheme();
    const color = active ? '#FFFFFF' : colors.textMuted;

    return (
        <TouchableOpacity
            style={[
                styles.tabButton,
                isDark && styles.darkTabButton,
                active && styles.tabButtonActive,
                active && { backgroundColor: colors.primary, borderColor: colors.primary },
            ]}
            onPress={onPress}
        >
            <MaterialIcons name={icon} size={20} color={color} />

            <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[
                    styles.tabButtonText,
                    { color },
                    isDark && styles.darkTabButtonText,
                    active && styles.tabButtonTextActive,
                ]}
            >
                {label}
            </Text>
        </TouchableOpacity>
    );
}
