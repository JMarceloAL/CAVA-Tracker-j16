// src/screens/Routes/index.tsx
//
// Tela Rotas › Traçar (protótipo "app-Tracar"): DE / PARA (minha
// localização, rastreador, endereço ou ponto no mapa), o mapa com a
// rota, o resumo (tempo, distância, chegada, quanto é ciclovia na
// bicicleta) e o passo a passo.
//
//   - O tipo de veículo vem marcado com o padrão do rastreador da rota
//     (servidor, /api/tracker/:imei/vehicle). Trocar aqui vale só para
//     esta rota ("Voltar ao padrão"); o padrão muda ao editar o
//     rastreador na tela Início.
//   - O traçado é feito pelo servidor (OpenRouteService; a chave fica
//     lá). Rastreador na rota = posição atual dele no servidor.
//   - Navegação guiada e rotas salvas entram nas próximas fases.
//
// Aberta pelo menu ou pelo Mapa ("Rota até aqui": params com o
// rastreador de destino).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    ScrollView,
    Switch,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import * as Location from 'expo-location';
import {
    Camera,
    GeoJSONSource,
    Layer,
    Map,
    Marker,
    type CameraRef,
} from '@maplibre/maplibre-react-native';

import ScreenHeader from '../../components/ScreenHeader';
import ApiRequiredNotice from '../../components/ApiRequiredNotice';
import { useTheme } from '../../contexts/ThemeContext';
import { useStoredTrackers } from '../../hooks/useStoredTrackers';
import type { DrawerScreenRoute } from '../../routes/types';
import { getLastLocation } from '../../services/storage/LastlocationStorage';
import { useApiConfig } from '../../services/storage/apiConfigStorage';
import {
    fetchRoutingStatus,
    fetchTrackerVehicle,
    traceRoute,
    type DirectionsPoint,
    type DirectionsResponse,
    type GeocodePlace,
    type LngLat,
    type RouteVehicle,
    type RoutingStatus,
    type TracedRoute,
} from '../../services/TrackerApiService';
import type { Tracker } from '../../types/Tracker';
import { getMapStyleUrl } from '../../utils/mapStyle';
import {
    arrivalTime,
    formatDuration,
    formatMeters,
    mainRoad,
    vehicleInfo,
} from '../../utils/routing';
import {
    AddressSearchModal,
    MapPointModal,
    StepsModal,
    TrackerPickerModal,
    VehicleSheet,
} from './pickers';

const TRACE_DELAY_MS = 400;
const ALTERNATIVE_COLOR = '#8A96A3';
const STREET_COLOR = '#E08A1E';
const CYCLE_COLOR = '#2E8B57';

// ------------------------------------------------------------------
// TIPOS E AUXILIARES
// ------------------------------------------------------------------

/** O que vai em DE / PARA. */
type Field =
    | { kind: 'mine' }
    | { kind: 'tracker'; trackerId: string }
    | { kind: 'address'; place: GeocodePlace }
    | { kind: 'point'; place: GeocodePlace }
    | { kind: 'empty' };

type Side = 'origin' | 'destination';

type LatLng = { latitude: number; longitude: number };

type MyPosition =
    | { state: 'idle' }
    | { state: 'loading' }
    | { state: 'ok'; latitude: number; longitude: number; accuracy: number | null }
    | { state: 'error'; message: string };

function boundsOf(points: LngLat[]): [number, number, number, number] | null {
    if (points.length === 0) return null;

    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;

    for (const [lng, lat] of points) {
        west = Math.min(west, lng);
        east = Math.max(east, lng);
        south = Math.min(south, lat);
        north = Math.max(north, lat);
    }

    return [west, south, east, north];
}

