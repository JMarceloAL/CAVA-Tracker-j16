// src/screens/History/StopsTab.tsx
//
// Aba Localizações do Histórico: as paradas do dia numa linha do tempo,
// com quanto tempo o veículo ficou parado e o endereço (pedido ao
// servidor uma vez e guardado no aparelho). Tocar abre a parada: Ver no
// mapa e Ir até aqui (aba Rotas com esse ponto como destino).

import React, { useEffect, useState } from 'react';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';

import { useTheme } from '../../contexts/ThemeContext';
import { placeName, shortPlaceName } from '../../services/storage/placeNameStorage';
import { shade, soft } from '../Routes/colors';
import { EmptyText } from './components';
import { formatSpan, type StopInfo } from './dayMath';
import { formatTime } from './format';

function useAddress(latitude: number, longitude: number, enabled: boolean) {
    const [label, setLabel] = useState<string | null | undefined>(undefined);

    useEffect(() => {
        if (!enabled) return;

        let alive = true;

        placeName(latitude, longitude)
            .then(value => alive && setLabel(value))
            .catch(() => alive && setLabel(null));

        return () => {
            alive = false;
        };
    }, [latitude, longitude, enabled]);

    return label;
}

function StopRow({
    info,
    index,
    last,
    open,
    addresses,
    onToggle,
    onShowOnMap,
    onGoTo,
}: {
    info: StopInfo;
    index: number;
    last: boolean;
    open: boolean;
    addresses: boolean;
    onToggle: () => void;
    onShowOnMap: () => void;
    onGoTo: (label: string) => void;
}) {
    const { colors } = useTheme();
    const strong = shade(colors.primary);
    const { stop } = info;
    const address = useAddress(stop.latitude, stop.longitude, addresses);
    const coords = `${stop.latitude.toFixed(5)}, ${stop.longitude.toFixed(5)}`;

    const when = info.ongoing
        ? `desde ${formatTime(stop.stoppedAt)}`
        : info.endMs
            ? `${formatTime(stop.stoppedAt)} – ${formatTime(new Date(info.endMs).toISOString())}`
            : `às ${formatTime(stop.stoppedAt)}`;
    const span = info.endMs ? formatSpan(info.endMs - info.startMs) : null;
    const title = address ? shortPlaceName(address) : address === undefined && addresses ? 'Buscando o endereço…' : coords;

    return (
        <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ width: 28, alignItems: 'center' }}>
                <View
                    style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: open ? strong : soft(colors.primary, 0.18),
                    }}
                >
                    <Text style={{ fontSize: 13, fontWeight: '800', color: open ? colors.buttonText : strong }}>{index + 1}</Text>
                </View>
                {!last && <View style={{ flex: 1, width: 2, marginTop: 4, backgroundColor: colors.border }} />}
            </View>

            <TouchableOpacity
                onPress={onToggle}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={`Parada ${index + 1}, ${when}${span ? `, ${span}` : ''}, ${title}`}
                style={{
                    flex: 1,
                    minWidth: 0,
                    marginBottom: 10,
                    padding: 12,
                    gap: 4,
                    borderRadius: 14,
                    borderWidth: open ? 1.5 : 1,
                    borderColor: open ? colors.primary : colors.border,
                    backgroundColor: colors.surface,
                }}
            >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: colors.text }}>{when}</Text>
                    {span && (
                        <View style={{ borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: soft(colors.primary, 0.18) }}>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: strong }}>
                                {info.ongoing ? `parado há ${span}` : span}
                            </Text>
                        </View>
                    )}
                </View>
                <Text numberOfLines={open ? 3 : 2} style={{ fontSize: 14, color: colors.text }}>
                    {title}
                </Text>

                {open && (
                    <>
                        {address ? <Text style={{ fontSize: 12, color: colors.textMuted }}>{coords}</Text> : null}
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                            <TouchableOpacity
                                onPress={onShowOnMap}
                                style={{
                                    flex: 1,
                                    height: 44,
                                    borderRadius: 12,
                                    borderWidth: 1.5,
                                    borderColor: colors.primary,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                }}
                            >
                                <MaterialIcons name="map" size={18} color={strong} />
                                <Text style={{ fontSize: 14, fontWeight: '800', color: strong }}>Ver no mapa</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => onGoTo(address ? shortPlaceName(address) : `Parada das ${formatTime(stop.stoppedAt)}`)}
                                style={{
                                    flex: 1,
                                    height: 44,
                                    borderRadius: 12,
                                    backgroundColor: strong,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 6,
                                }}
                            >
                                <MaterialCommunityIcons name="navigation-variant" size={18} color={colors.buttonText} />
                                <Text style={{ fontSize: 14, fontWeight: '800', color: colors.buttonText }}>Ir até aqui</Text>
                            </TouchableOpacity>
                        </View>
                    </>
                )}
            </TouchableOpacity>
        </View>
    );
}

export default function StopsTab({
    stops,
    movingSince,
    addresses,
    onShowOnMap,
    onGoTo,
}: {
    stops: StopInfo[];
    /** Início da rota em andamento (null = parado ou outro dia). */
    movingSince: string | null;
    /** Buscar endereços (servidor com rotas ligadas). */
    addresses: boolean;
    onShowOnMap: (info: StopInfo) => void;
    onGoTo: (info: StopInfo, label: string) => void;
}) {
    const { colors } = useTheme();
    const [openId, setOpenId] = useState<string | null>(null);

    if (stops.length === 0) {
        return (
            <EmptyText>
                Nenhuma parada registrada neste dia.
                {movingSince ? `\nEm movimento desde ${formatTime(movingSince)}.` : ''}
            </EmptyText>
        );
    }

    return (
        <FlatList
            data={stops}
            keyExtractor={item => item.stop.id}
            contentContainerStyle={{ paddingBottom: 24 }}
            ListHeaderComponent={
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textMuted, marginBottom: 10 }}>
                    {stops.length === 1 ? '1 parada neste dia' : `${stops.length} paradas neste dia`}
                </Text>
            }
            ListFooterComponent={
                movingSince ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 38 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary }} />
                        <Text style={{ fontSize: 13, color: colors.textMuted }}>Em movimento desde {formatTime(movingSince)}</Text>
                    </View>
                ) : null
            }
            renderItem={({ item, index }) => (
                <StopRow
                    info={item}
                    index={index}
                    last={index === stops.length - 1}
                    open={openId === item.stop.id}
                    addresses={addresses}
                    onToggle={() => setOpenId(previous => (previous === item.stop.id ? null : item.stop.id))}
                    onShowOnMap={() => onShowOnMap(item)}
                    onGoTo={label => onGoTo(item, label)}
                />
            )}
        />
    );
}
