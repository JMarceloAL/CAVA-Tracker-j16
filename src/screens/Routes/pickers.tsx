// src/screens/Routes/pickers.tsx
//
// Janelas da tela Rotas:
//   - AddressSearchModal: busca de endereço (sugestões enquanto digita);
//   - MapPointModal: tocar no mapa para escolher um ponto;
//   - TrackerPickerModal: escolher um rastreador (só os com IMEI);
//   - VehicleSheet: "Traçar rota para" (tipo de veículo, com o padrão);
//   - StepsModal: passo a passo da rota.

import React, { useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Modal,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { Camera, Map, Marker } from '@maplibre/maplibre-react-native';

import { useTheme } from '../../contexts/ThemeContext';
import {
    reverseGeocode,
    searchAddress,
    type GeocodePlace,
    type RouteStep,
    type RouteVehicle,
} from '../../services/TrackerApiService';
import type { Tracker } from '../../types/Tracker';
import { getMapStyleUrl } from '../../utils/mapStyle';
import { formatMeters, maneuverIcon, VEHICLES } from '../../utils/routing';

const SEARCH_DELAY_MS = 400;

type LatLng = { latitude: number; longitude: number };

// ------------------------------------------------------------------
// CABEÇALHO DAS JANELAS
// ------------------------------------------------------------------

function ModalHeader({ title, onClose }: { title: string; onClose: () => void }) {
    const { colors } = useTheme();

    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 }}>
            <Text style={{ flex: 1, fontSize: 18, fontWeight: '700', color: colors.text }}>{title}</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar" style={{ padding: 6 }}>
                <MaterialIcons name="close" size={24} color={colors.textMuted} />
            </TouchableOpacity>
        </View>
    );
}

// ------------------------------------------------------------------
// BUSCA DE ENDEREÇO
// ------------------------------------------------------------------

export function AddressSearchModal({
    visible,
    title,
    near,
    onClose,
    onPick,
}: {
    visible: boolean;
    title: string;
    /** Sugestões mais perto deste ponto primeiro. */
    near: LatLng | null;
    onClose: () => void;
    onPick: (place: GeocodePlace) => void;
}) {
    const { colors } = useTheme();
    const [text, setText] = useState('');
    const [results, setResults] = useState<GeocodePlace[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const turn = useRef(0);

    useEffect(() => {
        if (visible) {
            setText('');
            setResults([]);
            setError(null);
        }
    }, [visible]);

    useEffect(() => {
        const query = text.trim();

        if (query.length < 3) {
            turn.current++;
            setResults([]);
            setError(null);
            setLoading(false);
            return;
        }

        const mine = ++turn.current;

        const timer = setTimeout(async () => {
            setLoading(true);

            try {
                const list = await searchAddress(query, near);

                if (mine !== turn.current) return;

                setResults(list);
                setError(list.length ? null : 'Nenhum endereço encontrado.');
            } catch (failure) {
                if (mine !== turn.current) return;

                setResults([]);
                setError(failure instanceof Error ? failure.message : 'Não foi possível buscar.');
            } finally {
                if (mine === turn.current) setLoading(false);
            }
        }, SEARCH_DELAY_MS);

        return () => clearTimeout(timer);
        // near entra só na próxima busca; não refaz a busca ao mudar.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text]);

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
                <ModalHeader title={title} onClose={onClose} />

                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        marginHorizontal: 16,
                        paddingHorizontal: 12,
                        height: 50,
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: colors.border,
                        backgroundColor: colors.input,
                    }}
                >
                    <MaterialCommunityIcons name="magnify" size={22} color={colors.textMuted} />
                    <TextInput
                        autoFocus
                        value={text}
                        onChangeText={setText}
                        placeholder="Rua, número, bairro, cidade…"
                        placeholderTextColor={colors.textMuted}
                        returnKeyType="search"
                        style={{ flex: 1, marginLeft: 8, color: colors.text, fontSize: 16 }}
                    />
                    {loading && <ActivityIndicator color={colors.primary} />}
                </View>

                <FlatList
                    data={results}
                    keyExtractor={(item, index) => `${item.coordinates.join(',')}-${index}`}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{ padding: 16 }}
                    ListEmptyComponent={
                        <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 16 }}>
                            {error ?? (text.trim().length < 3 ? 'Digite pelo menos 3 letras.' : '')}
                        </Text>
                    }
                    renderItem={({ item }) => (
                        <TouchableOpacity
                            onPress={() => onPick(item)}
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 12,
                                paddingVertical: 12,
                                borderBottomWidth: 1,
                                borderBottomColor: colors.border,
                            }}
                        >
                            <MaterialCommunityIcons name="map-marker" size={22} color={colors.primary} />
                            <Text style={{ flex: 1, color: colors.text, fontSize: 15 }}>{item.label}</Text>
                        </TouchableOpacity>
                    )}
                />
            </SafeAreaView>
        </Modal>
    );
}

