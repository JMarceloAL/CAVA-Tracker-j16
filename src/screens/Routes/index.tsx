// src/screens/Routes/index.tsx
//
// Aba Rotas (depois do Mapa): planejar e iniciar uma rota.
//   - mapa na tela inteira com a rota (e as alternativas em cinza, com o
//     tempo de cada uma; tocar escolhe);
//   - cartão de cima: DE / PARA (tocar abre "Para onde?") e inverter;
//   - botões da direita: ver a rota inteira e centralizar em mim;
//   - painel de baixo: tempo, distância, chegada e a via principal;
//     opções de rota; tipo de veículo (vem marcado o padrão do
//     rastreador; a troca vale só para esta rota); sem pedágio; "Iniciar
//     rota" (navegação guiada, NavigationModal) e "Salvar" (rotas salvas
//     no servidor, por rastreador).
//   - O traçado é feito pelo servidor (OpenRouteService; a chave fica
//     lá). Rastreador na rota = posição atual dele no servidor. Rota
//     salva no destino = refeita pelo servidor a partir da origem.
//
// Aberta pela aba ou pelo Mapa ("Rota até aqui": params com o
// rastreador de destino).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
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

import ApiRequiredNotice from '../../components/ApiRequiredNotice';
import { useTheme } from '../../contexts/ThemeContext';
import { useStoredTrackers } from '../../hooks/useStoredTrackers';
import type { TabScreenRoute } from '../../routes/types';
import { getLastLocation } from '../../services/storage/LastlocationStorage';
import { useApiConfig } from '../../services/storage/apiConfigStorage';
import { addRecentPlace } from '../../services/storage/recentPlacesStorage';
import {
    fetchRoutingStatus,
    fetchTrackerVehicle,
    guideSavedRoute,
    saveTracedRoute,
    traceRoute,
    type DirectionsPoint,
    type DirectionsResponse,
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
    VEHICLES,
} from '../../utils/routing';
import {
    ALTERNATIVE_COLOR,
    CYCLE_COLOR,
    ME_BLUE,
    ME_BLUE_RING,
    STREET_COLOR,
    shade,
    soft,
} from './colors';
import DestinationModal from './DestinationModal';
import NavigationModal from './NavigationModal';
import { MapPointModal, SaveRouteModal, StepsModal } from './pickers';
import type { Field, LatLng, Side } from './types';

const TRACE_DELAY_MS = 400;
const BRASILIA: LngLat = [-47.8825, -15.7942];

// ------------------------------------------------------------------
// TIPOS E AUXILIARES
// ------------------------------------------------------------------

type MyPosition =
    | { state: 'idle' }
    | { state: 'loading' }
    | { state: 'ok'; latitude: number; longitude: number; accuracy: number | null }
    | { state: 'error'; message: string };

type SavedGuideInfo = { approachM: number | null };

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

/** "Mais rápida" (a primeira), "Mais curta" ou "Alternativa". */
function optionLabel(routes: TracedRoute[], index: number): string {
    if (index === 0) return 'Mais rápida';

    const shortest = routes.reduce((best, r, i) => (r.distanceM < routes[best].distanceM ? i : best), 0);

    return index === shortest ? 'Mais curta' : 'Alternativa';
}

// ------------------------------------------------------------------
// TELA
// ------------------------------------------------------------------

