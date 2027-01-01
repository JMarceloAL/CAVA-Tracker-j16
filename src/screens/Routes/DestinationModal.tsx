// src/screens/Routes/DestinationModal.tsx
//
// "Para onde?" / "De onde sair?" da tela Rotas: uma tela só para escolher
// o ponto, em vez de chips.
//   - busca de endereço (sugestões enquanto digita, perto de mim primeiro);
//   - atalhos: Minha posição e Marcar no mapa;
//   - seus rastreadores (online/offline e a distância até mim);
//   - endereços recentes (guardados no aparelho);
//   - rotas salvas no servidor (só em PARA), de todos os rastreadores.

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Modal,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';

import { useTheme } from '../../contexts/ThemeContext';
import {
    deleteSavedRoute,
    fetchAllTrackers,
    fetchSavedRoutes,
    normalizeImei,
    searchAddress,
    type ApiTracker,
    type GeocodePlace,
    type SavedRoute,
} from '../../services/TrackerApiService';
import {
    addRecentPlace,
    getRecentPlaces,
    removeRecentPlace,
} from '../../services/storage/recentPlacesStorage';
import type { Tracker } from '../../types/Tracker';
import { distanceM } from '../../utils/navigation';
import { formatMeters, vehicleInfo } from '../../utils/routing';
import { shade, soft } from './colors';
import type { Field, LatLng, Side } from './types';

const SEARCH_DELAY_MS = 400;
/** Quantos rastreadores consultar para a lista de rotas salvas. */
const MAX_SAVED_TRACKERS = 8;

type SavedItem = SavedRoute & { imei: string; trackerName: string };

