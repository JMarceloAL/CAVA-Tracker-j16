// src/screens/History/SummaryTab.tsx
//
// Aba Resumo do Histórico: números do dia (distância, velocidade máxima,
// tempo em movimento, primeira e última posição), a linha do dia
// (andando / parado / alertas, 0h–24h), o desenho do trajeto com "Ver
// trajeto no mapa" e atalhos para as outras abas.

import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { useTheme } from '../../contexts/ThemeContext';
import RoutePreview from '../../components/RoutePreview';
import type { ApiDayHistory, ApiDayPosition } from '../../services/TrackerApiService';
import { summarizeDay } from '../../utils/dayTrack';
import { shade, soft } from '../Routes/colors';
import { EmptyText, type HistoryTabKey } from './components';
import { dayTimeline, formatSpan, movingMs } from './dayMath';
import { formatTime } from './format';

const ALERT_MARK = '#E67E22';

export default function SummaryTab({
    dayKey,
    day,
    positions,
    positionsLoading,
    positionsError,
    onShowDayOnMap,
    onGoTab,
}: {
    dayKey: string;
    day: ApiDayHistory | null;
    positions: ApiDayPosition[];
    positionsLoading: boolean;
    positionsError: string | null;
    onShowDayOnMap: () => void;
    onGoTab: (key: HistoryTabKey) => void;
}) {
    const { colors } = useTheme();
    const strong = shade(colors.primary);
    const [mapWidth, setMapWidth] = useState(0);

    const routes = day?.routes ?? [];
    const events = day?.events ?? [];
    const stopsCount = day?.locations.length ?? 0;
    const summary = summarizeDay(positions);
    const timeline = dayTimeline(dayKey, routes, events);

    if (positionsLoading && positions.length === 0 && routes.length === 0) {
        return <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />;
    }

    if (summary.total === 0 && routes.length === 0) {
        return <EmptyText>{positionsError ?? 'Nenhuma posição registrada neste dia.'}</EmptyText>;
    }

    const distanceKm = summary.total > 1 ? summary.distanceKm : routes.reduce((s, r) => s + (Number(r.distanceKm) || 0), 0);
    const maxSpeed = Math.max(summary.maxSpeed, ...routes.map(r => Number(r.maxSpeed) || 0));
    const moving = movingMs(routes);
    const card = { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface } as const;

    function stat(value: string, label: string) {
        return (
            <View style={[card, { flex: 1, minWidth: 0, paddingVertical: 10, paddingHorizontal: 12 }]}>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>
                    {value}
                </Text>
                <Text numberOfLines={2} style={{ fontSize: 12, color: colors.textMuted }}>
                    {label}
                </Text>
            </View>
        );
    }

    function shortcut(label: string, tab: HistoryTabKey) {
        return (
            <TouchableOpacity
                onPress={() => onGoTab(tab)}
                style={[card, { flex: 1, height: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 }]}
            >
                <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>{label}</Text>
                <MaterialIcons name="chevron-right" size={18} color={strong} />
            </TouchableOpacity>
        );
    }

    function legend(color: string, label: string, thin = false) {
        return (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <View style={{ width: thin ? 3 : 10, height: 10, borderRadius: thin ? 0 : 2, backgroundColor: color }} />
                <Text style={{ fontSize: 11, color: colors.textMuted }}>{label}</Text>
            </View>
        );
    }

    const track = positions.map(p => [p.longitude, p.latitude] as [number, number]);

    return (
        <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
                {stat(`${distanceKm.toFixed(1).replace('.', ',')} km`, 'percorridos')}
                {stat(`${Math.round(maxSpeed)} km/h`, 'velocidade máx.')}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
                {stat(routes.length ? formatSpan(moving) : '—', 'em movimento')}
                {stat(
                    summary.firstAt ? `${formatTime(summary.firstAt)}–${formatTime(summary.lastAt)}` : '—',
                    'primeira e última posição'
                )}
            </View>

            <View style={[card, { padding: 12, gap: 8 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Text style={{ flex: 1, fontSize: 14, fontWeight: '800', color: colors.text }}>Linha do dia</Text>
                    {legend(colors.primary, 'andando')}
                    {legend(colors.border, 'parado')}
                    {events.length > 0 && legend(ALERT_MARK, 'alerta', true)}
                </View>
                <View
                    accessibilityLabel={`${routes.length} viagens e ${events.length} alertas ao longo do dia`}
                    style={{ height: 14, borderRadius: 4, backgroundColor: colors.border, overflow: 'visible' }}
                >
                    {timeline.moving.map((piece, index) => (
                        <View
                            key={`m${index}`}
                            style={{
                                position: 'absolute',
                                top: 0,
                                bottom: 0,
                                left: `${piece.from * 100}%`,
                                width: `${Math.max((piece.to - piece.from) * 100, 0.8)}%`,
                                borderRadius: 3,
                                backgroundColor: colors.primary,
                            }}
                        />
                    ))}
                    {timeline.alerts.map((at, index) => (
                        <View
                            key={`a${index}`}
                            style={{ position: 'absolute', top: -4, bottom: -4, width: 2, left: `${at * 100}%`, backgroundColor: ALERT_MARK }}
                        />
                    ))}
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    {['0h', '6h', '12h', '18h', '24h'].map(label => (
                        <Text key={label} style={{ fontSize: 11, color: colors.textMuted }}>
                            {label}
                        </Text>
                    ))}
                </View>
            </View>

            <View
                onLayout={event => setMapWidth(Math.round(event.nativeEvent.layout.width))}
                style={[card, { height: 160, overflow: 'hidden', backgroundColor: soft(colors.primary, 0.1) }]}
            >
                {positionsLoading ? (
                    <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />
                ) : track.length >= 2 && mapWidth > 0 ? (
                    <RoutePreview points={track} width={mapWidth - 2} height={158} padding={18} strokeWidth={4} color={strong} />
                ) : (
                    <Text style={{ margin: 16, fontSize: 13, color: colors.textMuted }}>
                        {positionsError ?? 'Poucas posições para desenhar o trajeto.'}
                    </Text>
                )}
                <TouchableOpacity
                    onPress={onShowDayOnMap}
                    disabled={positions.length < 2}
                    style={{
                        position: 'absolute',
                        right: 10,
                        bottom: 10,
                        height: 44,
                        paddingHorizontal: 14,
                        borderRadius: 12,
                        backgroundColor: strong,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        opacity: positions.length < 2 ? 0.5 : 1,
                    }}
                >
                    <MaterialIcons name="map" size={18} color={colors.buttonText} />
                    <Text style={{ fontSize: 14, fontWeight: '800', color: colors.buttonText }}>Ver trajeto no mapa</Text>
                </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
                {shortcut(routes.length === 1 ? '1 rota' : `${routes.length} rotas`, 'routes')}
                {shortcut(stopsCount === 1 ? '1 parada' : `${stopsCount} paradas`, 'locations')}
                {shortcut(events.length === 1 ? '1 alerta' : `${events.length} alertas`, 'alerts')}
            </View>

            {summary.total > 0 && (
                <Text style={{ fontSize: 12, lineHeight: 17, color: colors.textMuted }}>
                    {summary.total} posições
                    {summary.late > 0 ? ` · ${summary.late} chegaram atrasadas (sem sinal na hora) e preenchem o trajeto` : ''}.
                </Text>
            )}
        </ScrollView>
    );
}
