// src/screens/History/TripsTab.tsx
//
// Aba Rotas do Histórico: as viagens do dia. Tocar abre a viagem no
// mapa; Salvar guarda o caminho para refazer depois (só viagem
// terminada); viagem já salva mostra o nome e o botão Refazer.

import React from 'react';
import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';

import { useTheme } from '../../contexts/ThemeContext';
import RoutePreview from '../../components/RoutePreview';
import type { ApiRouteSummary, SavedRoute } from '../../services/TrackerApiService';
import { shade, soft, WARNING } from '../Routes/colors';
import { EmptyText } from './components';
import { formatSpan } from './dayMath';
import { formatTime } from './format';

export function formatKm(km: number) {
    return `${(Number(km) || 0).toFixed(1).replace('.', ',')} km`;
}

export function tripSpanMs(route: ApiRouteSummary) {
    const start = Date.parse(route.startedAt);
    const end = route.finishedAt ? Date.parse(route.finishedAt) : Date.now();

    return Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, end - start) : 0;
}

export default function TripsTab({
    routes,
    savedByTrip,
    canSave,
    openingRouteId,
    onOpen,
    onSave,
    onRedo,
}: {
    /** Em ordem de horário. */
    routes: ApiRouteSummary[];
    /** Rota salva de cada viagem (pelo id da viagem). */
    savedByTrip: Record<string, SavedRoute>;
    /** Servidor com rotas salvas (versões antigas não têm). */
    canSave: boolean;
    openingRouteId: string | null;
    onOpen: (route: ApiRouteSummary) => void;
    onSave: (route: ApiRouteSummary) => void;
    onRedo: (saved: SavedRoute) => void;
}) {
    const { colors } = useTheme();
    const strong = shade(colors.primary);

    if (routes.length === 0) {
        return <EmptyText>Nenhuma rota registrada neste dia.</EmptyText>;
    }

    return (
        <FlatList
            data={routes}
            keyExtractor={item => item.id}
            contentContainerStyle={{ paddingBottom: 24, gap: 10 }}
            ListFooterComponent={
                canSave ? (
                    <Text style={{ fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingHorizontal: 12, marginTop: 4 }}>
                        Toque na viagem para ver no mapa. <Text style={{ fontWeight: '800', color: strong }}>Salvar</Text> guarda o
                        caminho para refazer depois em Rotas.
                    </Text>
                ) : null
            }
            renderItem={({ item }) => {
                const saved = savedByTrip[item.id];
                const running = !item.finishedAt;
                const preview = saved?.preview && saved.preview.length >= 2 ? saved.preview : null;

                return (
                    <View
                        style={{
                            padding: 12,
                            gap: 10,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: saved ? colors.primary : colors.border,
                            backgroundColor: colors.surface,
                        }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                            <TouchableOpacity
                                onPress={() => onOpen(item)}
                                disabled={openingRouteId !== null}
                                activeOpacity={0.7}
                                accessibilityRole="button"
                                accessibilityLabel={`Ver no mapa a viagem das ${formatTime(item.startedAt)}, ${formatKm(item.distanceKm)}`}
                                style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                            >
                                <View
                                    style={{
                                        width: 52,
                                        height: 52,
                                        borderRadius: 10,
                                        overflow: 'hidden',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        backgroundColor: soft(colors.primary, 0.14),
                                    }}
                                >
                                    {openingRouteId === item.id ? (
                                        <ActivityIndicator color={strong} />
                                    ) : preview ? (
                                        <RoutePreview points={preview} width={52} height={52} padding={7} strokeWidth={3} color={strong} />
                                    ) : (
                                        <MaterialIcons name="alt-route" size={24} color={strong} />
                                    )}
                                </View>
                                <View style={{ flex: 1, minWidth: 0 }}>
                                    <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
                                        {formatKm(item.distanceKm)}
                                        {running ? <Text style={{ color: WARNING }}> · em andamento</Text> : null}
                                    </Text>
                                    <Text style={{ fontSize: 13, color: colors.textMuted }}>
                                        {formatSpan(tripSpanMs(item))} · máx. {Math.round(item.maxSpeed || 0)} km/h
                                    </Text>
                                    <Text style={{ fontSize: 13, color: colors.textMuted }}>
                                        {formatTime(item.startedAt)} até {item.finishedAt ? formatTime(item.finishedAt) : 'agora'}
                                    </Text>
                                </View>
                            </TouchableOpacity>

                            {!canSave ? (
                                <MaterialIcons name="chevron-right" size={22} color={colors.textMuted} />
                            ) : saved ? (
                                <TouchableOpacity
                                    onPress={() => onRedo(saved)}
                                    accessibilityLabel={`Refazer a rota ${saved.name}`}
                                    style={{
                                        height: 44,
                                        paddingHorizontal: 12,
                                        borderRadius: 12,
                                        backgroundColor: strong,
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 6,
                                    }}
                                >
                                    <MaterialCommunityIcons name="replay" size={18} color={colors.buttonText} />
                                    <Text style={{ fontSize: 14, fontWeight: '800', color: colors.buttonText }}>Refazer</Text>
                                </TouchableOpacity>
                            ) : (
                                <TouchableOpacity
                                    onPress={() => onSave(item)}
                                    disabled={running}
                                    accessibilityLabel="Salvar esta rota"
                                    accessibilityState={{ disabled: running }}
                                    style={{
                                        height: 44,
                                        paddingHorizontal: 12,
                                        borderRadius: 12,
                                        borderWidth: 1.5,
                                        borderColor: running ? colors.border : colors.primary,
                                        backgroundColor: running ? colors.surfaceAlt : 'transparent',
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 6,
                                    }}
                                >
                                    <MaterialCommunityIcons
                                        name="bookmark-outline"
                                        size={18}
                                        color={running ? colors.textMuted : strong}
                                    />
                                    <Text style={{ fontSize: 14, fontWeight: '800', color: running ? colors.textMuted : strong }}>
                                        Salvar
                                    </Text>
                                </TouchableOpacity>
                            )}
                        </View>

                        {saved ? (
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 8,
                                    borderRadius: 10,
                                    paddingVertical: 8,
                                    paddingHorizontal: 10,
                                    backgroundColor: soft(colors.primary, 0.14),
                                }}
                            >
                                <MaterialCommunityIcons name="bookmark" size={16} color={strong} />
                                <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, fontWeight: '700', color: colors.text }}>
                                    Salva como “{saved.name}”
                                </Text>
                            </View>
                        ) : canSave && running ? (
                            <Text style={{ fontSize: 13, color: colors.textMuted }}>Dá para salvar quando o rastreador parar.</Text>
                        ) : null}
                    </View>
                );
            }}
        />
    );
}
