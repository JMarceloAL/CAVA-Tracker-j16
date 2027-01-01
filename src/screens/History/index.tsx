// src/screens/History/index.tsx
//
// Histórico de um rastreador, por dia (o dia escolhido vale para todas as
// abas): Localizações (paradas), Rotas (viagens, com Salvar e Refazer),
// Resumo (números e linha do dia) e Alertas. Cada aba mora num arquivo
// desta pasta; aqui ficam os dados e a navegação.

import React, { useCallback, useEffect, useMemo, useState } from 'react';

import {
    View,
    Text,
    TouchableOpacity,
    ActivityIndicator,
    Alert,
    type LayoutRectangle,
} from 'react-native';

import { getTrackers } from '../../services/storage/trackerStorage';
import type { TabScreenNavigation } from '../../routes/types';

import { useFocusEffect } from '@react-navigation/native';

import { MaterialIcons } from '@expo/vector-icons';

import { DropdownPanel } from '../../components/AnimatedDropdown';
import {
    TrackerOptionList,
    TrackerSelectorButton,
} from '../../components/TrackerDropdown';
import { styles as trackerDropdownStyles } from '../../components/TrackerDropdown/styles';

import {
    getCachedDay,
    getCachedRoute,
    saveCachedDay,
    saveCachedRoute,
} from '../../services/storage/DayHistoryStorage';

import { useApiConfig } from '../../services/storage/apiConfigStorage';
import ApiRequiredNotice from '../../components/ApiRequiredNotice';
import DayCalendarModal from '../../components/DayCalendarModal';

import { formatTimeAgo } from '../../utils/trackerEvents';

import {
    fetchDayHistory,
    fetchDayPositions,
    fetchHistoryDays,
    fetchHistoryRoute,
    fetchRoutingStatus,
    fetchSavedRoutes,
    fetchTrackerStatus,
    type ApiDayHistory,
    type ApiDayPosition,
    type ApiRouteDetail,
    type ApiRouteSummary,
    type ApiTrackerEvent,
    type SavedRoute,
    type SavedRouteList,
} from '../../services/TrackerApiService';

import {
    formatDayLabel,
    shiftDay,
    toMapPoints,
    todayKey,
} from '../../utils/dayTrack';

import type {
    Tracker,
    TrackerLocation,
} from '../../types/Tracker';

import { useTheme } from '../../contexts/ThemeContext';
import { useTrackerSelection } from '../../contexts/TrackerSelectionContext';

import { styles } from './styles';
import { EmptyText, HistoryTabBar, type HistoryTabKey } from './components';
import { stopToLocation } from './format';
import { stopsWithDuration, type StopInfo } from './dayMath';
import StopsTab from './StopsTab';
import TripsTab from './TripsTab';
import SummaryTab from './SummaryTab';
import AlertsTab from './AlertsTab';
import SaveTripModal from './SaveTripModal';

// O servidor guarda RETENCAO_DIAS = 366: hoje e os 365 dias anteriores.
const HISTORY_DAYS_BACK = 365;
/** Aviso "Rota salva" some sozinho depois disso. */
const TOAST_MS = 6000;

type TrackerStatusLine = { text: string; color: string };

type Props = {
    navigation: TabScreenNavigation<'HistoryScreen'>;
};

