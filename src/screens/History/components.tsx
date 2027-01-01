// src/screens/History/components.tsx
//
// Peças visuais da tela de Histórico: a barra das 4 abas (ícone, nome e
// quantos itens o dia tem) e o texto de lista vazia.

import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { useTheme } from '../../contexts/ThemeContext';
import { shade } from '../Routes/colors';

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

export function HistoryTabBar({
    active,
    counts,
    onChange,
}: {
    active: HistoryTabKey;
    /** Quantos itens cada aba tem no dia (sem número = não mostra). */
    counts: Partial<Record<HistoryTabKey, number>>;
    onChange: (key: HistoryTabKey) => void;
}) {
    const { colors } = useTheme();
    const strong = shade(colors.primary);

    return (
        <View
            accessibilityRole="tablist"
            style={{
                flexDirection: 'row',
                gap: 4,
                padding: 4,
                borderRadius: 12,
                backgroundColor: colors.surfaceAlt,
                borderWidth: 1,
                borderColor: colors.border,
            }}
        >
            {HISTORY_TABS.map(tab => {
                const on = tab.key === active;
                const count = counts[tab.key];
                const fg = on ? colors.buttonText : colors.textMuted;

                return (
                    <TouchableOpacity
                        key={tab.key}
                        onPress={() => onChange(tab.key)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: on }}
                        accessibilityLabel={count ? `${tab.label}, ${count}` : tab.label}
                        style={{
                            flex: 1,
                            minWidth: 0,
                            height: 54,
                            borderRadius: 9,
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 3,
                            backgroundColor: on ? strong : 'transparent',
                        }}
                    >
                        <View>
                            <MaterialIcons name={tab.icon} size={20} color={fg} />
                            {count ? (
                                <View
                                    style={{
                                        position: 'absolute',
                                        top: -6,
                                        left: 13,
                                        minWidth: 17,
                                        height: 17,
                                        borderRadius: 9,
                                        paddingHorizontal: 4,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        backgroundColor: on ? colors.buttonText : strong,
                                    }}
                                >
                                    <Text style={{ fontSize: 10, fontWeight: '800', color: on ? strong : colors.buttonText }}>
                                        {count > 99 ? '99+' : count}
                                    </Text>
                                </View>
                            ) : null}
                        </View>
                        <Text
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.8}
                            style={{ fontSize: 11.5, fontWeight: on ? '800' : '600', color: fg }}
                        >
                            {tab.label}
                        </Text>
                    </TouchableOpacity>
                );
            })}
        </View>
    );
}

export function EmptyText({ children }: { children: React.ReactNode }) {
    const { colors } = useTheme();

    return (
        <Text style={{ textAlign: 'center', color: colors.textMuted, fontSize: 14, lineHeight: 20, marginTop: 24, paddingHorizontal: 16 }}>
            {children}
        </Text>
    );
}
