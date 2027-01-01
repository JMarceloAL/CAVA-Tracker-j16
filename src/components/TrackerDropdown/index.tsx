// src/components/TrackerDropdown/index.tsx
//
// Seletor de rastreador das telas (Mapa, Comandos, Alertas, Relatórios).
// As duas peças também são usadas sozinhas pela tela Histórico, que
// posiciona a lista por conta própria:
//
//   TrackerSelectorButton  botão com o rastreador escolhido
//   TrackerOptionList      lista de rastreadores (só o nome)
//
// Cores sempre do tema atual (claro, escuro e os demais).

import React, { useState } from 'react';
import { View, Text, TouchableOpacity, FlatList } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import type { Tracker } from '../../types/Tracker';
import { useTheme } from '../../contexts/ThemeContext';
import { DropdownPanel, RotatingChevron } from '../AnimatedDropdown';
import { styles } from './styles';

/** Cor com transparência (#RRGGBB + alfa). */
function tint(hex: string, alpha: string) {
    return /^#[0-9a-f]{6}$/i.test(hex) ? `${hex}${alpha}` : hex;
}

type ButtonProps = {
    tracker: Tracker | null;
    open: boolean;
    onPress: () => void;
    /** Linha de status no lugar de "Rastreador" (ex.: Online · parado). */
    status?: { text: string; color: string } | null;
};

export function TrackerSelectorButton({ tracker, open, onPress, status }: ButtonProps) {
    const { colors } = useTheme();

    return (
        <TouchableOpacity
            style={[
                styles.header,
                { backgroundColor: colors.surface, borderColor: open ? colors.primary : colors.border },
            ]}
            onPress={onPress}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Escolher rastreador"
        >
            <View style={[styles.badge, { backgroundColor: tint(colors.primary, '1F') }]}>
                <MaterialIcons name="gps-fixed" size={18} color={colors.primary} />
            </View>

            <View style={styles.headerTexts}>
                {status ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: status.color }} />
                        <Text style={[styles.caption, { color: colors.textMuted }]} numberOfLines={1}>
                            {status.text}
                        </Text>
                    </View>
                ) : (
                    <Text style={[styles.caption, { color: colors.textMuted }]}>Rastreador</Text>
                )}
                <Text style={[styles.headerText, { color: colors.text }]} numberOfLines={1}>
                    {tracker ? tracker.name : 'Selecione um rastreador'}
                </Text>
            </View>

            <RotatingChevron open={open}>
                <MaterialIcons name="expand-more" size={24} color={colors.textMuted} />
            </RotatingChevron>
        </TouchableOpacity>
    );
}

type ListProps = {
    trackers: Tracker[];
    selectedId: string | null;
    onSelect: (tracker: Tracker) => void;
    maxHeight?: number;
};

export function TrackerOptionList({ trackers, selectedId, onSelect, maxHeight = 260 }: ListProps) {
    const { colors } = useTheme();

    return (
        <FlatList
            data={trackers}
            keyExtractor={item => item.id}
            style={{ maxHeight }}
            contentContainerStyle={styles.listContent}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                    Nenhum rastreador cadastrado.
                </Text>
            }
            renderItem={({ item }) => {
                const selected = item.id === selectedId;

                return (
                    <TouchableOpacity
                        style={[
                            styles.item,
                            selected && { backgroundColor: tint(colors.primary, '14') },
                        ]}
                        onPress={() => onSelect(item)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                    >
                        <View
                            style={[
                                styles.itemBadge,
                                { backgroundColor: selected ? colors.primary : colors.surfaceAlt },
                            ]}
                        >
                            <MaterialIcons
                                name="gps-fixed"
                                size={16}
                                color={selected ? colors.buttonText : colors.primary}
                            />
                        </View>

                        <Text
                            style={[
                                styles.itemText,
                                { color: colors.text },
                                selected && styles.itemTextSelected,
                            ]}
                            numberOfLines={1}
                        >
                            {item.name}
                        </Text>

                        {selected && (
                            <MaterialIcons name="check-circle" size={20} color={colors.primary} />
                        )}
                    </TouchableOpacity>
                );
            }}
        />
    );
}

type Props = {
    trackers: Tracker[];
    selectedTracker: Tracker | null;
    onSelect: (tracker: Tracker) => void;
};

export default function TrackerDropdown({ trackers, selectedTracker, onSelect }: Props) {
    const [open, setOpen] = useState(false);
    const { colors } = useTheme();

    return (
        <View style={styles.container}>
            <TrackerSelectorButton
                tracker={selectedTracker}
                open={open}
                onPress={() => setOpen(prev => !prev)}
            />

            <DropdownPanel
                open={open}
                style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
                <TrackerOptionList
                    trackers={trackers}
                    selectedId={selectedTracker?.id ?? null}
                    onSelect={tracker => {
                        onSelect(tracker);
                        setOpen(false);
                    }}
                />
            </DropdownPanel>
        </View>
    );
}
