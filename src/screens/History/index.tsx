import React, { useCallback, useEffect, useState } from 'react';

import {
    View,
    Text,
    TouchableOpacity,
    FlatList,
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

import { eventAppearance } from '../../utils/trackerEvents';

import {
    fetchDayHistory,
    fetchDayPositions,
    fetchHistoryDays,
    fetchHistoryRoute,
    type ApiDayHistory,
    type ApiDayPosition,
    type ApiRouteDetail,
    type ApiRouteSummary,
} from '../../services/TrackerApiService';

import {
    formatDayLabel,
    shiftDay,
    summarizeDay,
    toMapPoints,
    todayKey,
} from '../../utils/dayTrack';

import type {
    Tracker,
    TrackerLocation,
} from '../../types/Tracker';

import { useTheme } from '../../contexts/ThemeContext';
import { useTrackerSelection } from '../../contexts/TrackerSelectionContext';
import { APP_GREEN } from '../../theme/colors';

import { styles } from './styles';
import { HISTORY_TABS, HistoryTabButton, type HistoryTabKey } from './components';
import { formatDistance, formatRouteDuration, formatTime, stopToLocation } from './format';

// O servidor guarda RETENCAO_DIAS = 366: hoje e os 365 dias anteriores.
const HISTORY_DAYS_BACK = 365;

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

    // Sem API configurada, o histórico não tem de onde vir.
    const { config: apiConfig, loaded: apiLoaded } = useApiConfig();

    // ============================================================
    // ESTILOS DINÂMICOS
    // ============================================================

    const containerStyle = [
        styles.container,
        isDark && styles.darkContainer,
    ];

    const emptyTextStyle = [
        styles.emptyText,
        isDark && styles.darkEmptyText,
    ];

    const folderStyle = [
        styles.folder,
        { backgroundColor: colors.surface, borderColor: colors.border },
        isDark && styles.darkFolder,
    ];

    const folderHeaderStyle = [
        styles.folderHeader,
        isDark && styles.darkFolderHeader,
    ];

    const folderHeaderTextStyle = [
        styles.folderHeaderText,
        isDark && styles.darkFolderHeaderText,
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
    // ABA "DIA"
    // ============================================================

    function renderDayTab() {
        if (!selectedTracker?.imei) {
            return (
                <Text style={emptyTextStyle}>
                    Este rastreador não tem IMEI cadastrado — o trajeto vem do servidor.
                </Text>
            );
        }

        if (apiLoaded && !apiConfig) {
            return <ApiRequiredNotice feature="As posições do trajeto do dia" />;
        }

        const summary = summarizeDay(dayPositions);
        const statStyle = [styles.dayStatValue, { color: colors.text }];
        const statLabelStyle = [styles.dayStatLabel, { color: colors.textMuted }];

        return (
            <View>
                {dayLoading ? (
                    <ActivityIndicator
                        style={{ marginTop: 20 }}
                        color={isDark ? colors.primary : undefined}
                    />
                ) : dayError ? (
                    <Text style={emptyTextStyle}>{dayError}</Text>
                ) : summary.total === 0 ? (
                    <Text style={emptyTextStyle}>
                        Nenhuma posição registrada neste dia.
                    </Text>
                ) : (
                    <>
                        <View style={styles.dayStats}>
                            <View style={[styles.dayStat, { borderColor: colors.border }]}>
                                <Text style={statStyle}>
                                    {summary.distanceKm.toFixed(1).replace('.', ',')} km
                                </Text>
                                <Text style={statLabelStyle}>percorridos</Text>
                            </View>

                            <View style={[styles.dayStat, { borderColor: colors.border }]}>
                                <Text style={statStyle}>{summary.maxSpeed} km/h</Text>
                                <Text style={statLabelStyle}>velocidade máx.</Text>
                            </View>

                            <View style={[styles.dayStat, { borderColor: colors.border }]}>
                                <Text style={statStyle}>
                                    {formatTime(summary.firstAt)}–{formatTime(summary.lastAt)}
                                </Text>
                                <Text style={statLabelStyle}>primeira e última</Text>
                            </View>
                        </View>

                        <Text style={[styles.dayNote, { color: colors.textMuted }]}>
                            {summary.total} posições
                            {summary.late > 0
                                ? ` · ${summary.late} chegaram atrasadas (sem sinal na hora) e preenchem o trajeto`
                                : ''}
                        </Text>

                        <TouchableOpacity
                            style={[
                                styles.dayMapButton,
                                { backgroundColor: colors.primary },
                                summary.total < 2 && { opacity: 0.5 },
                            ]}
                            onPress={handleShowDayOnMap}
                            disabled={summary.total < 2}
                            activeOpacity={0.85}
                        >
                            <MaterialIcons name="map" size={18} color={colors.buttonText} />
                            <Text style={[styles.dayMapButtonText, { color: colors.buttonText }]}>
                                Ver trajeto no mapa
                            </Text>
                        </TouchableOpacity>
                    </>
                )}
            </View>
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
                    <Text style={{ fontSize: 42, marginBottom: 14 }}>📜</Text>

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

                    <View style={styles.tabRow}>
                        {HISTORY_TABS.map(tab => (
                            <HistoryTabButton
                                key={tab.key}
                                icon={tab.icon}
                                label={tab.label}
                                active={activeTab === tab.key}
                                onPress={() => setActiveTab(tab.key)}
                            />
                        ))}
                    </View>

                    <View style={folderStyle}>
                        <View style={folderHeaderStyle}>
                            <MaterialIcons
                                name={
                                    activeTab === 'locations'
                                        ? 'folder-open'
                                        : activeTab === 'alerts'
                                            ? 'notifications'
                                            : activeTab === 'day'
                                                ? 'insights'
                                                : 'alt-route'
                                }
                                size={20}
                                color={colors.primary}
                            />

                            <Text style={folderHeaderTextStyle} numberOfLines={1}>
                                {activeTab === 'locations'
                                    ? `Paradas — ${selectedTracker.name}`
                                    : activeTab === 'alerts'
                                        ? `Alertas e alarmes — ${selectedTracker.name}`
                                        : activeTab === 'day'
                                            ? `Resumo do dia — ${selectedTracker.name}`
                                            : `Rotas — ${selectedTracker.name}`}
                            </Text>
                        </View>

                        {syncError && (
                            <Text
                                style={[
                                    emptyTextStyle,
                                    {
                                        fontSize: 12,
                                        marginTop: 4,
                                        marginBottom: 8,
                                    },
                                ]}
                            >
                                {syncError}
                            </Text>
                        )}

                        {activeTab === 'day' ? (
                            renderDayTab()
                        ) : !selectedTracker.imei ? (
                            <Text style={emptyTextStyle}>
                                Este rastreador não tem IMEI cadastrado — o histórico vem do servidor.
                            </Text>
                        ) : apiLoaded && !apiConfig ? (
                            <ApiRequiredNotice feature="Os dados do histórico" />
                        ) : loadingData ? (
                            <ActivityIndicator
                                style={{ marginTop: 20 }}
                                color={isDark ? colors.primary : undefined}
                            />
                        ) : dayDataError || !dayData ? (
                            <Text style={emptyTextStyle}>
                                {dayDataError ?? ''}
                            </Text>
                        ) : activeTab === 'locations' ? (
                            dayData.locations.length === 0 ? (
                                <Text style={emptyTextStyle}>
                                    Nenhuma parada registrada neste dia.
                                </Text>
                            ) : (
                                <FlatList
                                    data={dayData.locations}
                                    keyExtractor={item => item.id}
                                    renderItem={({ item }) => (
                                        <TouchableOpacity
                                            style={[
                                                styles.historyItem,
                                                isDark && styles.darkHistoryItem,
                                            ]}
                                            onPress={() => handleSelectLocation(stopToLocation(item))}
                                            activeOpacity={0.7}
                                        >
                                            <MaterialIcons
                                                name="place"
                                                size={20}
                                                color={isDark ? '#AEB8C5' : '#888'}
                                                style={{ marginRight: 8 }}
                                            />

                                            <View style={{ flex: 1 }}>
                                                <Text
                                                    style={[
                                                        styles.historyItemTitle,
                                                        isDark && styles.darkHistoryItemTitle,
                                                    ]}
                                                >
                                                    Parada às {formatTime(item.stoppedAt)}
                                                </Text>

                                                <Text
                                                    style={[
                                                        styles.historyItemCoords,
                                                        isDark && styles.darkHistoryItemCoords,
                                                    ]}
                                                >
                                                    lat {item.latitude.toFixed(5)}, lon {item.longitude.toFixed(5)}
                                                </Text>
                                            </View>

                                            <MaterialIcons
                                                name="chevron-right"
                                                size={20}
                                                color={isDark ? '#667384' : '#CCCCCC'}
                                            />
                                        </TouchableOpacity>
                                    )}
                                />
                            )
                        ) : activeTab === 'alerts' ? (
                            dayData.events.length === 0 ? (
                                <Text style={emptyTextStyle}>
                                    Nenhum alerta registrado neste dia.
                                </Text>
                            ) : (
                                <FlatList
                                    data={dayData.events}
                                    keyExtractor={item => item.id}
                                    renderItem={({ item }) => {
                                        const appearance = eventAppearance(item);
                                        const hasPosition =
                                            typeof item.latitude === 'number' &&
                                            typeof item.longitude === 'number';

                                        return (
                                            <TouchableOpacity
                                                style={[
                                                    styles.historyItem,
                                                    isDark && styles.darkHistoryItem,
                                                ]}
                                                disabled={!hasPosition}
                                                onPress={() =>
                                                    handleSelectLocation({
                                                        latitude: item.latitude as number,
                                                        longitude: item.longitude as number,
                                                        lastUpdate: item.createdAt,
                                                    })
                                                }
                                                activeOpacity={0.7}
                                            >
                                                <MaterialIcons
                                                    name={appearance.icon as any}
                                                    size={22}
                                                    color={appearance.color}
                                                    style={{ marginRight: 8 }}
                                                />

                                                <View style={{ flex: 1 }}>
                                                    <Text
                                                        style={[
                                                            styles.historyItemTitle,
                                                            isDark && styles.darkHistoryItemTitle,
                                                        ]}
                                                    >
                                                        {item.title}
                                                    </Text>

                                                    <Text
                                                        style={[
                                                            styles.historyItemCoords,
                                                            isDark && styles.darkHistoryItemCoords,
                                                        ]}
                                                    >
                                                        {item.message}
                                                    </Text>

                                                    <Text
                                                        style={[
                                                            styles.historyItemDate,
                                                            isDark && styles.darkHistoryItemDate,
                                                        ]}
                                                    >
                                                        {formatTime(item.createdAt)}
                                                    </Text>
                                                </View>

                                                {hasPosition && (
                                                    <MaterialIcons
                                                        name="chevron-right"
                                                        size={20}
                                                        color={isDark ? '#667384' : '#CCCCCC'}
                                                    />
                                                )}
                                            </TouchableOpacity>
                                        );
                                    }}
                                />
                            )
                        ) : dayData.routes.length === 0 ? (
                            <Text style={emptyTextStyle}>
                                Nenhuma rota registrada neste dia.
                            </Text>
                        ) : (
                            <FlatList
                                data={dayData.routes}
                                keyExtractor={item => item.id}
                                renderItem={({ item }) => (
                                    <TouchableOpacity
                                        style={[
                                            styles.historyItem,
                                            isDark && styles.darkHistoryItem,
                                        ]}
                                        onPress={() => handleSelectRoute(item)}
                                        disabled={openingRouteId !== null}
                                        activeOpacity={0.7}
                                    >
                                        <MaterialIcons
                                            name="alt-route"
                                            size={20}
                                            color={isDark ? '#AEB8C5' : '#888'}
                                            style={{ marginRight: 8 }}
                                        />

                                        <View style={{ flex: 1 }}>
                                            <Text
                                                style={[
                                                    styles.historyItemTitle,
                                                    isDark && styles.darkHistoryItemTitle,
                                                ]}
                                            >
                                                {formatDistance(item.distanceKm)}
                                                {item.finishedAt ? '' : ' · em andamento'}
                                            </Text>

                                            <Text
                                                style={[
                                                    styles.historyItemCoords,
                                                    isDark && styles.darkHistoryItemCoords,
                                                ]}
                                            >
                                                {formatRouteDuration(
                                                    item.startedAt,
                                                    item.finishedAt ?? new Date().toISOString()
                                                )}
                                                {' • '}máx. {item.maxSpeed} km/h
                                            </Text>

                                            <Text
                                                style={[
                                                    styles.historyItemDate,
                                                    isDark && styles.darkHistoryItemDate,
                                                ]}
                                            >
                                                {formatTime(item.startedAt)} até {item.finishedAt ? formatTime(item.finishedAt) : 'agora'}
                                            </Text>
                                        </View>

                                        {openingRouteId === item.id ? (
                                            <ActivityIndicator size="small" color={colors.primary} />
                                        ) : (
                                            <MaterialIcons
                                                name="chevron-right"
                                                size={20}
                                                color={isDark ? '#667384' : '#CCCCCC'}
                                            />
                                        )}
                                    </TouchableOpacity>
                                )}
                            />
                        )}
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
        </View>
    );
}