export default function DestinationModal({
    visible,
    side,
    me,
    trackers,
    current,
    onClose,
    onPick,
    onMarkOnMap,
}: {
    visible: boolean;
    side: Side;
    /** Minha posição (para "perto de mim" e as distâncias). */
    me: LatLng | null;
    trackers: Tracker[];
    current: Field;
    onClose: () => void;
    onPick: (field: Field) => void;
    onMarkOnMap: () => void;
}) {
    const { colors } = useTheme();

    const [text, setText] = useState('');
    const [results, setResults] = useState<GeocodePlace[]>([]);
    const [searching, setSearching] = useState(false);
    const [searchError, setSearchError] = useState<string | null>(null);
    const turn = useRef(0);

    const [live, setLive] = useState<Record<string, ApiTracker>>({});
    const [recent, setRecent] = useState<GeocodePlace[]>([]);
    const [saved, setSaved] = useState<SavedItem[] | 'loading' | null>(null);

    const withImei = trackers.filter(t => t.imei);
    const imeiKey = withImei.map(t => `${t.id}:${t.imei}`).join('|');

    // ---------------- ao abrir ----------------

    const loadSaved = useCallback(async () => {
        const list = withImei.slice(0, MAX_SAVED_TRACKERS);

        if (list.length === 0) {
            setSaved([]);
            return;
        }

        setSaved(previous => (Array.isArray(previous) ? previous : 'loading'));

        const answers = await Promise.all(
            list.map(async tracker => {
                try {
                    const data = await fetchSavedRoutes(tracker.imei!);

                    return (data?.routes ?? []).map(r => ({ ...r, imei: tracker.imei!, trackerName: tracker.name }));
                } catch {
                    return [];
                }
            })
        );

        setSaved(
            answers.flat().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        );
        // imeiKey resume a lista.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [imeiKey]);

    useEffect(() => {
        if (!visible) return;

        setText('');
        setResults([]);
        setSearchError(null);

        getRecentPlaces().then(setRecent).catch(() => undefined);

        fetchAllTrackers()
            .then(list => {
                const map: Record<string, ApiTracker> = {};

                for (const item of list) map[normalizeImei(item.imei)] = item;

                setLive(map);
            })
            .catch(() => undefined);

        if (side === 'destination') void loadSaved();
    }, [visible, side, loadSaved]);

    // ---------------- busca ----------------

    useEffect(() => {
        const query = text.trim();

        if (query.length < 3) {
            turn.current++;
            setResults([]);
            setSearchError(null);
            setSearching(false);
            return;
        }

        const mine = ++turn.current;

        const timer = setTimeout(async () => {
            setSearching(true);

            try {
                const list = await searchAddress(query, me);

                if (mine !== turn.current) return;

                setResults(list);
                setSearchError(list.length ? null : 'Nenhum endereço encontrado.');
            } catch (failure) {
                if (mine !== turn.current) return;

                setResults([]);
                setSearchError(failure instanceof Error ? failure.message : 'Não foi possível buscar.');
            } finally {
                if (mine === turn.current) setSearching(false);
            }
        }, SEARCH_DELAY_MS);

        return () => clearTimeout(timer);
        // me entra só na próxima busca.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text]);

    function pickPlace(place: GeocodePlace) {
        void addRecentPlace(place);
        onPick({ kind: 'address', place });
    }

    function confirmDelete(item: SavedItem) {
        Alert.alert('Excluir rota salva?', `"${item.name}" sai da lista de ${item.trackerName}.`, [
            { text: 'Cancelar', style: 'cancel' },
            {
                text: 'Excluir',
                style: 'destructive',
                onPress: async () => {
                    try {
                        await deleteSavedRoute(item.imei, item.id);
                        setSaved(previous =>
                            Array.isArray(previous) ? previous.filter(r => !(r.id === item.id && r.imei === item.imei)) : previous
                        );
                    } catch (failure) {
                        Alert.alert('Não foi possível excluir', failure instanceof Error ? failure.message : 'Tente de novo.');
                    }
                },
            },
        ]);
    }

    // ---------------- desenho ----------------

    const searchingNow = text.trim().length >= 3;
    const meLngLat = me ? ([me.longitude, me.latitude] as [number, number]) : null;

    function sectionTitle(title: string) {
        return (
            <Text style={{ fontSize: 12, fontWeight: '800', letterSpacing: 0.6, color: colors.textMuted, marginTop: 18, marginBottom: 6 }}>
                {title}
            </Text>
        );
    }

    function row({
        icon,
        iconColor,
        iconBg,
        title,
        sub,
        right,
        selected,
        onPress,
        onLongPress,
        label,
    }: {
        icon: React.ReactNode;
        iconColor?: string;
        iconBg?: string;
        title: string;
        sub?: string | null;
        right?: React.ReactNode;
        selected?: boolean;
        onPress: () => void;
        onLongPress?: () => void;
        label?: string;
    }) {
        return (
            <TouchableOpacity
                onPress={onPress}
                onLongPress={onLongPress}
                accessibilityLabel={label ?? title}
                style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    minHeight: 58,
                    paddingVertical: 8,
                    paddingHorizontal: 12,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: selected ? colors.primary : colors.border,
                    backgroundColor: selected ? colors.surfaceAlt : colors.surface,
                    marginBottom: 8,
                }}
            >
                <View
                    style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        backgroundColor: iconBg ?? colors.surfaceAlt,
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    {icon}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: iconColor ?? colors.text }}>
                        {title}
                    </Text>
                    {!!sub && (
                        <Text numberOfLines={2} style={{ fontSize: 12, color: colors.textMuted, marginTop: 1 }}>
                            {sub}
                        </Text>
                    )}
                </View>
                {right}
            </TouchableOpacity>
        );
    }

    function quickButton(icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'], label: string, onPress: () => void) {
        return (
            <TouchableOpacity
                onPress={onPress}
                style={{
                    flex: 1,
                    height: 46,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: colors.border,
                    backgroundColor: colors.surface,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                }}
            >
                <MaterialCommunityIcons name={icon} size={20} color={colors.primary} />
                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.text }}>{label}</Text>
            </TouchableOpacity>
        );
    }

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
                {/* TOPO */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingTop: 8 }}>
                    <TouchableOpacity onPress={onClose} accessibilityLabel="Voltar" style={{ padding: 8 }}>
                        <MaterialIcons name="arrow-back" size={24} color={colors.text} />
                    </TouchableOpacity>
                    <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>
                        {side === 'origin' ? 'De onde sair?' : 'Para onde?'}
                    </Text>
                </View>

                {/* BUSCA */}
                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        marginHorizontal: 16,
                        marginTop: 10,
                        paddingHorizontal: 12,
                        height: 50,
                        borderRadius: 14,
                        borderWidth: 1.5,
                        borderColor: colors.primary,
                        backgroundColor: colors.input,
                    }}
                >
                    <MaterialCommunityIcons name="magnify" size={22} color={colors.textMuted} />
                    <TextInput
                        value={text}
                        onChangeText={setText}
                        placeholder="Buscar endereço, bairro, cidade…"
                        placeholderTextColor={colors.textMuted}
                        returnKeyType="search"
                        style={{ flex: 1, marginLeft: 8, color: colors.text, fontSize: 16 }}
                    />
                    {searching && <ActivityIndicator color={colors.primary} />}
                    {!searching && text.length > 0 && (
                        <TouchableOpacity onPress={() => setText('')} accessibilityLabel="Limpar busca" style={{ padding: 4 }}>
                            <MaterialIcons name="close" size={20} color={colors.textMuted} />
                        </TouchableOpacity>
                    )}
                </View>

                <ScrollView
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32 }}
                >
                    {searchingNow ? (
                        <>
                            {sectionTitle('ENDEREÇOS ENCONTRADOS')}
                            {results.map((place, index) =>
                                <React.Fragment key={`${place.coordinates.join(',')}-${index}`}>
                                    {row({
                                        icon: <MaterialCommunityIcons name="map-marker" size={20} color={colors.primary} />,
                                        title: place.label.split(',')[0],
                                        sub: place.label.split(',').slice(1).join(',').trim() || null,
                                        right: meLngLat ? (
                                            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted }}>
                                                {formatMeters(distanceM(meLngLat, place.coordinates))}
                                            </Text>
                                        ) : null,
                                        onPress: () => pickPlace(place),
                                        label: place.label,
                                    })}
                                </React.Fragment>
                            )}
                            {!searching && results.length === 0 && (
                                <Text style={{ color: colors.textMuted, textAlign: 'center', marginTop: 8 }}>
                                    {searchError ?? ''}
                                </Text>
                            )}
                        </>
                    ) : (
                        <>
                            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                                {quickButton('crosshairs-gps', 'Minha posição', () => onPick({ kind: 'mine' }))}
                                {quickButton('map-marker-plus-outline', 'Marcar no mapa', onMarkOnMap)}
                            </View>

                            {/* RASTREADORES */}
                            {sectionTitle('SEUS RASTREADORES')}
                            {withImei.length === 0 && (
                                <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                                    Nenhum rastreador com IMEI. Cadastre na tela Início.
                                </Text>
                            )}
                            {withImei.map(tracker => {
                                const info = live[normalizeImei(tracker.imei!)];
                                const gps = info?.gps;
                                const hasGps = gps && Number.isFinite(gps.latitude) && Number.isFinite(gps.longitude) && !(gps.latitude === 0 && gps.longitude === 0);
                                const online = info?.online === true;
                                const far = hasGps && meLngLat ? formatMeters(distanceM(meLngLat, [gps!.longitude, gps!.latitude])) : null;
                                const sub = info
                                    ? `${online ? 'Online' : 'Offline'}${far ? ` · a ${far}` : ''}${hasGps ? '' : ' · sem posição'}`
                                    : 'Posição atual no servidor';

                                return (
                                    <React.Fragment key={tracker.id}>
                                        {row({
                                            icon: <MaterialCommunityIcons name="car-connected" size={20} color={colors.primary} />,
                                            title: tracker.name,
                                            sub,
                                            selected: current.kind === 'tracker' && current.trackerId === tracker.id,
                                            right: (
                                                <View
                                                    style={{
                                                        width: 10,
                                                        height: 10,
                                                        borderRadius: 5,
                                                        backgroundColor: info ? (online ? colors.primary : '#9AA5B1') : 'transparent',
                                                    }}
                                                />
                                            ),
                                            onPress: () => onPick({ kind: 'tracker', trackerId: tracker.id }),
                                        })}
                                    </React.Fragment>
                                );
                            })}

                            {/* RECENTES */}
                            {recent.length > 0 && sectionTitle('ENDEREÇOS RECENTES')}
                            {recent.map((place, index) => (
                                <React.Fragment key={`${place.label}-${index}`}>
                                    {row({
                                        icon: <MaterialCommunityIcons name="history" size={20} color={colors.textMuted} />,
                                        title: place.label.split(',')[0],
                                        sub: place.label.split(',').slice(1).join(',').trim() || null,
                                        right: (
                                            <TouchableOpacity
                                                onPress={() => {
                                                    void removeRecentPlace(place);
                                                    setRecent(list => list.filter(p => p.label !== place.label));
                                                }}
                                                accessibilityLabel={`Tirar ${place.label} dos recentes`}
                                                style={{ padding: 6 }}
                                            >
                                                <MaterialIcons name="close" size={18} color={colors.textMuted} />
                                            </TouchableOpacity>
                                        ),
                                        onPress: () => pickPlace(place),
                                        label: place.label,
                                    })}
                                </React.Fragment>
                            ))}

                            {/* ROTAS SALVAS */}
                            {side === 'destination' && withImei.length > 0 && (
                                <>
                                    {sectionTitle('ROTAS SALVAS')}
                                    {saved === 'loading' && <ActivityIndicator color={colors.primary} style={{ marginVertical: 8 }} />}
                                    {saved === null && (
                                        <Text style={{ color: colors.textMuted, fontSize: 13 }}>Não foi possível carregar.</Text>
                                    )}
                                    {Array.isArray(saved) && saved.length === 0 && (
                                        <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                                            Nenhuma rota salva. Trace uma rota e toque em Salvar.
                                        </Text>
                                    )}
                                    {Array.isArray(saved) &&
                                        saved.map(item => {
                                            const vehicle = vehicleInfo(item.vehicle);

                                            return (
                                                <React.Fragment key={`${item.imei}-${item.id}`}>
                                                    {row({
                                                        icon: <MaterialCommunityIcons name="bookmark" size={20} color={shade(colors.primary)} />,
                                                        iconBg: soft(colors.primary),
                                                        title: item.name,
                                                        sub: `${formatMeters(item.distanceM)} · ${vehicle.name} · ${item.trackerName}`,
                                                        selected:
                                                            current.kind === 'saved' && current.routeId === item.id && current.imei === item.imei,
                                                        right: (
                                                            <TouchableOpacity
                                                                onPress={() => confirmDelete(item)}
                                                                accessibilityLabel={`Excluir a rota ${item.name}`}
                                                                style={{ padding: 6 }}
                                                            >
                                                                <MaterialCommunityIcons name="trash-can-outline" size={20} color={colors.textMuted} />
                                                            </TouchableOpacity>
                                                        ),
                                                        onPress: () =>
                                                            onPick({
                                                                kind: 'saved',
                                                                imei: item.imei,
                                                                routeId: item.id,
                                                                name: item.name,
                                                                end: item.end.coordinates,
                                                                vehicle: item.vehicle,
                                                                distanceM: item.distanceM,
                                                            }),
                                                    })}
                                                </React.Fragment>
                                            );
                                        })}
                                </>
                            )}
                        </>
                    )}
                </ScrollView>
            </SafeAreaView>
        </Modal>
    );
}
