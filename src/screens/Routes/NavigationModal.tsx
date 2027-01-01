// src/screens/Routes/NavigationModal.tsx
//
// Tela Rotas › "Iniciar rota": navegação guiada em tela cheia (sem o
// cabeçalho e sem as abas), seguindo o GPS do CELULAR.
//   - faixa de cima: próxima manobra, distância até ela e a seguinte;
//   - mapa inclinado, girando com o sentido do movimento; a parte já
//     percorrida fica cinza. Arrastar o mapa para de seguir e aparece
//     "Centralizar"; "Ver a rota inteira" mostra o que falta;
//   - velocidade (GPS do celular), chegada, tempo e distância restantes;
//   - saiu da rota (longe da linha por alguns segundos): aviso com
//     "Recalcular rota" (traça de novo daqui) e "Ignorar";
//   - destino = rastreador: a posição dele é consultada no servidor a
//     cada 15 s; se ele andou, a rota é refeita (no máximo 1x a cada 45 s);
//   - a tela fica acesa enquanto navega (expo-keep-awake).
// Sem voz.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Modal,
    StatusBar,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useKeepAwake } from 'expo-keep-awake';
import {
    Camera,
    GeoJSONSource,
    Layer,
    Map,
    Marker,
    type CameraRef,
} from '@maplibre/maplibre-react-native';

import { useTheme } from '../../contexts/ThemeContext';
import {
    fetchTrackerStatus,
    type LngLat,
    type RouteStep,
    type RouteVehicle,
    type TracedRoute,
} from '../../services/TrackerApiService';
import { getMapStyleUrl } from '../../utils/mapStyle';
import {
    angleDiff,
    bearingDeg,
    cumulativeM,
    distanceM,
    progressOn,
    speedKmh,
    splitLine,
    type NavigationProgress,
} from '../../utils/navigation';
import { arrivalTime, formatDuration, formatMeters, maneuverIcon, vehicleInfo } from '../../utils/routing';
import { normalizeServerDate } from '../../utils/serverDate';
import { DANGER, ME_BLUE, TRAVELED_COLOR, WARNING, shade } from './colors';
import { StepsModal } from './pickers';
import type { LatLng } from './types';

/** Longe da linha por mais que isso (ou 1,5x a precisão do GPS)... */
const OFF_ROUTE_M = 45;
/** ...durante esse tempo = saiu da rota. */
const OFF_ROUTE_MS = 6000;
/** Voltou para perto da linha. */
const BACK_ON_ROUTE_M = 25;
/** Chegou. */
const ARRIVED_M = 30;
const TRACKER_POLL_MS = 15000;
/** Rastreador de destino andou mais que isso: refaz a rota. */
const TRACKER_MOVED_M = 120;
const AUTO_REROUTE_GAP_MS = 45000;

type Fix = {
    lngLat: LngLat;
    accuracy: number | null;
    /** km/h */
    speed: number | null;
    heading: number | null;
    at: number;
};

type DestinationTracker = { imei: string; name: string };

type TrackerInfo = { lngLat: LngLat; fixAt: number | null };

/** Linha como GeoJSON; com menos de 2 pontos, coleção vazia. */
function lineFeature(coordinates: LngLat[]) {
    return {
        type: 'FeatureCollection' as const,
        features:
            coordinates.length >= 2
                ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates } }]
                : [],
    };
}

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

function ago(ms: number): string {
    const s = Math.max(0, Math.round(ms / 1000));

    if (s < 60) return `${s} s`;

    const min = Math.round(s / 60);

    return min < 60 ? `${min} min` : `${Math.round(min / 60)} h`;
}

function zoomFor(speed: number | null): number {
    if (speed === null || speed < 30) return 17;
    if (speed < 70) return 16.2;

    return 15.4;
}