// ------------------------------------------------------------------
// PONTO NO MAPA
// ------------------------------------------------------------------

export function MapPointModal({
    visible,
    title,
    center,
    onClose,
    onPick,
}: {
    visible: boolean;
    title: string;
    center: LatLng | null;
    onClose: () => void;
    onPick: (place: GeocodePlace) => void;
}) {
    const { colors, isDark } = useTheme();
    const [point, setPoint] = useState<LatLng | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (visible) {
            setPoint(null);
            setBusy(false);
        }
    }, [visible]);

    const start: [number, number] = center ? [center.longitude, center.latitude] : [-47.8825, -15.7942];

    function handlePress(event: any) {
        const lngLat = event?.nativeEvent?.lngLat;

        if (Array.isArray(lngLat) && lngLat.length === 2) {
            setPoint({ longitude: Number(lngLat[0]), latitude: Number(lngLat[1]) });
        }
    }

    async function confirm() {
        if (!point) return;

        setBusy(true);

        const coordinates: [number, number] = [Number(point.longitude.toFixed(6)), Number(point.latitude.toFixed(6))];
        let label = `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;

        try {
            const found = await reverseGeocode(point.latitude, point.longitude);

            if (found?.label) label = found.label;
        } catch {
            // Sem endereço: fica a coordenada.
        }

        setBusy(false);
        onPick({ label, coordinates });
    }

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
                <ModalHeader title={title} onClose={onClose} />

                <View style={{ flex: 1 }}>
                    {visible && (
                        <Map
                            style={{ flex: 1 }}
                            mapStyle={getMapStyleUrl(isDark)}
                            androidView="texture"
                            compass={false}
                            onPress={handlePress}
                        >
                            <Camera initialViewState={{ center: start, zoom: 14 }} />

                            {point && (
                                <Marker id="rota-ponto-escolhido" lngLat={[point.longitude, point.latitude]}>
                                    <MaterialCommunityIcons name="map-marker" size={40} color={colors.primary} />
                                </Marker>
                            )}
                        </Map>
                    )}

                    <View
                        pointerEvents="none"
                        style={{
                            position: 'absolute',
                            top: 10,
                            left: 10,
                            right: 10,
                            padding: 8,
                            borderRadius: 10,
                            backgroundColor: 'rgba(0,0,0,0.6)',
                        }}
                    >
                        <Text style={{ color: '#FFF', fontSize: 12, textAlign: 'center' }}>
                            Toque no mapa para escolher o ponto
                        </Text>
                    </View>
                </View>

                <View style={{ padding: 16 }}>
                    <TouchableOpacity
                        onPress={() => void confirm()}
                        disabled={!point || busy}
                        style={{
                            height: 50,
                            borderRadius: 14,
                            backgroundColor: point ? colors.primary : colors.border,
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        {busy ? (
                            <ActivityIndicator color="#FFF" />
                        ) : (
                            <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 16 }}>Usar este ponto</Text>
                        )}
                    </TouchableOpacity>
                </View>
            </SafeAreaView>
        </Modal>
    );
}

// ------------------------------------------------------------------
// RASTREADOR
// ------------------------------------------------------------------

export function TrackerPickerModal({
    visible,
    title,
    trackers,
    selectedId,
    onClose,
    onPick,
}: {
    visible: boolean;
    title: string;
    trackers: Tracker[];
    selectedId: string | null;
    onClose: () => void;
    onPick: (tracker: Tracker) => void;
}) {
    const { colors } = useTheme();
    const withImei = trackers.filter(t => t.imei);

    return (
        <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
            <View style={{ flex: 1, backgroundColor: 'rgba(15,20,12,0.45)', justifyContent: 'flex-end' }}>
                <View
                    style={{
                        backgroundColor: colors.surface,
                        borderTopLeftRadius: 22,
                        borderTopRightRadius: 22,
                        paddingBottom: 24,
                        maxHeight: '75%',
                    }}
                >
                    <ModalHeader title={title} onClose={onClose} />

                    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 8 }}>
                        {withImei.length === 0 && (
                            <Text style={{ color: colors.textMuted }}>
                                Nenhum rastreador com IMEI. A rota usa a posição do rastreador no servidor.
                            </Text>
                        )}

                        {withImei.map(tracker => {
                            const active = tracker.id === selectedId;

                            return (
                                <TouchableOpacity
                                    key={tracker.id}
                                    onPress={() => onPick(tracker)}
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        gap: 12,
                                        minHeight: 56,
                                        paddingHorizontal: 12,
                                        borderRadius: 14,
                                        borderWidth: 1,
                                        borderColor: active ? colors.primary : colors.border,
                                        backgroundColor: active ? colors.surfaceAlt : colors.surface,
                                    }}
                                >
                                    <MaterialCommunityIcons name="crosshairs-gps" size={22} color={colors.primary} />
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>{tracker.name}</Text>
                                        <Text style={{ color: colors.textMuted, fontSize: 12 }}>IMEI {tracker.imei}</Text>
                                    </View>
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </View>
            </View>
        </Modal>
    );
}

// ------------------------------------------------------------------
// TIPO DE VEÍCULO
// ------------------------------------------------------------------

export function VehicleSheet({
    visible,
    current,
    trackerDefault,
    trackerName,
    onClose,
    onPick,
}: {
    visible: boolean;
    current: RouteVehicle;
    /** Padrão do rastreador da rota (null = sem rastreador na rota). */
    trackerDefault: RouteVehicle | null;
    trackerName: string | null;
    onClose: () => void;
    onPick: (vehicle: RouteVehicle) => void;
}) {
    const { colors } = useTheme();

    return (
        <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
            <TouchableOpacity
                activeOpacity={1}
                onPress={onClose}
                style={{ flex: 1, backgroundColor: 'rgba(15,20,12,0.45)', justifyContent: 'flex-end' }}
            >
                <TouchableOpacity
                    activeOpacity={1}
                    style={{
                        backgroundColor: colors.surface,
                        borderTopLeftRadius: 22,
                        borderTopRightRadius: 22,
                        paddingHorizontal: 16,
                        paddingTop: 8,
                        paddingBottom: 24,
                        gap: 8,
                    }}
                >
                    <View style={{ alignItems: 'center' }}>
                        <View style={{ width: 42, height: 5, borderRadius: 3, backgroundColor: colors.border }} />
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', paddingBottom: 4 }}>
                        <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.text }}>Traçar rota para</Text>
                            <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                {trackerName
                                    ? `Veio marcado o padrão de ${trackerName}. A troca vale só para esta rota.`
                                    : 'A troca vale só para esta rota.'}
                            </Text>
                        </View>
                        <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar" style={{ padding: 8 }}>
                            <MaterialIcons name="close" size={22} color={colors.textMuted} />
                        </TouchableOpacity>
                    </View>

                    {VEHICLES.map(vehicle => {
                        const active = vehicle.id === current;

                        return (
                            <TouchableOpacity
                                key={vehicle.id}
                                onPress={() => onPick(vehicle.id)}
                                accessibilityState={{ selected: active }}
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 12,
                                    minHeight: 56,
                                    paddingHorizontal: 12,
                                    borderRadius: 14,
                                    borderWidth: 1,
                                    borderColor: active ? colors.primary : colors.border,
                                    backgroundColor: active ? colors.surfaceAlt : colors.surface,
                                }}
                            >
                                <View
                                    style={{
                                        width: 36,
                                        height: 36,
                                        borderRadius: 10,
                                        backgroundColor: colors.surfaceAlt,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}
                                >
                                    <MaterialCommunityIcons name={vehicle.icon} size={20} color={colors.primary} />
                                </View>
                                <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>{vehicle.name}</Text>
                                    <Text style={{ fontSize: 12, color: colors.textMuted }}>{vehicle.help}</Text>
                                </View>
                                {vehicle.id === trackerDefault && (
                                    <View
                                        style={{
                                            paddingHorizontal: 8,
                                            paddingVertical: 3,
                                            borderRadius: 10,
                                            borderWidth: 1,
                                            borderColor: colors.border,
                                            backgroundColor: colors.surface,
                                        }}
                                    >
                                        <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primary }}>Padrão</Text>
                                    </View>
                                )}
                            </TouchableOpacity>
                        );
                    })}

                    <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 4 }}>
                        Para mudar o padrão, edite o rastreador na tela Início.
                    </Text>
                </TouchableOpacity>
            </TouchableOpacity>
        </Modal>
    );
}

// ------------------------------------------------------------------
// PASSO A PASSO
// ------------------------------------------------------------------

export function StepsModal({
    visible,
    steps,
    onClose,
}: {
    visible: boolean;
    steps: RouteStep[];
    onClose: () => void;
}) {
    const { colors } = useTheme();

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
                <ModalHeader title={`Passos (${steps.length})`} onClose={onClose} />

                <FlatList
                    data={steps}
                    keyExtractor={(_, index) => String(index)}
                    contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
                    renderItem={({ item }) => (
                        <View
                            style={{
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 12,
                                paddingVertical: 12,
                                borderBottomWidth: 1,
                                borderBottomColor: colors.border,
                            }}
                        >
                            <View
                                style={{
                                    width: 36,
                                    height: 36,
                                    borderRadius: 10,
                                    backgroundColor: colors.surfaceAlt,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                }}
                            >
                                <MaterialCommunityIcons name={maneuverIcon(item.maneuver)} size={20} color={colors.primary} />
                            </View>
                            <Text style={{ flex: 1, color: colors.text, fontSize: 15 }}>{item.instruction}</Text>
                            {item.distanceM > 0 && (
                                <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: '700' }}>
                                    {formatMeters(item.distanceM)}
                                </Text>
                            )}
                        </View>
                    )}
                />
            </SafeAreaView>
        </Modal>
    );
}
