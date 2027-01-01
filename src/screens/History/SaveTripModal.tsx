// src/screens/History/SaveTripModal.tsx
//
// "Salvar rota" de uma viagem do Histórico: desenho do caminho, números
// da viagem, nome (sugerido pelos endereços de saída e chegada), veículo
// para refazer, e Salvar / Salvar e refazer agora. O servidor guarda o
// caminho que o rastreador fez (POST saved-routes com fromRouteId).

import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Modal,
    Platform,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { useTheme } from '../../contexts/ThemeContext';
import RoutePreview from '../../components/RoutePreview';
import {
    fetchHistoryRoute,
    saveHistoryRoute,
    type ApiRouteSummary,
    type LngLat,
    type RouteVehicle,
    type SavedRoute,
} from '../../services/TrackerApiService';
import { getCachedRoute } from '../../services/storage/DayHistoryStorage';
import { placeName, shortPlaceName } from '../../services/storage/placeNameStorage';
import { VEHICLES } from '../../utils/routing';
import { ME_BLUE, shade, soft } from '../Routes/colors';
import { formatSpan } from './dayMath';
import { formatTime } from './format';
import { formatKm, tripSpanMs } from './TripsTab';

const NAME_MAX = 60;

/** Primeira parte do endereço (rua ou lugar), para o nome sugerido. */
function placeTitle(label: string | null): string | null {
    const first = label?.split(',')[0]?.trim();

    return first || null;
}