export default function NavigationModal({
    initialRoute,
    vehicle,
    destinationLabel,
    destinationTracker,
    onReroute,
    onClose,
}: {
    initialRoute: TracedRoute;
    vehicle: RouteVehicle;
    destinationLabel: string;
    destinationTracker: DestinationTracker | null;
    /** Traça de novo a partir daqui (mesmo destino e veículo). */
    onReroute: (from: LatLng) => Promise<TracedRoute | null>;
    onClose: () => void;
}) {
    useKeepAwake('cava-navegacao');

    const { colors, isDark } = useTheme();
    const insets = useSafeAreaInsets();
    const { height: windowHeight } = useWindowDimensions();

    const [route, setRoute] = useState<TracedRoute>(initialRoute);
    const cum = useMemo(() => cumulativeM(route.geometry), [route]);

    const [fix, setFix] = useState<Fix | null>(null);
    const [gpsError, setGpsError] = useState<string | null>(null);
    const [progress, setProgress] = useState<NavigationProgress | null>(null);
    const [heading, setHeading] = useState(0);
    const [mapBearing, setMapBearing] = useState(0);

    const [follow, setFollow] = useState(true);
    const [offRoute, setOffRoute] = useState(false);
    const [ignored, setIgnored] = useState(false);
    const [rerouting, setRerouting] = useState(false);
    const [arrived, setArrived] = useState(false);
    const [showSteps, setShowSteps] = useState(false);

    const [trackerInfo, setTrackerInfo] = useState<TrackerInfo | null>(null);
    const [now, setNow] = useState(Date.now());

    const [bannerHeight, setBannerHeight] = useState(120);
    const [bottomHeight, setBottomHeight] = useState(180);

    const cameraRef = useRef<CameraRef>(null);
    const hint = useRef(0);
    const offSince = useRef<number | null>(null);
    const lastReroute = useRef(0);
    const reroutingRef = useRef(false);
    const lastFix = useRef<Fix | null>(null);

    const vehicleData = vehicleInfo(vehicle);
    const end = route.geometry[route.geometry.length - 1];

    // ---------------- relógio (chegada e "há N s") ----------------

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 5000);

        return () => clearInterval(timer);
    }, []);

    // ---------------- recalcular ----------------

    const reroute = useCallback(
        async (from: LngLat | null, manual: boolean) => {
            if (!from || reroutingRef.current) return;

            reroutingRef.current = true;
            setRerouting(true);
            lastReroute.current = Date.now();

            try {
                const next = await onReroute({ longitude: from[0], latitude: from[1] });

                if (next && next.geometry.length >= 2) {
                    hint.current = 0;
                    offSince.current = null;
                    setRoute(next);
                    setOffRoute(false);
                    setIgnored(false);
                    setArrived(false);
                }
            } catch (failure) {
                if (manual) {
                    Alert.alert(
                        'Não foi possível recalcular',
                        failure instanceof Error ? failure.message : 'Confira a internet e tente de novo.'
                    );
                }
            } finally {
                reroutingRef.current = false;
                setRerouting(false);
            }
        },
        [onReroute]
    );

    // ---------------- GPS do celular ----------------

    useEffect(() => {
        let subscription: Location.LocationSubscription | null = null;
        let alive = true;

        (async () => {
            try {
                const permission = await Location.requestForegroundPermissionsAsync();

                if (!alive) return;

                if (permission.status !== 'granted') {
                    setGpsError('Permita a localização do celular para navegar.');
                    return;
                }

                subscription = await Location.watchPositionAsync(
                    {
                        accuracy: Location.Accuracy.BestForNavigation,
                        timeInterval: 1000,
                        distanceInterval: 2,
                    },
                    position => {
                        const previous = lastFix.current;
                        const lngLat: LngLat = [position.coords.longitude, position.coords.latitude];
                        let speed = speedKmh(position.coords.speed);

                        // Aparelho sem velocidade: calcula pela distância entre leituras.
                        if (speed === null && previous) {
                            const dt = (position.timestamp - previous.at) / 1000;

                            if (dt > 0.5 && dt < 10) speed = (distanceM(previous.lngLat, lngLat) / dt) * 3.6;
                        }

                        const next: Fix = {
                            lngLat,
                            accuracy: position.coords.accuracy ?? null,
                            speed,
                            heading:
                                typeof position.coords.heading === 'number' && position.coords.heading >= 0
                                    ? position.coords.heading
                                    : null,
                            at: position.timestamp,
                        };

                        lastFix.current = next;
                        setFix(next);
                        setGpsError(null);
                    }
                );

                if (!alive) subscription.remove();
            } catch {
                if (alive) setGpsError('Não foi possível ler o GPS do celular.');
            }
        })();

        return () => {
            alive = false;
            subscription?.remove();
        };
    }, []);

    // ---------------- cada leitura: onde estou na rota ----------------

    useEffect(() => {
        if (!fix) return;

        const result = progressOn(route, cum, fix.lngLat, hint.current);

        if (!result) return;

        hint.current = result.projection.segment;
        setProgress(result);

        // Sentido: o GPS quando anda; parado, o da rota (não fica girando).
        const moving = (fix.speed ?? 0) > 5;
        const segment = result.projection.segment;
        const routeBearing = bearingDeg(route.geometry[segment], route.geometry[Math.min(segment + 1, route.geometry.length - 1)]);
        const onLine = result.projection.offRouteM < BACK_ON_ROUTE_M;

        setHeading(previous =>
            moving && fix.heading !== null && !onLine
                ? fix.heading
                : onLine
                    ? routeBearing
                    : previous
        );

        // Saiu da rota?
        const limit = Math.max(OFF_ROUTE_M, (fix.accuracy ?? 0) * 1.5);

        if (result.projection.offRouteM > limit) {
            if (offSince.current === null) offSince.current = fix.at;

            if (fix.at - offSince.current >= OFF_ROUTE_MS) setOffRoute(true);
        } else if (result.projection.offRouteM < BACK_ON_ROUTE_M) {
            offSince.current = null;
            setOffRoute(false);
            setIgnored(false);
        }

        // Chegou?
        if (result.remainingM < ARRIVED_M || distanceM(fix.lngLat, end) < ARRIVED_M) {
            setArrived(true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fix, route, cum]);

    // ---------------- câmera ----------------

    const puck: LngLat | null = fix
        ? progress && progress.projection.offRouteM < BACK_ON_ROUTE_M
            ? progress.projection.point
            : fix.lngLat
        : null;

    const cameraPadding = useMemo(
        () => ({
            top: Math.round(Math.max(bannerHeight + 20, windowHeight * 0.42)),
            bottom: Math.round(bottomHeight + 20),
            left: 0,
            right: 0,
        }),
        [bannerHeight, bottomHeight, windowHeight]
    );

    useEffect(() => {
        if (!follow || !puck) return;

        cameraRef.current?.easeTo({
            center: puck,
            bearing: heading,
            pitch: 50,
            zoom: zoomFor(fix?.speed ?? null),
            padding: cameraPadding,
            duration: 900,
            easing: 'linear',
        });
        // puck muda a cada leitura.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [follow, puck?.[0], puck?.[1], heading, cameraPadding]);

    function showWholeRoute() {
        setFollow(false);

        const points: LngLat[] = [
            ...(progress ? splitLine(route.geometry, progress.projection)[1] : route.geometry),
            ...(fix ? [fix.lngLat] : []),
        ];
        const bounds = boundsOf(points);

        if (bounds) {
            cameraRef.current?.fitBounds(bounds, {
                padding: { top: bannerHeight + 30, bottom: bottomHeight + 30, left: 50, right: 70 },
                bearing: 0,
                pitch: 0,
                duration: 800,
            });
        }
    }

    // ---------------- rastreador de destino ----------------

    useEffect(() => {
        if (!destinationTracker) return;

        let alive = true;

        async function poll() {
            try {
                const status = await fetchTrackerStatus(destinationTracker!.imei, 8000);
                const gps = status?.gps;

                if (!alive || !gps || !Number.isFinite(gps.latitude) || !Number.isFinite(gps.longitude)) return;
                if (gps.latitude === 0 && gps.longitude === 0) return;

                const lngLat: LngLat = [gps.longitude, gps.latitude];
                const when = normalizeServerDate(gps.dataUTC) ?? status.lastSeen ?? null;
                const fixAt = when ? Date.parse(when) : NaN;

                setTrackerInfo({ lngLat, fixAt: Number.isFinite(fixAt) ? fixAt : null });
            } catch {
                // Sem resposta: tenta na próxima.
            }
        }

        void poll();
        const timer = setInterval(poll, TRACKER_POLL_MS);

        return () => {
            alive = false;
            clearInterval(timer);
        };
    }, [destinationTracker]);

    // O rastreador andou para longe do fim da rota: refaz (sem aviso).
    useEffect(() => {
        if (!trackerInfo || !lastFix.current) return;
        if (distanceM(trackerInfo.lngLat, end) < TRACKER_MOVED_M) return;
        if (Date.now() - lastReroute.current < AUTO_REROUTE_GAP_MS) return;

        void reroute(lastFix.current.lngLat, false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [trackerInfo]);

    // ---------------- sair ----------------

    function askToClose() {
        if (arrived) {
            onClose();
            return;
        }

        Alert.alert('Encerrar a navegação?', undefined, [
            { text: 'Continuar', style: 'cancel' },
            { text: 'Encerrar', style: 'destructive', onPress: onClose },
        ]);
    }

    // ---------------- desenho ----------------

    const [traveled, remaining] = useMemo(
        () => splitLine(route.geometry, progress?.projection ?? null),
        [route, progress]
    );

    const remainingData = useMemo(() => lineFeature(remaining), [remaining]);
    const traveledData = useMemo(() => lineFeature(traveled), [traveled]);

    const remainingM = progress?.remainingM ?? route.distanceM;
    const remainingS = progress?.remainingS ?? route.durationS;
    const next: RouteStep | null = progress ? progress.next : route.steps[1] ?? null;
    const after: RouteStep | null = progress ? progress.after : route.steps[2] ?? null;
    const toNextM = progress?.toNextM ?? route.steps[0]?.distanceM ?? 0;
    const offM = progress?.projection.offRouteM ?? 0;
    const strong = shade(colors.primary);
    const stripColor = shade(colors.primary, 0.42);

    // Para voltar à rota: para que lado fica a linha?
    let backText = 'Volte para a rota';
    let backIcon: React.ComponentProps<typeof MaterialCommunityIcons>['name'] = 'arrow-u-left-top';

    if (fix && progress) {
        const diff = angleDiff(heading, bearingDeg(fix.lngLat, progress.projection.point));

        if (Math.abs(diff) > 150) {
            backText = 'Faça o retorno para voltar à rota';
            backIcon = 'arrow-u-left-top';
        } else if (diff < -30) {
            backText = 'Vire à esquerda para voltar à rota';
            backIcon = 'arrow-left-top';
        } else if (diff > 30) {
            backText = 'Vire à direita para voltar à rota';
            backIcon = 'arrow-right-top';
        } else {
            backText = 'Siga em frente para voltar à rota';
            backIcon = 'arrow-up';
        }
    }

    const showOffRoute = offRoute && !ignored && !arrived;
    const bannerColor = showOffRoute ? WARNING : strong;
    const speedText = fix?.speed !== null && fix?.speed !== undefined ? String(Math.round(fix.speed)) : '–';

    const infoParts: string[] = [];

    if (destinationTracker) {
        infoParts.push(
            trackerInfo?.fixAt ? `${destinationTracker.name} · posição de ${ago(now - trackerInfo.fixAt)} atrás` : destinationTracker.name
        );
    } else {
        infoParts.push(destinationLabel);
    }

    infoParts.push(vehicleData.name);

    if (fix?.accuracy) infoParts.push(`GPS ±${Math.round(fix.accuracy)} m`);

    const roundButton = {
        width: 48,
        height: 48,
        borderRadius: 24,
        backgroundColor: colors.surface,
        alignItems: 'center' as const,
        justifyContent: 'center' as const,
        elevation: 4,
        shadowColor: '#000',
        shadowOpacity: 0.2,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
    };

    return (
        <Modal visible animationType="fade" statusBarTranslucent onRequestClose={askToClose}>
            <StatusBar barStyle="light-content" />
            <View style={{ flex: 1, backgroundColor: colors.background }}>
                <Map
                    style={{ flex: 1 }}
                    mapStyle={getMapStyleUrl(isDark)}
                    androidView="texture"
                    compass={false}
                    onRegionWillChange={event => {
                        if (event.nativeEvent.userInteraction) setFollow(false);
                    }}
                    onRegionIsChanging={event => setMapBearing(event.nativeEvent.bearing)}
                    onRegionDidChange={event => setMapBearing(event.nativeEvent.bearing)}
                >
                    <Camera
                        ref={cameraRef}
                        initialViewState={{ center: route.geometry[0], zoom: 16, pitch: 45 }}
                    />

                    <GeoJSONSource id="nav-percorrido" data={traveledData}>
                        <Layer
                            id="nav-percorrido-linha"
                            type="line"
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{ 'line-color': TRAVELED_COLOR, 'line-width': 7 }}
                        />
                    </GeoJSONSource>

                    <GeoJSONSource id="nav-falta" data={remainingData}>
                        <Layer
                            id="nav-falta-borda"
                            type="line"
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{ 'line-color': stripColor, 'line-width': 11 }}
                        />
                        <Layer
                            id="nav-falta-linha"
                            type="line"
                            layout={{ 'line-join': 'round', 'line-cap': 'round' }}
                            paint={{ 'line-color': colors.primary, 'line-width': 7 }}
                        />
                    </GeoJSONSource>

                    <Marker id="nav-destino" lngLat={end} anchor="bottom">
                        <MaterialCommunityIcons name="flag-checkered" size={30} color={colors.text} />
                    </Marker>

                    {trackerInfo && distanceM(trackerInfo.lngLat, end) > 15 && (
                        <Marker id="nav-rastreador" lngLat={trackerInfo.lngLat}>
                            <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: colors.primary, borderWidth: 3, borderColor: '#FFF' }} />
                        </Marker>
                    )}

                    {puck && (
                        <Marker id="nav-eu" lngLat={puck}>
                            <View
                                style={{
                                    width: 44,
                                    height: 44,
                                    borderRadius: 22,
                                    backgroundColor: '#FFFFFF',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    elevation: 5,
                                    shadowColor: '#000',
                                    shadowOpacity: 0.3,
                                    shadowRadius: 4,
                                    shadowOffset: { width: 0, height: 2 },
                                    transform: [{ rotate: `${angleDiff(mapBearing, heading)}deg` }],
                                }}
                            >
                                <MaterialCommunityIcons name="navigation" size={30} color={ME_BLUE} />
                            </View>
                        </Marker>
                    )}
                </Map>

                {/* FAIXA DA MANOBRA */}
                <View
                    onLayout={event => setBannerHeight(event.nativeEvent.layout.height + insets.top)}
                    style={{ position: 'absolute', top: insets.top + 8, left: 10, right: 10 }}
                >
                    <View style={{ borderRadius: 18, overflow: 'hidden', backgroundColor: bannerColor, elevation: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 14 }}>
                            {!fix ? (
                                <>
                                    {gpsError ? (
                                        <MaterialCommunityIcons name="crosshairs-off" size={38} color="#FFF" />
                                    ) : (
                                        <ActivityIndicator color="#FFF" size="large" />
                                    )}
                                    <Text style={{ flex: 1, color: '#FFF', fontSize: 18, fontWeight: '700' }}>
                                        {gpsError ?? 'Procurando o GPS do celular…'}
                                    </Text>
                                </>
                            ) : arrived ? (
                                <>
                                    <MaterialCommunityIcons name="flag-checkered" size={42} color="#FFF" />
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ color: '#FFF', fontSize: 24, fontWeight: '800' }}>Você chegou</Text>
                                        <Text numberOfLines={1} style={{ color: '#FFF', fontSize: 15, opacity: 0.9 }}>{destinationLabel}</Text>
                                    </View>
                                </>
                            ) : showOffRoute ? (
                                <>
                                    <MaterialCommunityIcons name={backIcon} size={44} color="#FFF" />
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ color: '#FFF', fontSize: 28, fontWeight: '800' }}>{formatMeters(offM)}</Text>
                                        <Text style={{ color: '#FFF', fontSize: 17, fontWeight: '600' }}>{backText}</Text>
                                    </View>
                                </>
                            ) : (
                                <>
                                    <MaterialCommunityIcons
                                        name={next ? maneuverIcon(next.maneuver) : 'arrow-up'}
                                        size={46}
                                        color="#FFF"
                                    />
                                    <View style={{ flex: 1 }}>
                                        <Text style={{ color: '#FFF', fontSize: 30, fontWeight: '800' }}>{formatMeters(toNextM)}</Text>
                                        <Text numberOfLines={2} style={{ color: '#FFF', fontSize: 17, fontWeight: '600' }}>
                                            {next ? next.instruction : 'Siga até o destino'}
                                        </Text>
                                    </View>
                                </>
                            )}
                        </View>

                        {fix && !arrived && !showOffRoute && after && (
                            <View
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 8,
                                    paddingHorizontal: 16,
                                    paddingVertical: 8,
                                    backgroundColor: stripColor,
                                }}
                            >
                                <Text style={{ color: '#FFF', fontSize: 13, opacity: 0.85 }}>Depois</Text>
                                <MaterialCommunityIcons name={maneuverIcon(after.maneuver)} size={18} color="#FFF" />
                                <Text numberOfLines={1} style={{ flex: 1, color: '#FFF', fontSize: 14, fontWeight: '600' }}>
                                    {after.instruction}
                                </Text>
                            </View>
                        )}

                        {rerouting && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: stripColor }}>
                                <ActivityIndicator color="#FFF" size="small" />
                                <Text style={{ color: '#FFF', fontSize: 14, fontWeight: '600' }}>Recalculando a rota…</Text>
                            </View>
                        )}
                    </View>
                </View>

                {/* BOTÕES DA DIREITA */}
                <View style={{ position: 'absolute', right: 12, top: bannerHeight + 24, gap: 12 }}>
                    <TouchableOpacity onPress={showWholeRoute} accessibilityLabel="Ver a rota inteira" style={roundButton}>
                        <MaterialCommunityIcons name="map-search-outline" size={24} color={colors.text} />
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => setFollow(true)}
                        accessibilityLabel="Centralizar em mim"
                        style={roundButton}
                    >
                        <MaterialCommunityIcons name="crosshairs-gps" size={24} color={follow ? ME_BLUE : colors.text} />
                    </TouchableOpacity>
                </View>

                {/* PARTE DE BAIXO */}
                <View
                    onLayout={event => setBottomHeight(event.nativeEvent.layout.height)}
                    style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}
                    pointerEvents="box-none"
                >
                    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 12, marginBottom: 10 }} pointerEvents="box-none">
                        {/* Velocidade */}
                        <View
                            accessibilityLabel={`Velocidade: ${speedText} quilômetros por hora`}
                            style={{
                                width: 72,
                                height: 72,
                                borderRadius: 36,
                                backgroundColor: colors.surface,
                                borderWidth: 4,
                                borderColor: colors.primary,
                                alignItems: 'center',
                                justifyContent: 'center',
                                elevation: 4,
                            }}
                        >
                            <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text, lineHeight: 26 }}>{speedText}</Text>
                            <Text style={{ fontSize: 10, fontWeight: '700', color: colors.textMuted }}>km/h</Text>
                        </View>

                        {!follow && (
                            <TouchableOpacity
                                onPress={() => setFollow(true)}
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 6,
                                    height: 44,
                                    paddingHorizontal: 18,
                                    borderRadius: 22,
                                    backgroundColor: ME_BLUE,
                                    elevation: 4,
                                }}
                            >
                                <MaterialCommunityIcons name="navigation-variant" size={20} color="#FFF" />
                                <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 15 }}>Centralizar</Text>
                            </TouchableOpacity>
                        )}

                        <View style={{ width: 72 }} />
                    </View>

                    {/* Saiu da rota */}
                    {showOffRoute && (
                        <View
                            style={{
                                marginHorizontal: 12,
                                marginBottom: 10,
                                padding: 14,
                                borderRadius: 16,
                                backgroundColor: colors.surface,
                                borderLeftWidth: 5,
                                borderLeftColor: WARNING,
                                elevation: 4,
                                gap: 10,
                            }}
                        >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <MaterialCommunityIcons name="alert" size={24} color={WARNING} />
                                <View style={{ flex: 1 }}>
                                    <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>Você saiu da rota</Text>
                                    <Text style={{ fontSize: 13, color: colors.textMuted }}>{formatMeters(offM)} fora do trajeto.</Text>
                                </View>
                            </View>
                            <View style={{ flexDirection: 'row', gap: 10 }}>
                                <TouchableOpacity
                                    onPress={() => void reroute(fix?.lngLat ?? null, true)}
                                    disabled={rerouting}
                                    style={{ flex: 1, height: 44, borderRadius: 12, backgroundColor: WARNING, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}
                                >
                                    {rerouting ? (
                                        <ActivityIndicator color="#FFF" />
                                    ) : (
                                        <>
                                            <MaterialCommunityIcons name="refresh" size={18} color="#FFF" />
                                            <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 15 }}>Recalcular rota</Text>
                                        </>
                                    )}
                                </TouchableOpacity>
                                <TouchableOpacity
                                    onPress={() => setIgnored(true)}
                                    style={{ paddingHorizontal: 18, height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}
                                >
                                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>Ignorar</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}

                    {/* Resumo */}
                    <View
                        style={{
                            backgroundColor: colors.surface,
                            borderTopLeftRadius: 22,
                            borderTopRightRadius: 22,
                            paddingHorizontal: 16,
                            paddingTop: 14,
                            paddingBottom: 14 + insets.bottom,
                            gap: 10,
                            elevation: 10,
                        }}
                    >
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            <View style={{ flex: 1 }}>
                                <Text style={{ fontSize: 24, fontWeight: '800', color: strong }}>
                                    {arrived ? 'Chegou' : arrivalTime(remainingS)}
                                </Text>
                                <Text style={{ fontSize: 12, color: colors.textMuted }}>chegada</Text>
                            </View>
                            <View style={{ flex: 1, alignItems: 'center' }}>
                                <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>
                                    {arrived ? '0 min' : formatDuration(remainingS)}
                                </Text>
                                <Text style={{ fontSize: 12, color: colors.textMuted }}>restante</Text>
                            </View>
                            <View style={{ flex: 1, alignItems: 'flex-end' }}>
                                <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>
                                    {formatMeters(arrived ? 0 : remainingM)}
                                </Text>
                                <Text style={{ fontSize: 12, color: colors.textMuted }}>até o destino</Text>
                            </View>
                        </View>

                        <Text numberOfLines={1} style={{ fontSize: 12, color: colors.textMuted }}>
                            {infoParts.join(' · ')}
                        </Text>

                        <View style={{ flexDirection: 'row', gap: 10 }}>
                            <TouchableOpacity
                                onPress={() => setShowSteps(true)}
                                style={{
                                    flex: 1,
                                    height: 48,
                                    borderRadius: 14,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 8,
                                }}
                            >
                                <MaterialCommunityIcons name="format-list-numbered" size={20} color={colors.primary} />
                                <Text style={{ fontSize: 15, fontWeight: '700', color: colors.text }}>Passos</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                onPress={arrived ? onClose : askToClose}
                                style={{
                                    flex: 1,
                                    height: 48,
                                    borderRadius: 14,
                                    backgroundColor: arrived ? strong : DANGER,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    gap: 8,
                                }}
                            >
                                <MaterialCommunityIcons name={arrived ? 'check' : 'close'} size={20} color="#FFF" />
                                <Text style={{ fontSize: 15, fontWeight: '800', color: '#FFF' }}>{arrived ? 'Concluir' : 'Encerrar'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </View>
            </View>

            <StepsModal
                visible={showSteps}
                steps={route.steps.slice(progress ? progress.stepIndex + 1 : 0)}
                onClose={() => setShowSteps(false)}
            />
        </Modal>
    );
}