export default function RoutesScreen() {
    const { colors, isDark } = useTheme();
    const route = useRoute<TabScreenRoute<'RoutesScreen'>>();
    const { trackers, selectedTracker } = useStoredTrackers();
    const { config: apiConfig, loaded: apiLoaded } = useApiConfig();

    const [status, setStatus] = useState<RoutingStatus | null | 'loading' | 'error'>('loading');

    const [origin, setOrigin] = useState<Field>({ kind: 'mine' });
    const [destination, setDestination] = useState<Field>({ kind: 'empty' });
    const [startedWithTracker, setStartedWithTracker] = useState(false);

    const [myPosition, setMyPosition] = useState<MyPosition>({ state: 'idle' });
    const [trackerPositions, setTrackerPositions] = useState<Record<string, LatLng>>({});

    const [chosenVehicle, setChosenVehicle] = useState<RouteVehicle | null>(null);
    const [defaults, setDefaults] = useState<Record<string, RouteVehicle>>({});
    const [avoidTolls, setAvoidTolls] = useState(false);

    const [result, setResult] = useState<DirectionsResponse | null>(null);
    const [guideInfo, setGuideInfo] = useState<SavedGuideInfo | null>(null);
    const [chosenIndex, setChosenIndex] = useState(0);
    const [tracing, setTracing] = useState(false);
    const [traceError, setTraceError] = useState<string | null>(null);
    const [refresh, setRefresh] = useState(0);

    const [picker, setPicker] = useState<'where' | 'point' | 'steps' | 'save' | null>(null);
    const [pickSide, setPickSide] = useState<Side>('destination');
    const [navigating, setNavigating] = useState(false);
    const [sheetOpen, setSheetOpen] = useState(true);

    const [topHeight, setTopHeight] = useState(130);
    const [sheetHeight, setSheetHeight] = useState(260);

    const cameraRef = useRef<CameraRef>(null);
    const traceTurn = useRef(0);

    const strong = shade(colors.primary);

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

    // ---------------- abertura (aba ou Mapa) ----------------

    const params = route.params;
    const paramKey = JSON.stringify(params ?? null);

    useEffect(() => {
        let next: Field | null = null;

        if (params?.savedRoute) {
            const saved = params.savedRoute;

            next = {
                kind: 'saved',
                imei: saved.imei,
                routeId: saved.routeId,
                name: saved.name,
                start: saved.start,
                end: saved.end,
                vehicle: vehicleInfo(saved.vehicle as RouteVehicle).id,
                distanceM: saved.distanceM,
                source: saved.source,
                reverse: Boolean(saved.reverse),
            };
        } else if (params?.destinationPlace) {
            const place = params.destinationPlace;

            next = {
                kind: 'point',
                place: { label: place.label, coordinates: [place.longitude, place.latitude] },
            };
        } else if (params?.destinationTrackerId) {
            next = { kind: 'tracker', trackerId: params.destinationTrackerId };
        }

        if (next) {
            setOrigin({ kind: 'mine' });
            setDestination(next);
            setChosenVehicle(null);
            setStartedWithTracker(true);
            setSheetOpen(true);
        }
        // paramKey resume os parâmetros (nonce incluído).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paramKey]);

    // Sem destino: o rastreador selecionado.
    useEffect(() => {
        if (!startedWithTracker && destination.kind === 'empty' && selectedTracker?.imei) {
            setDestination({ kind: 'tracker', trackerId: selectedTracker.id });
            setStartedWithTracker(true);
        }
    }, [selectedTracker, destination.kind, startedWithTracker]);

    // ---------------- minha localização ----------------

    const locateMe = useCallback(async () => {
        setMyPosition(previous => (previous.state === 'ok' ? previous : { state: 'loading' }));

        try {
            const permission = await Location.requestForegroundPermissionsAsync();

            if (permission.status !== 'granted') {
                setMyPosition({ state: 'error', message: 'Permita a localização do celular ou escolha outro ponto de saída.' });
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

    // Pede a posição ao entrar na aba (e ao voltar para ela).
    useFocusEffect(
        useCallback(() => {
            if (routingOn && !navigating) {
                void locateMe();
            }
        }, [routingOn, navigating, locateMe])
    );

    const me: LatLng | null = myPosition.state === 'ok' ? myPosition : null;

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

    const savedDestination = destination.kind === 'saved' ? destination : null;
    const trackerDefault: RouteVehicle | null = savedDestination
        ? savedDestination.vehicle
        : routeTracker?.imei
            ? defaults[routeTracker.imei] ?? null
            : null;
    const vehicle: RouteVehicle = chosenVehicle ?? trackerDefault ?? result?.vehicle ?? 'carro';
    const vehicleData = vehicleInfo(vehicle);

    // ---------------- pedido ----------------

    function toPoint(field: Field): DirectionsPoint | null {
        switch (field.kind) {
            case 'mine':
                return me ? { latitude: me.latitude, longitude: me.longitude, label: 'Minha localização' } : null;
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
            case 'saved': {
                const target = field.reverse ? field.start : field.end;

                return { longitude: target[0], latitude: target[1], label: field.name };
            }
            default:
                return null;
        }
    }

    const originPoint = toPoint(origin);
    const destinationPoint = toPoint(destination);
    const tolls = avoidTolls && vehicleData.motorized;
    // Minha posição arredondada (~10 m): o GPS oscilando não retraça a rota.
    const roundedOrigin =
        origin.kind === 'mine' && me ? `${me.latitude.toFixed(4)},${me.longitude.toFixed(4)}` : originPoint;
    const traceKey = JSON.stringify({
        roundedOrigin,
        destinationPoint,
        saved: savedDestination
            ? `${savedDestination.imei}:${savedDestination.routeId}:${savedDestination.reverse ? 'volta' : 'ida'}`
            : null,
        chosenVehicle,
        tolls,
        refresh,
    });

    useEffect(() => {
        if (!routingOn || !originPoint || !destinationPoint) {
            traceTurn.current++;
            setResult(null);
            setGuideInfo(null);
            setTraceError(null);
            setTracing(false);
            return;
        }

        const mine = ++traceTurn.current;

        setTracing(true);
        setTraceError(null);

        const timer = setTimeout(async () => {
            try {
                let response: DirectionsResponse;
                let guide: SavedGuideInfo | null = null;

                if (savedDestination) {
                    const answer = await guideSavedRoute(savedDestination.imei, savedDestination.routeId, {
                        from: originPoint,
                        vehicle: chosenVehicle ?? undefined,
                        reverse: savedDestination.reverse,
                    });

                    if (savedDestination.reverse && answer.reverse !== true) {
                        throw new Error('O servidor ainda não faz a volta de rotas salvas. Atualize o Gps-Server e tente de novo.');
                    }

                    response = {
                        vehicle: answer.vehicle,
                        vehicleSource: 'request',
                        profile: answer.profile,
                        origin: answer.origin,
                        destination: { ...answer.destination, label: savedDestination.name },
                        stops: [],
                        routes: answer.routes,
                    };
                    guide = { approachM: answer.approach?.distanceM ?? null };
                } else {
                    response = await traceRoute({
                        origin: originPoint,
                        destination: destinationPoint,
                        vehicle: chosenVehicle ?? undefined,
                        avoidTolls: tolls,
                        alternatives: true,
                    });
                }

                if (mine !== traceTurn.current) return;

                setResult(response);
                setGuideInfo(guide);
                setChosenIndex(0);
            } catch (failure) {
                if (mine !== traceTurn.current) return;

                setResult(null);
                setGuideInfo(null);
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
                return me;
            case 'tracker':
                return trackerPositions[field.trackerId] ?? null;
            case 'address':
            case 'point':
                return { longitude: field.place.coordinates[0], latitude: field.place.coordinates[1] };
            case 'saved':
                return { longitude: field.end[0], latitude: field.end[1] };
            default:
                return null;
        }
    }

    const asLngLat = (p: LatLng | null): LngLat | null => (p ? [p.longitude, p.latitude] : null);
    const pinA: LngLat | null = result ? result.origin.coordinates : asLngLat(fieldPosition(origin));
    const pinB: LngLat | null = result ? result.destination.coordinates : asLngLat(fieldPosition(destination));
    const meLngLat = asLngLat(me);

    const padding = useMemo(
        () => ({ top: topHeight + 30, right: 70, bottom: sheetHeight + 30, left: 40 }),
        [topHeight, sheetHeight]
    );

    const fitAll = useCallback(() => {
        const points: LngLat[] = result?.routes.length
            ? result.routes.flatMap(r => r.geometry)
            : ([pinA, pinB].filter(Boolean) as LngLat[]);

        if (points.length === 1) {
            cameraRef.current?.easeTo({ center: points[0], zoom: 14, padding, duration: 600 });
            return;
        }

        const bounds = boundsOf(points);

        if (bounds) {
            cameraRef.current?.fitBounds(bounds, { padding, duration: 700 });
        }
    }, [result, pinA, pinB, padding]);

    const fitKey = result
        ? `r:${result.routes.map(r => r.id).join(',')}`
        : `p:${pinA?.join(',')}|${pinB?.join(',')}`;

    useEffect(() => {
        if (!navigating) fitAll();
        // fitKey resume pontos e rota; o painel mudando de altura também reenquadra.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fitKey, sheetOpen]);

    function centerOnMe() {
        if (meLngLat) {
            cameraRef.current?.easeTo({ center: meLngLat, zoom: 15.5, padding, duration: 600 });
        }

        void locateMe();
    }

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

    function openWhere(side: Side) {
        setPickSide(side);
        setPicker('where');
    }

    function pick(field: Field) {
        if (pickSide === 'origin') {
            setOrigin(field);
        } else {
            setDestination(field);
        }

        if (field.kind === 'tracker' || field.kind === 'saved') setChosenVehicle(null);
        if (field.kind === 'mine') void locateMe();

        setPicker(null);
        setSheetOpen(true);
    }

    function swap() {
        if (destination.kind === 'saved') return;

        setOrigin(destination);
        setDestination(origin);
    }

    function describe(field: Field): { title: string; sub: string | null } {
        switch (field.kind) {
            case 'mine':
                return {
                    title: 'Minha localização',
                    sub:
                        myPosition.state === 'loading'
                            ? 'Lendo o GPS do celular…'
                            : myPosition.state === 'error'
                                ? myPosition.message
                                : null,
                };
            case 'tracker': {
                const tracker = trackerById(field.trackerId);

                if (!tracker) return { title: 'Rastreador', sub: 'Escolha o rastreador.' };

                return { title: tracker.name, sub: tracker.imei ? 'posição atual' : 'Sem IMEI: a rota precisa do servidor.' };
            }
            case 'address':
                return { title: field.place.label.split(',')[0], sub: field.place.label.split(',').slice(1).join(',').trim() || null };
            case 'point':
                return { title: field.place.label, sub: 'Ponto no mapa' };
            case 'saved':
                return {
                    title: field.name,
                    sub: `${field.reverse ? 'Volta · ' : ''}Rota salva${field.source === 'history' ? ' do Histórico' : ''} · ${vehicleInfo(field.vehicle).name} · ${formatMeters(field.distanceM)}`,
                };
            default:
                return { title: 'Para onde?', sub: 'Rastreador, endereço, ponto ou rota salva' };
        }
    }

    // ---------------- navegação ----------------

    const reroute = useCallback(
        async (from: LatLng): Promise<TracedRoute | null> => {
            const start: DirectionsPoint = { latitude: from.latitude, longitude: from.longitude, label: 'Minha localização' };
            const usedVehicle = result?.vehicle ?? vehicle;

            if (savedDestination) {
                const answer = await guideSavedRoute(savedDestination.imei, savedDestination.routeId, {
                    from: start,
                    vehicle: usedVehicle,
                    reverse: savedDestination.reverse,
                });

                return answer.routes[0] ?? null;
            }

            if (!destinationPoint) return null;

            const answer = await traceRoute({
                origin: start,
                destination: destinationPoint,
                vehicle: usedVehicle,
                avoidTolls: tolls,
                alternatives: false,
            });

            return answer.routes[0] ?? null;
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [result, vehicle, savedDestination?.routeId, savedDestination?.reverse, JSON.stringify(destinationPoint), tolls]
    );

    // ---------------- salvar ----------------

    const trackersWithImei = trackers.filter(t => t.imei);

    async function handleSave(name: string, tracker: Tracker) {
        if (!chosen || !result) return;

        await saveTracedRoute(tracker.imei!, {
            directionsId: chosen.id,
            name,
            vehicle: result.vehicle,
            startLabel: result.origin.label ?? describe(origin).title,
            endLabel: result.destination.label ?? describe(destination).title,
        });

        setPicker(null);
        Alert.alert('Rota salva', `"${name}" está em Para onde? › Rotas salvas.`);
    }

    // ---------------- estilos ----------------

    const floating = {
        backgroundColor: colors.surface,
        elevation: 5,
        shadowColor: '#000',
        shadowOpacity: 0.16,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
    };

    const roundButton = {
        ...floating,
        width: 46,
        height: 46,
        borderRadius: 23,
        alignItems: 'center' as const,
        justifyContent: 'center' as const,
    };

    // ---------------- estados sem mapa ----------------

    if (apiLoaded && !apiConfig) {
        return (
            <View style={{ flex: 1, backgroundColor: colors.background, padding: 16 }}>
                <ApiRequiredNotice feature="As rotas" />
            </View>
        );
    }

    if (status === 'loading' || !apiLoaded) {
        return (
            <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator color={colors.primary} />
            </View>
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
            <View style={{ flex: 1, backgroundColor: colors.background, padding: 16 }}>
                <View
                    style={{
                        alignItems: 'center',
                        padding: 20,
                        marginTop: 8,
                        backgroundColor: colors.surface,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: colors.border,
                    }}
                >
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
        );
    }

    // ---------------- desenho ----------------

    const road = chosen ? mainRoad(chosen) : null;
    const originInfo = describe(origin);
    const destinationInfo = describe(destination);
    const fromMe = origin.kind === 'mine';
    const canStart = !!chosen && !tracing && fromMe && !!me;
    const destinationTracker =
        destination.kind === 'tracker' && routeTracker?.imei ? { imei: routeTracker.imei, name: routeTracker.name } : null;

    function renderSide(side: Side) {
        const info = side === 'origin' ? originInfo : destinationInfo;
        const empty = side === 'destination' && destination.kind === 'empty';

        return (
            <TouchableOpacity
                onPress={() => openWhere(side)}
                accessibilityLabel={`${side === 'origin' ? 'De' : 'Para'}: ${info.title}. Toque para trocar.`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 6 }}
            >
                <View style={{ width: 22, alignItems: 'center' }}>
                    {side === 'origin' ? (
                        <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: ME_BLUE, borderWidth: 3, borderColor: ME_BLUE_RING }} />
                    ) : (
                        <MaterialCommunityIcons name="map-marker" size={22} color={colors.primary} />
                    )}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.6, color: colors.textMuted }}>
                        {side === 'origin' ? 'DE' : 'PARA'}
                    </Text>
                    <Text
                        numberOfLines={1}
                        style={{ fontSize: 15, fontWeight: '700', color: empty ? colors.textMuted : colors.text }}
                    >
                        {info.title}
                        {info.sub && side === 'destination' && destination.kind === 'tracker' ? (
                            <Text style={{ fontWeight: '500', color: colors.textMuted }}>{` · ${info.sub}`}</Text>
                        ) : null}
                    </Text>
                    {info.sub && !(side === 'destination' && destination.kind === 'tracker') && (
                        <Text numberOfLines={1} style={{ fontSize: 12, color: colors.textMuted }}>{info.sub}</Text>
                    )}
                </View>
            </TouchableOpacity>
        );
    }

    function vehicleChip(id: RouteVehicle) {
        const data = vehicleInfo(id);
        const on = id === vehicle;
        const isDefault = id === trackerDefault;

        return (
            <TouchableOpacity
                key={id}
                onPress={() => setChosenVehicle(trackerDefault && id === trackerDefault ? null : id)}
                accessibilityLabel={`${data.name}${isDefault ? ' (padrão)' : ''}`}
                accessibilityState={{ selected: on }}
                style={{
                    height: 38,
                    paddingHorizontal: 12,
                    borderRadius: 19,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    marginRight: 8,
                    borderWidth: 1,
                    borderColor: on ? strong : colors.border,
                    backgroundColor: on ? strong : colors.surface,
                }}
            >
                <MaterialCommunityIcons name={data.icon} size={18} color={on ? '#FFF' : colors.textMuted} />
                <Text style={{ fontSize: 13, fontWeight: '700', color: on ? '#FFF' : colors.text }}>{data.name}</Text>
                {isDefault && (
                    <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: on ? '#FFF' : colors.primary }} />
                )}
            </TouchableOpacity>
        );
    }

    return (
        <View style={{ flex: 1, backgroundColor: colors.background }}>
            {/* MAPA */}
            <Map
                style={{ flex: 1 }}
                mapStyle={getMapStyleUrl(isDark)}
                androidView="texture"
                compass={false}
            >
                <Camera
                    ref={cameraRef}
                    initialViewState={{ center: pinB ?? pinA ?? BRASILIA, zoom: 13 }}
                />

                {alternatives.features.length > 0 && (
                    <GeoJSONSource id="rotas-alternativas" data={alternatives}>
                        <Layer
                            id="rotas-alternativas-borda"
                            type="line"
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{ 'line-color': '#FFFFFF', 'line-width': 9 }}
                        />
                        <Layer
                            id="rotas-alternativas-linha"
                            type="line"
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{ 'line-color': ALTERNATIVE_COLOR, 'line-width': 5 }}
                        />
                    </GeoJSONSource>
                )}

                {segments && (
                    <GeoJSONSource id="rotas-escolhida" data={segments}>
                        <Layer
                            id="rotas-escolhida-borda"
                            type="line"
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{ 'line-color': shade(colors.primary, 0.45), 'line-width': 10 }}
                        />
                        <Layer
                            id="rotas-escolhida-linha"
                            type="line"
                            filter={['!=', ['get', 'kind'], 'street']}
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{ 'line-color': resultBicycle ? CYCLE_COLOR : colors.primary, 'line-width': 6 }}
                        />
                        <Layer
                            id="rotas-escolhida-rua"
                            type="line"
                            filter={['==', ['get', 'kind'], 'street']}
                            layout={{ 'line-join': 'round' }}
                            paint={{ 'line-color': STREET_COLOR, 'line-width': 6, 'line-dasharray': [1.4, 1] }}
                        />
                    </GeoJSONSource>
                )}

                {/* Tempo de cada alternativa, no meio da linha (tocar escolhe). */}
                {!tracing &&
                    (result?.routes ?? []).map((option, index) =>
                        index === chosenIndex || option.geometry.length < 2 ? null : (
                            <Marker
                                key={option.id}
                                id={`rotas-alt-${index}`}
                                lngLat={option.geometry[Math.floor(option.geometry.length / 2)]}
                                onPress={() => setChosenIndex(index)}
                            >
                                <View
                                    style={{
                                        paddingHorizontal: 8,
                                        paddingVertical: 3,
                                        borderRadius: 10,
                                        backgroundColor: colors.surface,
                                        borderWidth: 1,
                                        borderColor: ALTERNATIVE_COLOR,
                                    }}
                                >
                                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                                        {formatDuration(option.durationS)}
                                    </Text>
                                </View>
                            </Marker>
                        )
                    )}

                {meLngLat && !(fromMe && pinA && result) && (
                    <Marker id="rotas-eu" lngLat={meLngLat}>
                        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: ME_BLUE, borderWidth: 3, borderColor: '#FFFFFF' }} />
                    </Marker>
                )}

                {pinA && (
                    <Marker id="rotas-pino-a" lngLat={pinA}>
                        <View
                            style={{
                                width: 20,
                                height: 20,
                                borderRadius: 10,
                                backgroundColor: fromMe ? ME_BLUE : colors.surface,
                                borderWidth: fromMe ? 4 : 5,
                                borderColor: fromMe ? '#FFFFFF' : ME_BLUE,
                            }}
                        />
                    </Marker>
                )}

                {pinB && (
                    <Marker id="rotas-pino-b" lngLat={pinB} anchor="bottom">
                        <View style={{ alignItems: 'center' }}>
                            <View
                                style={{
                                    paddingHorizontal: 8,
                                    paddingVertical: 2,
                                    borderRadius: 8,
                                    backgroundColor: colors.surface,
                                    marginBottom: 1,
                                    maxWidth: 160,
                                }}
                            >
                                <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '800', color: colors.text }}>
                                    {destinationInfo.title}
                                </Text>
                            </View>
                            <MaterialCommunityIcons name="map-marker" size={38} color={strong} />
                        </View>
                    </Marker>
                )}
            </Map>

            {/* DE / PARA */}
            <View
                onLayout={event => setTopHeight(event.nativeEvent.layout.height)}
                style={{
                    ...floating,
                    position: 'absolute',
                    top: 10,
                    left: 10,
                    right: 10,
                    borderRadius: 16,
                    padding: 6,
                    flexDirection: 'row',
                    alignItems: 'center',
                }}
            >
                <View style={{ flex: 1, minWidth: 0 }}>
                    {renderSide('origin')}
                    <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 40, marginRight: 4 }} />
                    {renderSide('destination')}
                </View>
                {destination.kind !== 'saved' && (
                    <TouchableOpacity
                        onPress={swap}
                        accessibilityLabel="Inverter origem e destino"
                        style={{
                            width: 40,
                            height: 40,
                            borderRadius: 20,
                            marginHorizontal: 4,
                            backgroundColor: colors.surfaceAlt,
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        <MaterialCommunityIcons name="swap-vertical" size={22} color={colors.primary} />
                    </TouchableOpacity>
                )}
            </View>

            {/* BOTÕES DA DIREITA */}
            <View style={{ position: 'absolute', right: 12, bottom: sheetHeight + 14, gap: 10 }}>
                {(chosen || (pinA && pinB)) && (
                    <TouchableOpacity onPress={fitAll} accessibilityLabel="Ver a rota inteira" style={roundButton}>
                        <MaterialCommunityIcons name="map-search-outline" size={22} color={colors.text} />
                    </TouchableOpacity>
                )}
                <TouchableOpacity onPress={centerOnMe} accessibilityLabel="Centralizar em mim" style={roundButton}>
                    {myPosition.state === 'loading' ? (
                        <ActivityIndicator color={ME_BLUE} />
                    ) : (
                        <MaterialCommunityIcons name="crosshairs-gps" size={22} color={ME_BLUE} />
                    )}
                </TouchableOpacity>
            </View>

            {/* PAINEL DE BAIXO */}
            <View
                onLayout={event => setSheetHeight(event.nativeEvent.layout.height)}
                style={{
                    ...floating,
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    borderTopLeftRadius: 22,
                    borderTopRightRadius: 22,
                    paddingHorizontal: 16,
                    paddingBottom: 12,
                    elevation: 12,
                }}
            >
                <TouchableOpacity
                    onPress={() => setSheetOpen(open => !open)}
                    accessibilityLabel={sheetOpen ? 'Recolher o painel' : 'Abrir o painel'}
                    style={{ alignItems: 'center', paddingTop: 8, paddingBottom: 8 }}
                >
                    <View style={{ width: 42, height: 5, borderRadius: 3, backgroundColor: colors.border }} />
                </TouchableOpacity>

                {destination.kind === 'empty' ? (
                    <View style={{ gap: 10, paddingBottom: 4 }}>
                        <Text style={{ fontSize: 14, color: colors.textMuted }}>
                            Escolha um rastreador, endereço, ponto no mapa ou rota salva.
                        </Text>
                        <TouchableOpacity
                            onPress={() => openWhere('destination')}
                            style={{ height: 52, borderRadius: 14, backgroundColor: strong, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
                        >
                            <MaterialCommunityIcons name="magnify" size={22} color="#FFF" />
                            <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 16 }}>Para onde?</Text>
                        </TouchableOpacity>
                    </View>
                ) : fromMe && myPosition.state === 'error' ? (
                    <View style={{ gap: 10, paddingBottom: 4 }}>
                        <Text style={{ fontSize: 14, color: colors.text }}>{myPosition.message}</Text>
                        <View style={{ flexDirection: 'row', gap: 10 }}>
                            <TouchableOpacity
                                onPress={() => void locateMe()}
                                style={{ flex: 1, height: 46, borderRadius: 12, backgroundColor: strong, alignItems: 'center', justifyContent: 'center' }}
                            >
                                <Text style={{ color: '#FFF', fontWeight: '800' }}>Tentar de novo</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={() => openWhere('origin')}
                                style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
                            >
                                <Text style={{ color: colors.text, fontWeight: '700' }}>Outro ponto de saída</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                ) : tracing || (!chosen && !traceError) ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 }}>
                        <ActivityIndicator color={colors.primary} />
                        <Text style={{ color: colors.textMuted, fontSize: 15 }}>
                            {fromMe && !me ? 'Lendo o GPS do celular…' : 'Traçando a rota…'}
                        </Text>
                    </View>
                ) : traceError || !chosen ? (
                    <View style={{ gap: 10, paddingBottom: 4 }}>
                        <Text style={{ color: '#C62828', fontSize: 14 }}>{traceError ?? 'Não foi possível traçar a rota.'}</Text>
                        <TouchableOpacity
                            onPress={() => setRefresh(n => n + 1)}
                            style={{ height: 46, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
                        >
                            <Text style={{ color: colors.text, fontWeight: '700' }}>Tentar de novo</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    <View style={{ gap: 12 }}>
                        {/* Resumo */}
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                            <View style={{ flex: 1, minWidth: 0 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
                                    <Text style={{ fontSize: 28, fontWeight: '800', color: strong }}>
                                        {formatDuration(chosen.durationS)}
                                    </Text>
                                    <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
                                        {formatMeters(chosen.distanceM)}
                                    </Text>
                                </View>
                                <Text numberOfLines={1} style={{ fontSize: 13, color: colors.textMuted }}>
                                    Chega às {arrivalTime(chosen.durationS)}
                                    {road ? ` · via ${road}` : ''}
                                </Text>
                            </View>
                            <TouchableOpacity
                                onPress={() => setPicker('steps')}
                                accessibilityLabel={`Passos da rota (${chosen.steps.length})`}
                                style={{
                                    height: 36,
                                    paddingHorizontal: 12,
                                    borderRadius: 18,
                                    backgroundColor: colors.surfaceAlt,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 6,
                                }}
                            >
                                <MaterialCommunityIcons name="format-list-numbered" size={18} color={colors.primary} />
                                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>Passos</Text>
                            </TouchableOpacity>
                        </View>

                        {sheetOpen && (
                            <>
                                {/* Ciclovia na bicicleta */}
                                {resultBicycle && chosen.cycleway && (
                                    <View style={{ gap: 4 }}>
                                        <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: STREET_COLOR }}>
                                            <View style={{ flex: chosen.cycleway.percent, backgroundColor: CYCLE_COLOR }} />
                                            <View style={{ flex: Math.max(0, 100 - chosen.cycleway.percent) }} />
                                        </View>
                                        <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                            <Text style={{ fontWeight: '700', color: CYCLE_COLOR }}>{chosen.cycleway.percent}% em ciclovia</Text>
                                            {' · '}rua {formatMeters(Math.max(0, chosen.distanceM - chosen.cycleway.distanceM))}
                                        </Text>
                                    </View>
                                )}

                                {savedDestination && (
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                        <View
                                            style={{
                                                flexDirection: 'row',
                                                padding: 3,
                                                gap: 3,
                                                borderRadius: 12,
                                                backgroundColor: colors.surfaceAlt,
                                                borderWidth: 1,
                                                borderColor: colors.border,
                                            }}
                                        >
                                            {([false, true] as const).map(back => {
                                                const on = Boolean(savedDestination.reverse) === back;

                                                return (
                                                    <TouchableOpacity
                                                        key={back ? 'volta' : 'ida'}
                                                        onPress={() => {
                                                            if (!on) setDestination({ ...savedDestination, reverse: back });
                                                        }}
                                                        accessibilityRole="button"
                                                        accessibilityState={{ selected: on }}
                                                        accessibilityLabel={back ? 'Fazer a volta' : 'Fazer a ida'}
                                                        style={{
                                                            height: 36,
                                                            paddingHorizontal: 14,
                                                            borderRadius: 9,
                                                            justifyContent: 'center',
                                                            backgroundColor: on ? colors.surface : 'transparent',
                                                        }}
                                                    >
                                                        <Text style={{ fontSize: 13, fontWeight: on ? '800' : '600', color: on ? strong : colors.textMuted }}>
                                                            {back ? 'Volta' : 'Ida'}
                                                        </Text>
                                                    </TouchableOpacity>
                                                );
                                            })}
                                        </View>
                                        <Text style={{ flex: 1, fontSize: 12, color: colors.textMuted }}>
                                            {savedDestination.source === 'history'
                                                ? 'Mesmo caminho que o rastreador fez.'
                                                : 'Mesmo caminho da rota salva.'}
                                        </Text>
                                    </View>
                                )}

                                {guideInfo?.approachM ? (
                                    <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                        O começo leva até o início da rota salva ({formatMeters(guideInfo.approachM)}).
                                    </Text>
                                ) : null}

                                {/* Opções de rota */}
                                {result && result.routes.length > 1 && (
                                    <View style={{ flexDirection: 'row', gap: 8 }}>
                                        {result.routes.map((option, index) => {
                                            const on = index === chosenIndex;
                                            const diff = Math.round((option.durationS - result.routes[0].durationS) / 60);

                                            return (
                                                <TouchableOpacity
                                                    key={option.id}
                                                    onPress={() => setChosenIndex(index)}
                                                    accessibilityState={{ selected: on }}
                                                    style={{
                                                        flex: 1,
                                                        padding: 10,
                                                        borderRadius: 12,
                                                        borderWidth: on ? 2 : 1,
                                                        borderColor: on ? colors.primary : colors.border,
                                                        backgroundColor: on ? soft(colors.primary, 0.1) : colors.surface,
                                                    }}
                                                >
                                                    <Text style={{ fontSize: 11, fontWeight: '800', color: on ? strong : colors.textMuted }}>
                                                        {optionLabel(result.routes, index).toUpperCase()}
                                                    </Text>
                                                    <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
                                                        {formatDuration(option.durationS)}
                                                    </Text>
                                                    <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                                        {formatMeters(option.distanceM)}
                                                        {index > 0 && diff > 0 ? ` · +${diff} min` : ''}
                                                    </Text>
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                )}

                                {/* Veículo e pedágio */}
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                                    {VEHICLES.map(v => vehicleChip(v.id))}
                                    {vehicleData.motorized && !savedDestination && (
                                        <TouchableOpacity
                                            onPress={() => setAvoidTolls(value => !value)}
                                            accessibilityState={{ selected: avoidTolls }}
                                            style={{
                                                height: 38,
                                                paddingHorizontal: 12,
                                                borderRadius: 19,
                                                flexDirection: 'row',
                                                alignItems: 'center',
                                                gap: 6,
                                                borderWidth: 1,
                                                borderColor: avoidTolls ? strong : colors.border,
                                                backgroundColor: avoidTolls ? soft(colors.primary, 0.14) : colors.surface,
                                            }}
                                        >
                                            <MaterialCommunityIcons
                                                name={avoidTolls ? 'checkbox-marked' : 'checkbox-blank-outline'}
                                                size={18}
                                                color={avoidTolls ? strong : colors.textMuted}
                                            />
                                            <Text style={{ fontSize: 13, fontWeight: '700', color: colors.text }}>Sem pedágio</Text>
                                        </TouchableOpacity>
                                    )}
                                </ScrollView>
                                {trackerDefault && (
                                    <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: -6 }}>
                                        ● padrão {savedDestination ? 'da rota salva' : `de ${routeTracker?.name ?? 'rastreador'}`}
                                        {chosenVehicle && chosenVehicle !== trackerDefault ? ' · a troca vale só para esta rota' : ''}
                                    </Text>
                                )}
                            </>
                        )}

                        {!fromMe && (
                            <TouchableOpacity onPress={() => setOrigin({ kind: 'mine' })}>
                                <Text style={{ fontSize: 12, color: colors.textMuted }}>
                                    A navegação segue o GPS do celular.{' '}
                                    <Text style={{ color: strong, fontWeight: '800' }}>Sair da minha localização</Text>
                                </Text>
                            </TouchableOpacity>
                        )}

                        {/* Iniciar e salvar */}
                        <View style={{ flexDirection: 'row', gap: 10 }}>
                            <TouchableOpacity
                                onPress={() => setNavigating(true)}
                                disabled={!canStart}
                                accessibilityLabel="Iniciar rota"
                                style={{
                                    flex: 1,
                                    height: 54,
                                    borderRadius: 16,
                                    backgroundColor: canStart ? strong : colors.border,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 10,
                                }}
                            >
                                <MaterialCommunityIcons name="navigation-variant" size={22} color="#FFF" />
                                <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 17 }}>Iniciar rota</Text>
                            </TouchableOpacity>
                            {!savedDestination && (
                                <TouchableOpacity
                                    onPress={() => setPicker('save')}
                                    accessibilityLabel="Salvar rota"
                                    style={{
                                        width: 54,
                                        height: 54,
                                        borderRadius: 16,
                                        borderWidth: 1,
                                        borderColor: colors.border,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}
                                >
                                    <MaterialCommunityIcons name="bookmark-outline" size={24} color={colors.text} />
                                    <Text style={{ fontSize: 10, fontWeight: '700', color: colors.textMuted }}>Salvar</Text>
                                </TouchableOpacity>
                            )}
                        </View>

                        {sheetOpen && (
                            <Text style={{ fontSize: 10, color: colors.textMuted, textAlign: 'center' }}>
                                Rotas por OpenRouteService · sem trânsito em tempo real
                            </Text>
                        )}
                    </View>
                )}
            </View>

            {/* JANELAS */}
            <DestinationModal
                visible={picker === 'where'}
                side={pickSide}
                me={me}
                trackers={trackers}
                current={pickSide === 'origin' ? origin : destination}
                onClose={() => setPicker(null)}
                onPick={pick}
                onMarkOnMap={() => setPicker('point')}
            />

            <MapPointModal
                visible={picker === 'point'}
                title={pickSide === 'origin' ? 'Ponto de saída' : 'Ponto de chegada'}
                center={picker === 'point' ? me ?? fieldPosition(destination) ?? fieldPosition(origin) : null}
                onClose={() => setPicker(null)}
                onPick={place => {
                    void addRecentPlace(place);
                    pick({ kind: 'point', place });
                }}
            />

            <StepsModal
                visible={picker === 'steps'}
                steps={chosen?.steps ?? []}
                onClose={() => setPicker(null)}
            />

            <SaveRouteModal
                visible={picker === 'save'}
                defaultName={`${originInfo.title} → ${destinationInfo.title}`}
                trackers={trackersWithImei}
                defaultTrackerId={routeTracker?.id ?? (selectedTracker?.imei ? selectedTracker.id : null)}
                onClose={() => setPicker(null)}
                onSave={handleSave}
            />

            {navigating && chosen && result && (
                <NavigationModal
                    initialRoute={chosen}
                    vehicle={result.vehicle}
                    destinationLabel={destinationInfo.title}
                    destinationTracker={destinationTracker}
                    onReroute={reroute}
                    onClose={() => {
                        setNavigating(false);
                        setRefresh(n => n + 1);
                    }}
                />
            )}
        </View>
    );
}