export default function SaveTripModal({
    visible,
    trackerId,
    imei,
    trip,
    defaultVehicle,
    onClose,
    onSaved,
}: {
    visible: boolean;
    trackerId: string;
    imei: string;
    trip: ApiRouteSummary | null;
    defaultVehicle: RouteVehicle;
    onClose: () => void;
    onSaved: (saved: SavedRoute, redoNow: boolean) => void;
}) {
    const { colors } = useTheme();
    const strong = shade(colors.primary);

    const [line, setLine] = useState<LngLat[]>([]);
    const [lineLoading, setLineLoading] = useState(false);
    const [startLabel, setStartLabel] = useState<string | null>(null);
    const [endLabel, setEndLabel] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [vehicle, setVehicle] = useState<RouteVehicle>(defaultVehicle);
    const [busy, setBusy] = useState<'save' | 'redo' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const typed = useRef(false);
    const [previewWidth, setPreviewWidth] = useState(0);

    // Ao abrir: pontos da viagem (desenho) e endereços (nome sugerido).
    useEffect(() => {
        if (!visible || !trip) return;

        let alive = true;

        typed.current = false;
        setName(`Rota de ${formatTime(trip.startedAt)}`);
        setVehicle(defaultVehicle);
        setError(null);
        setBusy(null);
        setLine([]);
        setStartLabel(null);
        setEndLabel(null);
        setLineLoading(true);

        (async () => {
            let points: { latitude: number; longitude: number }[] = [];

            try {
                points = (await fetchHistoryRoute(imei, trip.id)).points;
            } catch {
                points = (await getCachedRoute(trackerId, trip.id))?.points ?? [];
            }

            if (!alive) return;

            setLine(points.map(p => [p.longitude, p.latitude] as LngLat));
            setLineLoading(false);

            const first = trip.startLocation ?? points[0] ?? null;
            const last = trip.endLocation ?? points[points.length - 1] ?? null;

            const [a, b] = await Promise.all([
                first ? placeName(first.latitude, first.longitude) : Promise.resolve(null),
                last ? placeName(last.latitude, last.longitude) : Promise.resolve(null),
            ]);

            if (!alive) return;

            setStartLabel(a);
            setEndLabel(b);

            const from = placeTitle(a);
            const to = placeTitle(b);

            if (!typed.current && from && to && from !== to) {
                setName(`${from} → ${to}`.slice(0, NAME_MAX));
            }
        })();

        return () => {
            alive = false;
        };
        // defaultVehicle só vale na abertura.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible, trip?.id, imei, trackerId]);

    async function save(redoNow: boolean) {
        const clean = name.replace(/\s+/g, ' ').trim();

        if (!trip || busy) return;

        if (!clean) {
            setError('Dê um nome para a rota.');
            return;
        }

        setBusy(redoNow ? 'redo' : 'save');
        setError(null);

        try {
            const saved = await saveHistoryRoute(imei, {
                routeId: trip.id,
                name: clean,
                vehicle,
                startLabel: startLabel ?? undefined,
                endLabel: endLabel ?? undefined,
            });

            onSaved(saved, redoNow);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a rota.');
        } finally {
            setBusy(null);
        }
    }

    function place(color: string, caption: string, label: string | null) {
        return (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>{caption}</Text>
                    <Text numberOfLines={2} style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>
                        {label ? shortPlaceName(label) : 'Buscando o endereço…'}
                    </Text>
                </View>
            </View>
        );
    }

    function stat(caption: string, value: string) {
        return (
            <View style={{ flex: 1, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: colors.surfaceAlt }}>
                <Text style={{ fontSize: 12, color: colors.textMuted }}>{caption}</Text>
                <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
                    {value}
                </Text>
            </View>
        );
    }

    return (
        <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
                <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}>
                    <TouchableOpacity style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Fechar" />
                    <View
                        style={{
                            maxHeight: '92%',
                            backgroundColor: colors.surface,
                            borderTopLeftRadius: 20,
                            borderTopRightRadius: 20,
                        }}
                    >
                        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 8, gap: 12, paddingBottom: 28 }}>
                            <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: colors.border, alignSelf: 'center' }} />
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                <Text style={{ flex: 1, fontSize: 20, fontWeight: '800', color: colors.text }}>Salvar rota</Text>
                                <TouchableOpacity
                                    onPress={onClose}
                                    accessibilityLabel="Fechar"
                                    style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                                >
                                    <MaterialIcons name="close" size={24} color={colors.textMuted} />
                                </TouchableOpacity>
                            </View>

                            <View
                                onLayout={event => setPreviewWidth(Math.round(event.nativeEvent.layout.width))}
                                style={{ height: 130, borderRadius: 14, overflow: 'hidden', backgroundColor: soft(colors.primary, 0.1) }}
                            >
                                {lineLoading ? (
                                    <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />
                                ) : line.length >= 2 && previewWidth > 0 ? (
                                    <RoutePreview points={line} width={previewWidth} height={130} padding={16} strokeWidth={4} color={strong} />
                                ) : (
                                    <Text style={{ margin: 14, fontSize: 13, color: colors.textMuted }}>
                                        Não foi possível desenhar o caminho agora; ele é salvo mesmo assim.
                                    </Text>
                                )}
                                {trip && (
                                    <View
                                        style={{
                                            position: 'absolute',
                                            left: 10,
                                            top: 10,
                                            borderRadius: 8,
                                            paddingHorizontal: 8,
                                            paddingVertical: 3,
                                            backgroundColor: colors.surface,
                                        }}
                                    >
                                        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted }}>
                                            {new Date(trip.startedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ·{' '}
                                            {formatTime(trip.startedAt)}
                                        </Text>
                                    </View>
                                )}
                            </View>

                            {trip && (
                                <View style={{ flexDirection: 'row', gap: 8 }}>
                                    {stat('Distância', formatKm(trip.distanceKm))}
                                    {stat('Levou', formatSpan(tripSpanMs(trip)))}
                                    {stat('Máx.', `${Math.round(trip.maxSpeed || 0)} km/h`)}
                                </View>
                            )}

                            <View style={{ gap: 6 }}>
                                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textMuted }}>Nome da rota</Text>
                                <TextInput
                                    value={name}
                                    onChangeText={text => {
                                        typed.current = true;
                                        setName(text);
                                    }}
                                    maxLength={NAME_MAX}
                                    accessibilityLabel="Nome da rota"
                                    placeholder="Ex.: Casa → Fazenda"
                                    placeholderTextColor={colors.textMuted}
                                    style={{
                                        height: 50,
                                        borderRadius: 12,
                                        borderWidth: 1.5,
                                        borderColor: colors.primary,
                                        backgroundColor: colors.input,
                                        paddingHorizontal: 14,
                                        fontSize: 16,
                                        fontWeight: '700',
                                        color: colors.text,
                                    }}
                                />
                                <Text style={{ fontSize: 12, color: colors.textMuted }}>Sugerido pelos endereços de saída e chegada.</Text>
                            </View>

                            <View style={{ borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 8 }}>
                                {place(ME_BLUE, 'Saída', startLabel)}
                                <View style={{ width: 2, height: 8, marginLeft: 5, backgroundColor: colors.border }} />
                                {place(strong, 'Chegada', endLabel)}
                            </View>

                            <View style={{ gap: 6 }}>
                                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textMuted }}>Veículo para refazer</Text>
                                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                                    {VEHICLES.map(item => {
                                        const on = item.id === vehicle;

                                        return (
                                            <TouchableOpacity
                                                key={item.id}
                                                onPress={() => setVehicle(item.id)}
                                                accessibilityRole="button"
                                                accessibilityState={{ selected: on }}
                                                style={{
                                                    height: 40,
                                                    paddingHorizontal: 14,
                                                    borderRadius: 20,
                                                    justifyContent: 'center',
                                                    borderWidth: on ? 1.5 : 1,
                                                    borderColor: on ? colors.primary : colors.border,
                                                    backgroundColor: on ? soft(colors.primary, 0.16) : colors.surface,
                                                }}
                                            >
                                                <Text style={{ fontSize: 14, fontWeight: on ? '800' : '600', color: on ? strong : colors.text }}>
                                                    {item.name}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                            </View>

                            <View style={{ flexDirection: 'row', gap: 10, borderRadius: 12, padding: 12, backgroundColor: colors.surfaceAlt }}>
                                <MaterialIcons name="info-outline" size={18} color={strong} />
                                <Text style={{ flex: 1, fontSize: 13, lineHeight: 18, color: colors.text }}>
                                    Ao refazer, o app guia pelo <Text style={{ fontWeight: '800' }}>mesmo caminho</Text> que o rastreador
                                    fez. A rota fica em Rotas › Para onde? › Rotas salvas.
                                </Text>
                            </View>

                            {error && <Text style={{ fontSize: 13, fontWeight: '700', color: '#C62828' }}>{error}</Text>}

                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <TouchableOpacity
                                    onPress={() => void save(false)}
                                    disabled={busy !== null}
                                    style={{
                                        flex: 1,
                                        height: 50,
                                        borderRadius: 14,
                                        borderWidth: 1.5,
                                        borderColor: colors.primary,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}
                                >
                                    {busy === 'save' ? (
                                        <ActivityIndicator color={strong} />
                                    ) : (
                                        <Text style={{ fontSize: 15, fontWeight: '800', color: strong }}>Salvar</Text>
                                    )}
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => void save(true)}
                                    disabled={busy !== null}
                                    style={{
                                        flex: 1.4,
                                        height: 50,
                                        borderRadius: 14,
                                        backgroundColor: strong,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}
                                >
                                    {busy === 'redo' ? (
                                        <ActivityIndicator color={colors.buttonText} />
                                    ) : (
                                        <Text style={{ fontSize: 15, fontWeight: '800', color: colors.buttonText }}>Salvar e refazer agora</Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </ScrollView>
                    </View>
                </View>
            </KeyboardAvoidingView>
        </Modal>
    );
}