export default function History({ navigation }: Props) {

    // ============================================================
    // TEMA
    // ============================================================

    const { isDark, colors } = useTheme();
    const { selectedTrackerId, setSelectedTrackerId, resolveSelectedTracker } = useTrackerSelection();

    // ============================================================
    // ESTADOS
    // ============================================================

    const [trackers, setTrackers] =
        useState<Tracker[]>([]);

    const [dropdownOpen, setDropdownOpen] =
        useState(false);

    // Posição do seletor, para a lista abrir logo abaixo dele.
    const [dropdownFrame, setDropdownFrame] =
        useState<LayoutRectangle | null>(null);

    const [selectedTracker, setSelectedTracker] =
        useState<Tracker | null>(null);

    const [activeTab, setActiveTab] =
        useState<HistoryTabKey>('locations');

    // Rotas, paradas e alertas do dia escolhido — todos, sem limite.
    const [dayData, setDayData] =
        useState<ApiDayHistory | null>(null);

    const [loadingData, setLoadingData] =
        useState(false);

    const [dayDataError, setDayDataError] =
        useState<string | null>(null);

    // Aviso quando a tela mostra a cópia do dia salva no aparelho
    // (servidor fora do ar ou sem internet).
    const [syncError, setSyncError] =
        useState<string | null>(null);

    // Dia escolhido no topo: vale para TODAS as abas.
    const [dayKey, setDayKey] =
        useState<string>(todayKey());

    const [calendarOpen, setCalendarOpen] =
        useState(false);

    // Rota cujos pontos estão sendo buscados para abrir no mapa.
    const [openingRouteId, setOpeningRouteId] =
        useState<string | null>(null);

    // Conta as vezes que a tela ganhou foco: o dia de hoje muda,
    // então os dados são buscados de novo ao voltar para cá.
    const [focusCount, setFocusCount] =
        useState(0);

    const [dayPositions, setDayPositions] =
        useState<ApiDayPosition[]>([]);

    const [dayLoading, setDayLoading] =
        useState(false);

    const [dayError, setDayError] =
        useState<string | null>(null);

    // Rotas salvas do rastreador: undefined = ainda não sabe (ou sem
    // conexão), null = servidor sem a função.
    const [savedList, setSavedList] =
        useState<SavedRouteList | null | undefined>(undefined);

    const [saveTarget, setSaveTarget] =
        useState<ApiRouteSummary | null>(null);

    const [toast, setToast] =
        useState<{ text: string; saved: SavedRoute } | null>(null);

    const [statusLine, setStatusLine] =
        useState<TrackerStatusLine | null>(null);

    // Endereços das paradas só com as rotas ligadas no servidor.
    const [routingOn, setRoutingOn] =
        useState(false);

    // Sem API configurada, o histórico não tem de onde vir.
    const { config: apiConfig, loaded: apiLoaded } = useApiConfig();

    // ============================================================
    // ESTILOS DINÂMICOS
    // ============================================================

    const containerStyle = [
        styles.container,
        isDark && styles.darkContainer,
        { backgroundColor: colors.background },
    ];

    // ============================================================
    // CARREGA RASTREADORES
    // ============================================================

    useFocusEffect(
        useCallback(() => {
            loadTrackers();
            setFocusCount(count => count + 1);
        }, [])
    );

    async function loadTrackers() {
        try {
            const list = await getTrackers();

            setTrackers(list);

            if (list.length === 0) {
                setSelectedTracker(null);
                setSelectedTrackerId(null);
                setDayData(null);
                return;
            }

            const nextTracker =
                resolveSelectedTracker(list);

            if (!nextTracker) {
                setSelectedTracker(null);
                setSelectedTrackerId(null);
                setDayData(null);
                return;
            }

            const trackerToLoad = nextTracker;

            if (!selectedTracker || selectedTracker.id !== trackerToLoad.id) {
                setSelectedTracker(trackerToLoad);
                setSelectedTrackerId(trackerToLoad.id);
                await handleSelectTracker(trackerToLoad);
            }
        } catch (error) {
            console.warn(
                'Erro ao carregar rastreadores',
                error
            );
        }
    }

    // ============================================================
    // SELECIONAR RASTREADOR
    // ============================================================
    //
    // Os dados vêm do efeito "DADOS DO DIA" abaixo, que roda de novo ao
    // trocar de rastreador ou de dia.
    //

    async function handleSelectTracker(
        tracker: Tracker
    ) {
        setSelectedTracker(tracker);
        setSelectedTrackerId(tracker.id);

        setDropdownOpen(false);
    }

    // ============================================================
    // DADOS DO DIA (todas as abas)
    // ============================================================
    //
    // Rotas, paradas e alertas do dia escolhido, todos, do servidor.
    // Cada dia aberto fica salvo no aparelho: sem conexão, mostra a
    // cópia (se o dia já tiver sido aberto antes).
    //

    useEffect(() => {
        const tracker = selectedTracker;

        setDayData(null);
        setDayDataError(null);
        setSyncError(null);

        if (!tracker?.imei || !apiLoaded || !apiConfig) {
            // Sem IMEI ou sem API: o aviso aparece no lugar das listas.
            return;
        }

        const imei = tracker.imei;
        let cancelled = false;

        setLoadingData(true);

        fetchDayHistory(imei, dayKey)
            .then(data => {
                if (cancelled) return;

                setDayData(data);
                void saveCachedDay(tracker.id, data);
            })
            .catch(async () => {
                const cached = await getCachedDay(tracker.id, dayKey);

                if (cancelled) return;

                if (cached) {
                    setDayData(cached);
                    setSyncError('Sem conexão com o servidor. Mostrando a cópia deste dia salva no aparelho.');
                } else {
                    setDayDataError('Não foi possível carregar este dia do servidor.');
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoadingData(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [selectedTracker, dayKey, apiConfig, apiLoaded, focusCount]);

    // ============================================================
    // TRAJETO DO DIA
    // ============================================================
    //
    // Carrega quando a aba "Dia" está aberta, e de novo ao trocar de
    // rastreador ou de dia.
    //

    useEffect(() => {
        const imei = selectedTracker?.imei;

        if (activeTab !== 'day' || !imei || !apiConfig) {
            return;
        }

        let cancelled = false;

        setDayLoading(true);
        setDayError(null);
        setDayPositions([]);

        fetchDayPositions(imei, dayKey)
            .then(points => {
                if (!cancelled) {
                    setDayPositions(points);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setDayError('Não foi possível carregar o trajeto do servidor.');
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setDayLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [activeTab, dayKey, selectedTracker?.imei, apiConfig, focusCount]);

    function handleShowDayOnMap() {
        if (!selectedTracker || dayPositions.length < 2) {
            return;
        }

        navigation.navigate(
            'MapScreen',
            {
                trackerId:
                    selectedTracker.id,

                routePoints:
                    toMapPoints(dayPositions),
            }
        );
    }

    // ============================================================
    // ABRIR LOCALIZAÇÃO NO MAPA
    // ============================================================

    function handleSelectLocation(
        location: TrackerLocation
    ) {
        if (!selectedTracker) {
            return;
        }

        navigation.navigate(
            'MapScreen',
            {
                trackerId:
                    selectedTracker.id,

                historyLocation:
                    location,
            }
        );
    }

    // ============================================================
    // ABRIR ROTA NO MAPA
    // ============================================================

    async function handleSelectRoute(
        route: ApiRouteSummary
    ) {
        if (!selectedTracker?.imei || openingRouteId) {
            return;
        }

        setOpeningRouteId(route.id);

        let detail: ApiRouteDetail | null = null;

        try {
            detail = await fetchHistoryRoute(selectedTracker.imei, route.id);
            void saveCachedRoute(selectedTracker.id, detail);
        } catch {
            detail = await getCachedRoute(selectedTracker.id, route.id);
        } finally {
            setOpeningRouteId(null);
        }

        if (!detail || detail.points.length === 0) {
            Alert.alert(
                'Rota indisponível',
                'Não foi possível carregar os pontos desta rota do servidor.'
            );
            return;
        }

        navigation.navigate(
            'MapScreen',
            {
                trackerId:
                    selectedTracker.id,

                routePoints:
                    toMapPoints(detail.points),
            }
        );
    }

    // Dias com dados no servidor, para os pontos do calendário.
    const loadCalendarMarks = useCallback(
        async (month: string) => {
            if (!selectedTracker?.imei || !apiConfig) {
                return [];
            }

            const days = await fetchHistoryDays(selectedTracker.imei, month);

            return days.map(day => day.date);
        },
        [selectedTracker?.imei, apiConfig]
    );

    // ============================================================
    // DISTÂNCIA
    // ============================================================

    // ============================================================
    // ROTAS SALVAS, STATUS E ROTAS NO SERVIDOR
    // ============================================================

    const loadSaved = useCallback(async (imei: string) => {
        try {
            setSavedList(await fetchSavedRoutes(imei));
        } catch {
            setSavedList(undefined);
        }
    }, []);

    useEffect(() => {
        setSavedList(undefined);

        if (selectedTracker?.imei && apiConfig) {
            void loadSaved(selectedTracker.imei);
        }
    }, [selectedTracker?.imei, apiConfig, focusCount, loadSaved]);

    useEffect(() => {
        const imei = selectedTracker?.imei;

        setStatusLine(null);

        if (!imei || !apiConfig) return;

        let alive = true;

        fetchTrackerStatus(imei, 8000)
            .then(status => {
                if (!alive) return;

                if (status.online) {
                    const moving = (Number(status.gps?.velocidade) || 0) > 5;

                    setStatusLine({ text: moving ? 'Online · em movimento' : 'Online · parado', color: colors.primary });
                } else {
                    setStatusLine({ text: `Offline · visto ${formatTimeAgo(status.lastSeen)}`, color: '#8A96A3' });
                }
            })
            .catch(() => undefined);

        return () => {
            alive = false;
        };
    }, [selectedTracker?.imei, apiConfig, focusCount, colors.primary]);

    useEffect(() => {
        if (!apiConfig) {
            setRoutingOn(false);
            return;
        }

        fetchRoutingStatus()
            .then(status => setRoutingOn(Boolean(status?.configured)))
            .catch(() => setRoutingOn(false));
    }, [apiConfig]);

    useEffect(() => {
        if (!toast) return;

        const timer = setTimeout(() => setToast(null), TOAST_MS);

        return () => clearTimeout(timer);
    }, [toast]);

    const savedByTrip = useMemo(() => {
        const map: Record<string, SavedRoute> = {};

        for (const route of savedList?.routes ?? []) {
            if (route.source === 'history' && route.sourceRouteId) map[route.sourceRouteId] = route;
        }

        return map;
    }, [savedList]);

    // ============================================================
    // ROTAS: REFAZER E IR ATÉ UM PONTO
    // ============================================================

    function redo(saved: SavedRoute) {
        if (!selectedTracker?.imei) return;

        navigation.navigate('RoutesScreen', {
            savedRoute: {
                imei: selectedTracker.imei,
                routeId: saved.id,
                name: saved.name,
                start: saved.start.coordinates,
                end: saved.end.coordinates,
                vehicle: saved.vehicle,
                distanceM: saved.distanceM,
                source: saved.source,
            },
            nonce: Date.now(),
        });
    }

    function goToStop(info: StopInfo, label: string) {
        navigation.navigate('RoutesScreen', {
            destinationPlace: { latitude: info.stop.latitude, longitude: info.stop.longitude, label },
            nonce: Date.now(),
        });
    }

    function handleSaved(saved: SavedRoute, redoNow: boolean) {
        setSaveTarget(null);
        setSavedList(previous =>
            previous ? { ...previous, routes: [saved, ...previous.routes.filter(r => r.id !== saved.id)] } : previous
        );

        if (redoNow) {
            redo(saved);
        } else {
            setToast({ text: `“${saved.name}” salva`, saved });
        }
    }

    function openEvent(event: ApiTrackerEvent) {
        if (typeof event.latitude !== 'number' || typeof event.longitude !== 'number') return;

        handleSelectLocation({
            latitude: event.latitude,
            longitude: event.longitude,
            lastUpdate: event.createdAt,
        });
    }

    // ============================================================
    // CONTEÚDO DA ABA
    // ============================================================

    const today0 = todayKey();
    const routesAsc = useMemo(
        () => [...(dayData?.routes ?? [])].sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt))),
        [dayData]
    );
    const eventsAsc = useMemo(
        () => [...(dayData?.events ?? [])].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))),
        [dayData]
    );
    const stops = useMemo(
        () => stopsWithDuration(dayData?.locations ?? [], dayData?.routes ?? [], dayKey === today0),
        [dayData, dayKey, today0]
    );
    const running = routesAsc.find(r => !r.finishedAt) ?? null;

    function renderTab() {
        if (!selectedTracker) return null;

        if (!selectedTracker.imei) {
            return <EmptyText>Este rastreador não tem IMEI cadastrado — o histórico vem do servidor.</EmptyText>;
        }

        if (apiLoaded && !apiConfig) {
            return <ApiRequiredNotice feature="Os dados do histórico" />;
        }

        if (activeTab === 'day') {
            return (
                <SummaryTab
                    dayKey={dayKey}
                    day={dayData}
                    positions={dayPositions}
                    positionsLoading={dayLoading || loadingData}
                    positionsError={dayError}
                    onShowDayOnMap={handleShowDayOnMap}
                    onGoTab={setActiveTab}
                />
            );
        }

        if (loadingData) {
            return <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />;
        }

        if (dayDataError || !dayData) {
            return <EmptyText>{dayDataError ?? ''}</EmptyText>;
        }

        if (activeTab === 'locations') {
            return (
                <StopsTab
                    stops={stops}
                    movingSince={running?.startedAt ?? null}
                    addresses={routingOn}
                    onShowOnMap={info => handleSelectLocation(stopToLocation(info.stop))}
                    onGoTo={goToStop}
                />
            );
        }

        if (activeTab === 'alerts') {
            return (
                <AlertsTab
                    events={eventsAsc}
                    onOpen={openEvent}
                    onConfigure={() => navigation.navigate('Alertas e cercas')}
                />
            );
        }

        return (
            <TripsTab
                routes={routesAsc}
                savedByTrip={savedByTrip}
                canSave={Boolean(savedList)}
                openingRouteId={openingRouteId}
                onOpen={route => void handleSelectRoute(route)}
                onSave={setSaveTarget}
                onRedo={redo}
            />
        );
    }

    // ============================================================
    // RENDER
    // ============================================================

    const today = todayKey();
    const isToday = dayKey === today;
    const firstDay = shiftDay(today, -HISTORY_DAYS_BACK);

    return (
        <View style={containerStyle}>

            {/* ================================================== */}
            {/* DROPDOWN */}
            {/* ================================================== */}

            <View
                style={styles.dropdownContainer}
                onLayout={event =>
                    setDropdownFrame(
                        event.nativeEvent.layout
                    )
                }
            >

                <TrackerSelectorButton
                    tracker={selectedTracker}
                    open={dropdownOpen}
                    onPress={() => setDropdownOpen(prev => !prev)}
                    status={statusLine}
                />

            </View>

            {!selectedTracker ? (
                <View
                    style={{
                        flex: 1,
                        justifyContent: 'center',
                        alignItems: 'center',
                        padding: 32,
                    }}
                >
                    <MaterialIcons name="history" size={46} color={colors.textMuted} style={{ marginBottom: 12 }} />

                    <Text
                        style={{
                            textAlign: 'center',
                            color: isDark ? colors.text : '#1F241C',
                            fontSize: 17,
                            fontWeight: '700',
                            marginBottom: 8,
                        }}
                    >
                        Nenhum rastreador selecionado.
                    </Text>

                    <Text
                        style={{
                            textAlign: 'center',
                            color: isDark ? colors.textMuted : '#6C7D6A',
                            fontSize: 13,
                            lineHeight: 20,
                        }}
                    >
                        Selecione um rastreador no menu acima para visualizar locais e rotas salvas.
                    </Text>
                </View>
            ) : (
                <>
                    {/* Dia escolhido: vale para todas as abas */}
                    <View style={styles.dayNav}>
                        <TouchableOpacity
                            style={[
                                styles.dayNavButton,
                                { borderColor: colors.border, backgroundColor: colors.surfaceAlt },
                                dayKey <= firstDay && styles.dayNavButtonDisabled,
                            ]}
                            onPress={() => setDayKey(prev => shiftDay(prev, -1))}
                            disabled={dayKey <= firstDay}
                            accessibilityLabel="Dia anterior"
                        >
                            <MaterialIcons name="chevron-left" size={22} color={colors.text} />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.dateBarLabel}
                            onPress={() => setCalendarOpen(true)}
                            activeOpacity={0.7}
                            accessibilityLabel="Escolher o dia no calendário"
                        >
                            <Text style={[styles.dayNavLabel, { color: colors.text }]}>
                                {formatDayLabel(dayKey)}
                            </Text>
                            <Text style={[styles.dayNavSub, { color: colors.textMuted }]}>
                                {dayKey.split('-').reverse().join('/')}
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[
                                styles.dayNavButton,
                                { borderColor: colors.border, backgroundColor: colors.surfaceAlt },
                                isToday && styles.dayNavButtonDisabled,
                            ]}
                            onPress={() => setDayKey(prev => shiftDay(prev, 1))}
                            disabled={isToday}
                            accessibilityLabel="Próximo dia"
                        >
                            <MaterialIcons name="chevron-right" size={22} color={colors.text} />
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[
                                styles.todayButton,
                                isToday
                                    ? { backgroundColor: colors.primary, borderColor: colors.primary }
                                    : { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                            ]}
                            onPress={() => setDayKey(today)}
                            accessibilityLabel="Ver os dados de hoje"
                        >
                            <Text
                                style={[
                                    styles.todayButtonText,
                                    { color: isToday ? colors.buttonText : colors.text },
                                ]}
                            >
                                Hoje
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={[
                                styles.dayNavButton,
                                { borderColor: colors.border, backgroundColor: colors.surfaceAlt },
                            ]}
                            onPress={() => setCalendarOpen(true)}
                            accessibilityLabel="Abrir o calendário"
                        >
                            <MaterialIcons name="calendar-month" size={20} color={colors.primary} />
                        </TouchableOpacity>
                    </View>

                    <View style={{ marginBottom: 12 }}>
                        <HistoryTabBar
                            active={activeTab}
                            onChange={setActiveTab}
                            counts={{
                                locations: dayData?.locations.length,
                                routes: dayData?.routes.length,
                                alerts: dayData?.events.length,
                            }}
                        />
                    </View>

                    {syncError && (
                        <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 8 }}>
                            {syncError}
                        </Text>
                    )}

                    <View style={{ flex: 1 }}>
                        {renderTab()}
                    </View>
                </>
            )}

            {/* ================================================== */}
            {/* LISTA DO DROPDOWN — fica por último e absoluta para */}
            {/* sobrepor o conteúdo em vez de empurrá-lo para baixo */}
            {/* ================================================== */}

            {dropdownFrame && (

                <DropdownPanel
                    open={dropdownOpen}
                    style={[
                        trackerDropdownStyles.list,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                        styles.dropdownListFloating,
                        {
                            top: dropdownFrame.y + dropdownFrame.height + 4,
                            left: dropdownFrame.x,
                            width: dropdownFrame.width,
                        },
                    ]}
                >

                    <TrackerOptionList
                        trackers={trackers}
                        selectedId={selectedTracker?.id ?? null}
                        onSelect={tracker => void handleSelectTracker(tracker)}
                    />

                </DropdownPanel>

            )}

            <DayCalendarModal
                visible={calendarOpen}
                selectedDate={dayKey}
                minDate={firstDay}
                maxDate={today}
                loadMarks={loadCalendarMarks}
                onSelect={date => {
                    setDayKey(date);
                    setCalendarOpen(false);
                }}
                onClose={() => setCalendarOpen(false)}
            />

            {selectedTracker?.imei && (
                <SaveTripModal
                    visible={saveTarget !== null}
                    trackerId={selectedTracker.id}
                    imei={selectedTracker.imei}
                    trip={saveTarget}
                    defaultVehicle={savedList?.vehicle ?? 'carro'}
                    onClose={() => setSaveTarget(null)}
                    onSaved={handleSaved}
                />
            )}

            {toast && (
                <View
                    accessibilityLiveRegion="polite"
                    style={{
                        position: 'absolute',
                        left: 16,
                        right: 16,
                        bottom: 16,
                        minHeight: 52,
                        borderRadius: 12,
                        paddingLeft: 16,
                        paddingRight: 6,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        backgroundColor: '#1D2A1A',
                    }}
                >
                    <MaterialIcons name="check" size={20} color="#8FD14F" />
                    <Text numberOfLines={2} style={{ flex: 1, fontSize: 14, fontWeight: '600', color: '#FFFFFF' }}>
                        {toast.text}
                    </Text>
                    <TouchableOpacity
                        onPress={() => {
                            const saved = toast.saved;

                            setToast(null);
                            redo(saved);
                        }}
                        style={{ height: 44, paddingHorizontal: 10, justifyContent: 'center' }}
                    >
                        <Text style={{ fontSize: 14, fontWeight: '800', color: '#8FD14F' }}>REFAZER</Text>
                    </TouchableOpacity>
                </View>
            )}
        </View>
    );
}
