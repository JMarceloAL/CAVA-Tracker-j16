// src/screens/Routes/pickers.tsx
//
// Janelas da tela Rotas (a busca, os rastreadores e as rotas salvas
// ficam em DestinationModal; o veículo, no painel da tela):
//   - MapPointModal: tocar no mapa para escolher um ponto;
//   - StepsModal: passo a passo da rota;
//   - SaveRouteModal: nome da rota salva e em qual rastreador guardar.

import React, { useEffect, useState } from 'react';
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
    type GeocodePlace,
    type RouteStep,
} from '../../services/TrackerApiService';
import type { Tracker } from '../../types/Tracker';
import { getMapStyleUrl } from '../../utils/mapStyle';
import { formatMeters, maneuverIcon } from '../../utils/routing';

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

// ------------------------------------------------------------------
// SALVAR ROTA
// ------------------------------------------------------------------

export function SaveRouteModal({
    visible,
    defaultName,
    trackers,
    defaultTrackerId,
    onClose,
    onSave,
}: {
    visible: boolean;
    defaultName: string;
    /** Rastreadores com IMEI (a rota fica guardada num deles, no servidor). */
    trackers: Tracker[];
    defaultTrackerId: string | null;
    onClose: () => void;
    /** Rejeita com a mensagem do servidor. */
    onSave: (name: string, tracker: Tracker) => Promise<void>;
}) {
    const { colors } = useTheme();
    const [name, setName] = useState('');
    const [trackerId, setTrackerId] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (visible) {
            setName(defaultName.slice(0, 60));
            setTrackerId(defaultTrackerId ?? trackers[0]?.id ?? null);
            setBusy(false);
            setError(null);
        }
        // Só ao abrir.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible]);

    const tracker = trackers.find(t => t.id === trackerId) ?? null;
    const canSave = name.trim().length > 0 && !!tracker && !busy;

    async function save() {
        if (!tracker || !name.trim()) return;

        setBusy(true);
        setError(null);

        try {
            await onSave(name.trim(), tracker);
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Não foi possível salvar.');
            setBusy(false);
        }
    }

    return (
        <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
            <View style={{ flex: 1, backgroundColor: 'rgba(15,20,12,0.45)', justifyContent: 'flex-end' }}>
                <View
                    style={{
                        backgroundColor: colors.surface,
                        borderTopLeftRadius: 22,
                        borderTopRightRadius: 22,
                        paddingHorizontal: 16,
                        paddingBottom: 24,
                        gap: 10,
                    }}
                >
                    <View style={{ marginHorizontal: -16 }}>
                        <ModalHeader title="Salvar rota" onClose={onClose} />
                    </View>

                    <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textMuted }}>Nome</Text>
                    <TextInput
                        value={name}
                        onChangeText={setName}
                        maxLength={60}
                        placeholder="Ex.: Casa → Fazenda"
                        placeholderTextColor={colors.textMuted}
                        style={{
                            height: 50,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: colors.border,
                            backgroundColor: colors.input,
                            paddingHorizontal: 14,
                            color: colors.text,
                            fontSize: 16,
                        }}
                    />

                    {trackers.length === 0 ? (
                        <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                            As rotas salvas ficam num rastreador do servidor. Cadastre um rastreador com IMEI na tela Início.
                        </Text>
                    ) : (
                        <>
                            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textMuted }}>Guardar em</Text>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                                {trackers.map(item => {
                                    const on = item.id === trackerId;

                                    return (
                                        <TouchableOpacity
                                            key={item.id}
                                            onPress={() => setTrackerId(item.id)}
                                            accessibilityState={{ selected: on }}
                                            style={{
                                                height: 38,
                                                paddingHorizontal: 14,
                                                borderRadius: 19,
                                                borderWidth: 1,
                                                borderColor: on ? colors.primary : colors.border,
                                                backgroundColor: on ? colors.surfaceAlt : colors.surface,
                                                justifyContent: 'center',
                                            }}
                                        >
                                            <Text style={{ fontWeight: '700', color: on ? colors.primary : colors.text }}>{item.name}</Text>
                                        </TouchableOpacity>
                                    );
                                })}
                            </ScrollView>
                        </>
                    )}

                    {error && <Text style={{ color: '#C62828', fontSize: 13 }}>{error}</Text>}

                    <TouchableOpacity
                        onPress={() => void save()}
                        disabled={!canSave}
                        style={{
                            height: 50,
                            borderRadius: 14,
                            backgroundColor: canSave ? colors.primary : colors.border,
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginTop: 4,
                        }}
                    >
                        {busy ? (
                            <ActivityIndicator color="#FFF" />
                        ) : (
                            <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 16 }}>Salvar</Text>
                        )}
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}
