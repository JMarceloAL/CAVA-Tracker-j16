// src/screens/History/AlertsTab.tsx
//
// Aba Alertas do Histórico: alertas e alarmes do dia em ordem de horário,
// filtro por tipo (as cores e ícones de src/utils/trackerEvents.ts) e
// atalho para configurar alertas e cercas.

import React, { useMemo, useState } from 'react';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { useTheme } from '../../contexts/ThemeContext';
import type { ApiTrackerEvent } from '../../services/TrackerApiService';
import { eventAppearance } from '../../utils/trackerEvents';
import { shade } from '../Routes/colors';
import { EmptyText } from './components';
import { formatTime } from './format';

export default function AlertsTab({
    events,
    onOpen,
    onConfigure,
}: {
    /** Em ordem de horário. */
    events: ApiTrackerEvent[];
    onOpen: (event: ApiTrackerEvent) => void;
    onConfigure: () => void;
}) {
    const { colors } = useTheme();
    const strong = shade(colors.primary);
    const [filter, setFilter] = useState<string | null>(null);

    const kinds = useMemo(() => {
        const counts = new Map<string, number>();

        for (const event of events) {
            const label = eventAppearance(event).label;

            counts.set(label, (counts.get(label) ?? 0) + 1);
        }

        return [...counts.entries()];
    }, [events]);

    const shown = filter ? events.filter(e => eventAppearance(e).label === filter) : events;

    const configure = (
        <TouchableOpacity
            onPress={onConfigure}
            style={{ height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 4 }}
        >
            <Text style={{ fontSize: 14, fontWeight: '800', color: strong }}>Configurar alertas e cercas</Text>
            <MaterialIcons name="chevron-right" size={20} color={strong} />
        </TouchableOpacity>
    );

    if (events.length === 0) {
        return (
            <View>
                <EmptyText>Nenhum alerta registrado neste dia.</EmptyText>
                {configure}
            </View>
        );
    }

    function chip(label: string, count: number, value: string | null) {
        const on = filter === value;

        return (
            <TouchableOpacity
                key={label}
                onPress={() => setFilter(value)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={{
                    height: 36,
                    paddingHorizontal: 12,
                    borderRadius: 18,
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: on ? strong : colors.border,
                    backgroundColor: on ? strong : colors.surface,
                }}
            >
                <Text style={{ fontSize: 13, fontWeight: on ? '800' : '600', color: on ? colors.buttonText : colors.text }}>
                    {label} · {count}
                </Text>
            </TouchableOpacity>
        );
    }

    return (
        <FlatList
            data={shown}
            keyExtractor={item => item.id}
            contentContainerStyle={{ paddingBottom: 24, gap: 10 }}
            ListHeaderComponent={
                kinds.length > 1 ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        {chip('Todos', events.length, null)}
                        {kinds.map(([label, count]) => chip(label, count, label))}
                    </View>
                ) : null
            }
            ListFooterComponent={configure}
            renderItem={({ item }) => {
                const look = eventAppearance(item);
                const hasPosition = typeof item.latitude === 'number' && typeof item.longitude === 'number';

                return (
                    <TouchableOpacity
                        onPress={() => onOpen(item)}
                        disabled={!hasPosition}
                        activeOpacity={0.7}
                        accessibilityLabel={`${item.title}, ${item.message}, às ${formatTime(item.createdAt)}`}
                        style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 12,
                            padding: 12,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: colors.border,
                            backgroundColor: colors.surface,
                        }}
                    >
                        <View
                            style={{
                                width: 40,
                                height: 40,
                                borderRadius: 20,
                                alignItems: 'center',
                                justifyContent: 'center',
                                backgroundColor: look.color,
                            }}
                        >
                            <MaterialIcons name={look.icon as any} size={20} color="#FFFFFF" />
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                            <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>
                                {item.title}
                            </Text>
                            {!!item.message && (
                                <Text numberOfLines={2} style={{ fontSize: 13, color: colors.textMuted }}>
                                    {item.message}
                                </Text>
                            )}
                            <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 0.4, color: colors.textMuted }}>
                                {look.label.toUpperCase()}
                            </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end', gap: 6 }}>
                            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>{formatTime(item.createdAt)}</Text>
                            {hasPosition && <MaterialIcons name="chevron-right" size={18} color={colors.textMuted} />}
                        </View>
                    </TouchableOpacity>
                );
            }}
        />
    );
}