/** Trechos da rota: na bicicleta, ciclovia (verde) e rua (laranja). */
function routeSegments(route: TracedRoute, bicycle: boolean) {
    if (!bicycle || route.wayTypes.length === 0) {
        return {
            type: 'FeatureCollection' as const,
            features: [{
                type: 'Feature' as const,
                properties: { kind: 'route' },
                geometry: { type: 'LineString' as const, coordinates: route.geometry },
            }],
        };
    }

    return {
        type: 'FeatureCollection' as const,
        features: route.wayTypes
            .filter(part => part.to > part.from)
            .map(part => ({
                type: 'Feature' as const,
                properties: { kind: part.type === 'cycleway' ? 'cycle' : 'street' },
                geometry: { type: 'LineString' as const, coordinates: route.geometry.slice(part.from, part.to + 1) },
            })),
    };
}

// ------------------------------------------------------------------
// TELA
// ------------------------------------------------------------------

export default function RoutesScreen() {
    const { colors, isDark } = useTheme();
    const route = useRoute<DrawerScreenRoute<'Rotas'>>();
    const { trackers, selectedTracker } = useStoredTrackers();
    const { config: apiConfig, loaded: apiLoaded } = useApiConfig();

    const [status, setStatus] = useState<RoutingStatus | null | 'loading' | 'error'>('loading');

    const [origin, setOrigin] = useState<Field>({ kind: 'mine' });
    const [destination, setDestination] = useState<Field>({ kind: 'empty' });
    const [active, setActive] = useState<Side>('destination');
    const [startedWithTracker, setStartedWithTracker] = useState(false);

    const [myPosition, setMyPosition] = useState<MyPosition>({ state: 'idle' });
    const [trackerPositions, setTrackerPositions] = useState<Record<string, LatLng>>({});

    const [chosenVehicle, setChosenVehicle] = useState<RouteVehicle | null>(null);
    const [defaults, setDefaults] = useState<Record<string, RouteVehicle>>({});
    const [avoidTolls, setAvoidTolls] = useState(false);

    const [result, setResult] = useState<DirectionsResponse | null>(null);
    const [chosenIndex, setChosenIndex] = useState(0);
    const [tracing, setTracing] = useState(false);
    const [traceError, setTraceError] = useState<string | null>(null);
    const [refresh, setRefresh] = useState(0);

    const [picker, setPicker] = useState<'address' | 'point' | 'tracker' | 'vehicle' | 'steps' | null>(null);

    const cameraRef = useRef<CameraRef>(null);
    const traceTurn = useRef(0);

    // ---------------- servidor com rotas? ----------------

    useEffect(() => {
        if (!apiConfig) {
            setStatus('loading');
            return;
        }

        let alive = true;

        setStatus('loading');
        fetchRoutingStatus()
            .then(value => alive && setStatus(value))
            .catch(() => alive && setStatus('error'));

        return () => {
            alive = false;
        };
    }, [apiConfig]);

    const routingOn = status !== 'loading' && status !== 'error' && status !== null && status.configured;

    // ---------------- abertura (menu ou Mapa) ----------------

    const paramTracker = route.params?.destinationTrackerId;
    const paramNonce = route.params?.nonce;

    useEffect(() => {
        if (paramTracker) {
            setOrigin({ kind: 'mine' });
            setDestination({ kind: 'tracker', trackerId: paramTracker });
            setChosenVehicle(null);
            setStartedWithTracker(true);
        }
    }, [paramTracker, paramNonce]);

    // Sem destino: o rastreador selecionado (como no protótipo).
    useEffect(() => {
        if (!startedWithTracker && destination.kind === 'empty' && selectedTracker?.imei) {
            setDestination({ kind: 'tracker', trackerId: selectedTracker.id });
            setStartedWithTracker(true);
        }
    }, [selectedTracker, destination.kind, startedWithTracker]);

    // ---------------- minha localização ----------------

    const usesMine = origin.kind === 'mine' || destination.kind === 'mine';

    const locateMe = useCallback(async () => {
        setMyPosition({ state: 'loading' });

        try {
            const permission = await Location.requestForegroundPermissionsAsync();

            if (permission.status !== 'granted') {
                setMyPosition({ state: 'error', message: 'Permita a localização do celular ou escolha outro ponto.' });
                return;
            }

            const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });

            setMyPosition({
                state: 'ok',
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy: position.coords.accuracy ?? null,
            });
        } catch {
            setMyPosition({ state: 'error', message: 'Não foi possível ler o GPS do celular. Tente de novo ou escolha outro ponto.' });
        }
    }, []);

    // Pede a posição ao entrar na tela (e ao voltar para ela).
    useFocusEffect(
        useCallback(() => {
            if (usesMine && routingOn) {
                void locateMe();
            }
        }, [usesMine, routingOn, locateMe])
    );

    // ---------------- rastreadores ----------------

    const trackerById = useCallback(
        (id: string): Tracker | null => trackers.find(t => t.id === id) ?? null,
        [trackers]
    );

    // Última posição guardada no aparelho: pinos antes de traçar.
    useEffect(() => {
        for (const field of [origin, destination]) {
            if (field.kind === 'tracker' && !trackerPositions[field.trackerId]) {
                const id = field.trackerId;

                getLastLocation(id)
                    .then(location => {
                        if (location) {
                            setTrackerPositions(previous => ({
                                ...previous,
                                [id]: { latitude: location.latitude, longitude: location.longitude },
                            }));
                        }
                    })
                    .catch(() => undefined);
            }
        }
    }, [origin, destination, trackerPositions]);

    // O rastreador da rota (destino primeiro): o padrão de veículo vem dele.
    const routeTracker = useMemo(() => {
        for (const field of [destination, origin]) {
            if (field.kind === 'tracker') {
                const tracker = trackerById(field.trackerId);

                if (tracker?.imei) return tracker;
            }
        }

        return null;
    }, [origin, destination, trackerById]);

    useEffect(() => {
        const imei = routeTracker?.imei;

        if (!routingOn || !imei || defaults[imei]) return;

        fetchTrackerVehicle(imei)
            .then(vehicle => setDefaults(previous => ({ ...previous, [imei]: vehicle })))
            .catch(() => undefined);
    }, [routingOn, routeTracker, defaults]);

    const trackerDefault = routeTracker?.imei ? defaults[routeTracker.imei] ?? null : null;
    const vehicle: RouteVehicle = chosenVehicle ?? trackerDefault ?? result?.vehicle ?? 'carro';
    const vehicleData = vehicleInfo(vehicle);

    // ---------------- pedido ----------------

    function toPoint(field: Field): DirectionsPoint | null {
        switch (field.kind) {
            case 'mine':
                return myPosition.state === 'ok'
                    ? { latitude: myPosition.latitude, longitude: myPosition.longitude, label: 'Minha localização' }
                    : null;
            case 'tracker': {
                const tracker = trackerById(field.trackerId);

                return tracker?.imei ? { imei: tracker.imei, label: tracker.name } : null;
            }
            case 'address':
            case 'point':
                return {
                    longitude: field.place.coordinates[0],
                    latitude: field.place.coordinates[1],
                    label: field.place.label,
                };
            default:
                return null;
        }
    }

    const originPoint = toPoint(origin);
    const destinationPoint = toPoint(destination);
    const tolls = avoidTolls && vehicleData.motorized;
    const traceKey = JSON.stringify({ originPoint, destinationPoint, chosenVehicle, tolls, refresh });

    useEffect(() => {
        if (!routingOn || !originPoint || !destinationPoint) {
            traceTurn.current++;
            setResult(null);
            setTraceError(null);
            setTracing(false);
            return;
        }

        const mine = ++traceTurn.current;

        setTracing(true);
        setTraceError(null);

        const timer = setTimeout(async () => {
            try {
                const response = await traceRoute({
                    origin: originPoint,
                    destination: destinationPoint,
                    vehicle: chosenVehicle ?? undefined,
                    avoidTolls: tolls,
                    alternatives: true,
                });

                if (mine !== traceTurn.current) return;

                setResult(response);
                setChosenIndex(0);
            } catch (failure) {
                if (mine !== traceTurn.current) return;

                setResult(null);
                setTraceError(failure instanceof Error ? failure.message : 'Não foi possível traçar a rota.');
            } finally {
                if (mine === traceTurn.current) setTracing(false);
            }
        }, TRACE_DELAY_MS);

        return () => clearTimeout(timer);
        // traceKey resume tudo o que muda o pedido.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [traceKey, routingOn]);

    // ---------------- mapa ----------------

    const chosen = result?.routes[chosenIndex] ?? null;
    const resultBicycle = vehicleInfo(result?.vehicle).bicycle;

    function fieldPosition(field: Field): LatLng | null {
        switch (field.kind) {
            case 'mine':
                return myPosition.state === 'ok' ? myPosition : null;
            case 'tracker':
                return trackerPositions[field.trackerId] ?? null;
            case 'address':
            case 'point':
                return { longitude: field.place.coordinates[0], latitude: field.place.coordinates[1] };
            default:
                return null;
        }
    }

    const pinA: LngLat | null = result
        ? result.origin.coordinates
        : (() => {
            const p = fieldPosition(origin);
            return p ? [p.longitude, p.latitude] : null;
        })();
    const pinB: LngLat | null = result
        ? result.destination.coordinates
        : (() => {
            const p = fieldPosition(destination);
            return p ? [p.longitude, p.latitude] : null;
        })();

    const fitKey = result
        ? `r:${result.routes.map(r => r.id).join(',')}:${chosenIndex}`
        : `p:${pinA?.join(',')}|${pinB?.join(',')}`;

    useEffect(() => {
        const points: LngLat[] = chosen
            ? (result?.routes ?? []).flatMap(r => r.geometry)
            : ([pinA, pinB].filter(Boolean) as LngLat[]);

        if (points.length === 1) {
            cameraRef.current?.easeTo({ center: points[0], zoom: 14, duration: 600 });
            return;
        }

        const bounds = boundsOf(points);

        if (bounds) {
            cameraRef.current?.fitBounds(bounds, {
                padding: { top: 40, right: 40, bottom: 40, left: 40 },
                duration: 700,
            });
        }
        // fitKey resume pontos e rota.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fitKey]);

    const alternatives = useMemo(() => ({
        type: 'FeatureCollection' as const,
        features: (result?.routes ?? [])
            .filter((_, index) => index !== chosenIndex)
            .map(r => ({
                type: 'Feature' as const,
                properties: {},
                geometry: { type: 'LineString' as const, coordinates: r.geometry },
            })),
    }), [result, chosenIndex]);

    const segments = useMemo(
        () => (chosen ? routeSegments(chosen, resultBicycle) : null),
        [chosen, resultBicycle]
    );

    // ---------------- campos ----------------

    function setField(side: Side, field: Field) {
        if (side === 'origin') setOrigin(field);
        else setDestination(field);
    }

    function activeField(): Field {
        return active === 'origin' ? origin : destination;
    }

    function swap() {
        setOrigin(destination);
        setDestination(origin);
    }

    function chooseKind(kind: 'mine' | 'tracker' | 'address' | 'point') {
        if (kind === 'mine') {
            setField(active, { kind: 'mine' });

            if (myPosition.state !== 'ok') void locateMe();
            return;
        }

        setPicker(kind);
    }

    /** Perto de onde buscar endereços: minha posição ou a do rastreador. */
    function nearPoint(): LatLng | null {
        if (myPosition.state === 'ok') return myPosition;

        for (const field of [origin, destination]) {
            const position = fieldPosition(field);

            if (position) return position;
        }

        return null;
    }

    function describe(field: Field): { title: string; sub: string | null } {
        switch (field.kind) {
            case 'mine':
                return {
                    title: 'Minha localização',
                    sub:
                        myPosition.state === 'ok'
                            ? `GPS do celular${myPosition.accuracy ? ` · precisão de ${Math.round(myPosition.accuracy)} m` : ''}`
                            : myPosition.state === 'loading'
                                ? 'Lendo o GPS do celular…'
                                : myPosition.state === 'error'
                                    ? myPosition.message
                                    : 'GPS do celular',
                };
            case 'tracker': {
                const tracker = trackerById(field.trackerId);

                if (!tracker) return { title: 'Rastreador', sub: 'Escolha o rastreador.' };

                return {
                    title: tracker.name,
                    sub: tracker.imei ? 'Rastreador · posição atual no servidor' : 'Sem IMEI: a rota precisa do servidor.',
                };
            }
            case 'address':
                return { title: field.place.label, sub: 'Endereço' };
            case 'point':
                return { title: field.place.label, sub: 'Ponto no mapa' };
            default:
                return { title: 'Escolha abaixo', sub: 'Rastreador, endereço ou ponto no mapa' };
        }
    }

    // ---------------- estilos ----------------

    const card = {
        backgroundColor: colors.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: colors.border,
    };

    function chip(on: boolean) {
        return {
            height: 34,
            paddingHorizontal: 14,
            borderRadius: 17,
            borderWidth: 1,
            borderColor: on ? colors.text : colors.border,
            backgroundColor: on ? colors.text : colors.surface,
            justifyContent: 'center' as const,
            marginRight: 8,
        };
    }

    function renderSide(side: Side) {
        const field = side === 'origin' ? origin : destination;
        const info = describe(field);
        const isActive = active === side;

        return (
            <TouchableOpacity
                onPress={() => setActive(side)}
                accessibilityLabel={`${side === 'origin' ? 'De' : 'Para'}: ${info.title}. Toque para trocar.`}
                style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 6,
                    paddingHorizontal: 8,
                    borderRadius: 12,
                    backgroundColor: isActive ? colors.surfaceAlt : 'transparent',
                    borderWidth: 1,
                    borderColor: isActive ? colors.primary : 'transparent',
                }}
            >
                {side === 'origin' ? (
                    <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: '#2F6FD6', borderWidth: 3, borderColor: '#D6E3F8' }} />
                ) : (
                    <MaterialCommunityIcons name="map-marker" size={20} color={colors.primary} />
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textMuted }}>
                        {side === 'origin' ? 'DE' : 'PARA'}
                    </Text>
                    <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                        {info.title}
                    </Text>
                    {info.sub && (
                        <Text numberOfLines={2} style={{ fontSize: 12, color: colors.textMuted }}>{info.sub}</Text>
                    )}
                </View>
            </TouchableOpacity>
        );
    }

    // ---------------- desenho ----------------

    if (apiLoaded && !apiConfig) {
        return (
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
                <View style={{ padding: 16 }}>
                    <ScreenHeader title="Rotas" />
                    <ApiRequiredNotice feature="As rotas" />
                </View>
            </SafeAreaView>
        );
    }

    if (status === 'loading' || !apiLoaded) {
        return (
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
                <View style={{ padding: 16 }}>
                    <ScreenHeader title="Rotas" />
                    <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />
                </View>
            </SafeAreaView>
        );
    }

    if (!routingOn) {
        const message =
            status === 'error'
                ? 'Não foi possível falar com o servidor. Confira a conexão e tente de novo.'
                : status === null
                    ? 'O servidor ainda não tem rotas. Atualize o Gps-Server e reinicie.'
                    : 'Falta a chave do OpenRouteService no servidor. O administrador configura em Servidor › Configuração, no painel web.';

        return (
            <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
                <View style={{ padding: 16 }}>
                    <ScreenHeader title="Rotas" />
                    <View style={[card, { alignItems: 'center', padding: 20, marginTop: 8 }]}>
                        <MaterialCommunityIcons name="directions" size={36} color={colors.primary} />
                        <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text, marginTop: 8 }}>Rotas desligadas</Text>
                        <Text style={{ fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: 6 }}>{message}</Text>
                        <TouchableOpacity
                            onPress={() => {
                                setStatus('loading');
                                fetchRoutingStatus().then(setStatus).catch(() => setStatus('error'));
                            }}
                            style={{ marginTop: 14, paddingHorizontal: 18, height: 40, borderRadius: 10, backgroundColor: colors.primary, justifyContent: 'center' }}
                        >
                            <Text style={{ color: '#FFF', fontWeight: '700' }}>Tentar de novo</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </SafeAreaView>
        );
    }

    const current = activeField();
    const followsTracker = destination.kind === 'tracker' || origin.kind === 'tracker';
    const road = chosen ? mainRoad(chosen) : null;
    const trackerName = routeTracker?.name ?? null;
    const changed = chosenVehicle !== null && trackerDefault !== null && chosenVehicle !== trackerDefault;

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }} keyboardShouldPersistTaps="handled">
                <ScreenHeader title="Rotas" />

                {/* DE / PARA */}
                <View style={[card, { flexDirection: 'row', alignItems: 'center', padding: 8, gap: 8 }]}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                        {renderSide('origin')}
                        <View style={{ marginLeft: 14, height: 10, borderLeftWidth: 2, borderStyle: 'dotted', borderLeftColor: colors.border }} />
                        {renderSide('destination')}
                    </View>
                    <TouchableOpacity
                        onPress={swap}
                        accessibilityLabel="Inverter origem e destino"
                        style={{
                            width: 40,
                            height: 40,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: colors.border,
                            backgroundColor: colors.surfaceAlt,
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        <MaterialCommunityIcons name="swap-vertical" size={22} color={colors.primary} />
                    </TouchableOpacity>
                </View>

                {/* O QUE VAI NO CAMPO ESCOLHIDO */}
                <View>
                    <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 6 }}>
                        Trocar {active === 'origin' ? 'a origem (DE)' : 'o destino (PARA)'}:
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                        {([
                            ['mine', 'Minha localização'],
                            ['tracker', 'Rastreador'],
                            ['address', 'Endereço'],
                            ['point', 'Ponto no mapa'],
                        ] as const).map(([kind, label]) => {
                            const on = current.kind === kind;

                            return (
                                <TouchableOpacity
                                    key={kind}
                                    onPress={() => chooseKind(kind)}
                                    accessibilityState={{ selected: on }}
                                    style={chip(on)}
                                >
                                    <Text style={{ fontSize: 13, fontWeight: '700', color: on ? colors.surface : colors.textMuted }}>
                                        {label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </ScrollView>
                </View>

                {/* MAPA */}
                <View style={{ height: 220, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: colors.border }}>
                    <Map
                        style={{ flex: 1 }}
                        mapStyle={getMapStyleUrl(isDark)}
                        androidView="texture"
                        compass={false}
                    >
                        <Camera
                            ref={cameraRef}
                            initialViewState={{
                                center: pinB ?? pinA ?? [-47.8825, -15.7942],
                                zoom: 13,
                            }}
                        />

                        {alternatives.features.length > 0 && (
                            <GeoJSONSource id="rotas-alternativas" data={alternatives}>
                                <Layer
                                    id="rotas-alternativas-borda"
                                    type="line"
                                    layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                                    paint={{ 'line-color': '#FFFFFF', 'line-width': 8 }}
                                />
                                <Layer
                                    id="rotas-alternativas-linha"
                                    type="line"
                                    layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                                    paint={{ 'line-color': ALTERNATIVE_COLOR, 'line-width': 4 }}
                                />
                            </GeoJSONSource>
                        )}

                        {segments && (
                            <GeoJSONSource id="rotas-escolhida" data={segments}>
                                <Layer
                                    id="rotas-escolhida-borda"
                                    type="line"
                                    layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                                    paint={{ 'line-color': '#FFFFFF', 'line-width': 9 }}
                                />
                                <Layer
                                    id="rotas-escolhida-linha"
                                    type="line"
                                    filter={['!=', ['get', 'kind'], 'street']}
                                    layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                                    paint={{ 'line-color': resultBicycle ? CYCLE_COLOR : colors.primary, 'line-width': 5 }}
                                />
                                <Layer
                                    id="rotas-escolhida-rua"
                                    type="line"
                                    filter={['==', ['get', 'kind'], 'street']}
                                    layout={{ 'line-join': 'round' }}
                                    paint={{ 'line-color': STREET_COLOR, 'line-width': 5, 'line-dasharray': [1.4, 1] }}
                                />
                            </GeoJSONSource>
                        )}

                        {pinA && (
                            <Marker id="rotas-pino-a" lngLat={pinA}>
                                <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: '#2F6FD6', borderWidth: 3, borderColor: '#FFFFFF' }} />
                            </Marker>
                        )}

                        {pinB && (
                            <Marker id="rotas-pino-b" lngLat={pinB}>
                                <MaterialCommunityIcons name="map-marker" size={34} color={colors.primary} />
                            </Marker>
                        )}
                    </Map>

                    {followsTracker && (
                        <View
                            pointerEvents="none"
                            style={{
                                position: 'absolute',
                                left: 10,
                                top: 10,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 6,
                                paddingHorizontal: 10,
                                paddingVertical: 6,
                                borderRadius: 12,
                                backgroundColor: colors.surface,
                            }}
                        >
                            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: CYCLE_COLOR }} />
                            <Text style={{ fontSize: 12, fontWeight: '600', color: colors.text }}>
                                {destination.kind === 'tracker' ? 'Destino acompanha o rastreador' : 'Origem acompanha o rastreador'}
                            </Text>
                        </View>
                    )}
                </View>

                {/* RESUMO */}
                <View style={[card, { padding: 14, gap: 10 }]}>
                    {tracing ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
                            <ActivityIndicator color={colors.primary} />
                            <Text style={{ color: colors.textMuted }}>Traçando a rota…</Text>
                        </View>
                    ) : traceError ? (
                        <Text style={{ color: '#C0392B', fontSize: 14 }}>{traceError}</Text>
                    ) : !chosen ? (
                        <Text style={{ color: colors.textMuted, fontSize: 14 }}>
                            {!originPoint
                                ? 'Escolha de onde sair (DE).'
                                : 'Escolha para onde ir (PARA).'}
                        </Text>
                    ) : (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                                    <Text style={{ fontSize: 26, fontWeight: '800', color: colors.primary }}>
                                        {formatDuration(chosen.durationS)}
                                    </Text>
                                    <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>
                                        {formatMeters(chosen.distanceM)}
                                    </Text>
                                </View>
                                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                    Chegada às {arrivalTime(chosen.durationS)}
                                    {road ? ` · pela ${road}` : ''} · sem contar trânsito
                                </Text>
                            </View>
                            <TouchableOpacity
                                onPress={() => setRefresh(n => n + 1)}
                                accessibilityLabel="Traçar de novo com as posições atuais"
                                style={{ padding: 6 }}
                            >
                                <MaterialCommunityIcons name="refresh" size={22} color={colors.textMuted} />
                            </TouchableOpacity>
                        </View>
                    )}

                    {/* Veículo (sempre visível: muda antes de traçar também) */}
                    <TouchableOpacity
                        onPress={() => setPicker('vehicle')}
                        accessibilityLabel={`Tipo de veículo: ${vehicleData.name}. Toque para trocar.`}
                        style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                            height: 40,
                            paddingHorizontal: 12,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: colors.border,
                        }}
                    >
                        <MaterialCommunityIcons name={vehicleData.icon} size={18} color={colors.primary} />
                        <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: colors.text }}>{vehicleData.name}</Text>
                        {chosenVehicle === null && trackerDefault && (
                            <Text style={{ fontSize: 12, color: colors.textMuted }}>padrão de {trackerName}</Text>
                        )}
                        <MaterialCommunityIcons name="chevron-down" size={18} color={colors.textMuted} />
                    </TouchableOpacity>

                    {chosen && resultBicycle && chosen.cycleway && (
                        <View style={{ gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                            <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: STREET_COLOR }}>
                                <View style={{ flex: chosen.cycleway.percent, backgroundColor: CYCLE_COLOR }} />
                                <View style={{ flex: Math.max(0, 100 - chosen.cycleway.percent) }} />
                            </View>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                    <Text style={{ fontWeight: '700', color: CYCLE_COLOR }}>{chosen.cycleway.percent}% em ciclovia</Text>
                                    {' · '}{formatMeters(chosen.cycleway.distanceM)}
                                </Text>
                                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                    <Text style={{ fontWeight: '700', color: '#B86A0C' }}>Rua</Text>
                                    {' · '}{formatMeters(Math.max(0, chosen.distanceM - chosen.cycleway.distanceM))}
                                </Text>
                            </View>
                        </View>
                    )}

                    {changed && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                            <Text style={{ flex: 1, fontSize: 12, color: colors.textMuted }}>
                                Só nesta rota · padrão do rastreador: {vehicleInfo(trackerDefault).name}
                            </Text>
                            <TouchableOpacity onPress={() => setChosenVehicle(null)}>
                                <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primary }}>Voltar ao padrão</Text>
                            </TouchableOpacity>
                        </View>
                    )}

                    {vehicleData.motorized && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                            <Text style={{ fontSize: 14, color: colors.text }}>Evitar pedágio</Text>
                            <Switch value={avoidTolls} onValueChange={setAvoidTolls} />
                        </View>
                    )}

                    {/* Outra opção (a mais rápida vem primeiro) */}
                    {result && result.routes.length > 1 && !tracing && (
                        <View style={{ paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border, gap: 6 }}>
                            {result.routes.map((option, index) =>
                                index === chosenIndex ? null : (
                                    <TouchableOpacity
                                        key={option.id}
                                        onPress={() => setChosenIndex(index)}
                                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                                    >
                                        <View style={{ width: 18, height: 4, borderRadius: 2, backgroundColor: ALTERNATIVE_COLOR }} />
                                        <Text style={{ flex: 1, fontSize: 13, color: colors.text }}>
                                            {index === 0 ? 'Mais rápida' : 'Outra opção'}: {formatDuration(option.durationS)} · {formatMeters(option.distanceM)}
                                        </Text>
                                        <Text style={{ fontSize: 13, fontWeight: '700', color: colors.primary }}>Usar</Text>
                                    </TouchableOpacity>
                                )
                            )}
                        </View>
                    )}
                </View>

                {chosen && (
                    <TouchableOpacity
                        onPress={() => setPicker('steps')}
                        style={{
                            height: 50,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: colors.border,
                            backgroundColor: colors.surface,
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 8,
                        }}
                    >
                        <MaterialCommunityIcons name="format-list-numbered" size={20} color={colors.primary} />
                        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>Passos ({chosen.steps.length})</Text>
                    </TouchableOpacity>
                )}

                <Text style={{ fontSize: 11, color: colors.textMuted, textAlign: 'center' }}>
                    Rotas por OpenRouteService · sem trânsito em tempo real
                </Text>
            </ScrollView>

            <AddressSearchModal
                visible={picker === 'address'}
                title={active === 'origin' ? 'De onde sair' : 'Para onde ir'}
                near={picker === 'address' ? nearPoint() : null}
                onClose={() => setPicker(null)}
                onPick={place => {
                    setField(active, { kind: 'address', place });
                    setPicker(null);
                }}
            />

            <MapPointModal
                visible={picker === 'point'}
                title={active === 'origin' ? 'Ponto de saída' : 'Ponto de chegada'}
                center={picker === 'point' ? nearPoint() : null}
                onClose={() => setPicker(null)}
                onPick={place => {
                    setField(active, { kind: 'point', place });
                    setPicker(null);
                }}
            />

            <TrackerPickerModal
                visible={picker === 'tracker'}
                title={active === 'origin' ? 'Sair do rastreador' : 'Ir até o rastreador'}
                trackers={trackers}
                selectedId={current.kind === 'tracker' ? current.trackerId : null}
                onClose={() => setPicker(null)}
                onPick={tracker => {
                    setField(active, { kind: 'tracker', trackerId: tracker.id });
                    setChosenVehicle(null);
                    setPicker(null);
                }}
            />

            <VehicleSheet
                visible={picker === 'vehicle'}
                current={vehicle}
                trackerDefault={trackerDefault}
                trackerName={trackerName}
                onClose={() => setPicker(null)}
                onPick={value => {
                    setChosenVehicle(trackerDefault && value === trackerDefault ? null : value);
                    setPicker(null);
                }}
            />

            <StepsModal
                visible={picker === 'steps'}
                steps={chosen?.steps ?? []}
                onClose={() => setPicker(null)}
            />
        </SafeAreaView>
    );
}
