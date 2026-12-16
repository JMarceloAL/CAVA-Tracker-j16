// src/screens/Reports/index.tsx
//
// Relatórios por período: totais (com comparação ao período anterior),
// médias e destaques, custo estimado de combustível, horários de uso,
// dias da semana, alertas por tipo, paradas e locais frequentes, km por
// dia e a lista de rotas — com exportação em CSV e PDF.
//
// O servidor guarda 1 ano (RETENCAO_DIAS): períodos de até 366 dias.

import React, { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { DrawerScreenNavigation } from '../../routes/types';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';

import ScreenHeader from '../../components/ScreenHeader';
import TrackerDropdown from '../../components/TrackerDropdown';
import ApiRequiredNotice from '../../components/ApiRequiredNotice';
import DayCalendarModal from '../../components/DayCalendarModal';
import FuelSettingsModal, {
    loadFuelSettings,
    type FuelSettings,
} from '../../components/FuelSettingsModal';
import { useTheme } from '../../contexts/ThemeContext';
import { useStoredTrackers } from '../../hooks/useStoredTrackers';
import { useApiConfig } from '../../services/storage/apiConfigStorage';
import {
    fetchHistoryRoute,
    fetchReport,
    type ApiReport,
    type ApiReportRoute,
    type ApiReportTotals,
} from '../../services/TrackerApiService';
import { eventAppearance } from '../../utils/trackerEvents';
import { shiftDay, toMapPoints, todayKey } from '../../utils/dayTrack';

import {
    MAX_PERIOD_DAYS,
    PERIODS,
    ROUTES_PAGE,
    WEEKDAY_LABELS,
    delta,
    eventLabel,
    formatClock,
    formatDateTime,
    formatDay,
    formatDuration,
    formatKm,
    formatMoney,
    fuelEstimate,
    periodRange,
    weekday,
    type PeriodKey,
    type Range,
} from './format';
import { buildReportCsv, buildReportPdfHtml, reportFileBaseName } from './reportExport';


export default function ReportsScreen() {
    const navigation = useNavigation<DrawerScreenNavigation<'Relatórios'>>();
    const { colors } = useTheme();
    const { trackers, selectedTracker, selectTracker } = useStoredTrackers();

    const [period, setPeriod] = useState<PeriodKey>('7d');
    const [customRange, setCustomRange] = useState<Range | null>(null);
    const [report, setReport] = useState<ApiReport | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

    // Período personalizado: escolhe a data inicial e depois a final.
    const [calendarStep, setCalendarStep] = useState<'from' | 'to' | null>(null);
    const [pendingFrom, setPendingFrom] = useState<string | null>(null);

    const [visibleRoutes, setVisibleRoutes] = useState(ROUTES_PAGE);
    const [openingRouteId, setOpeningRouteId] = useState<string | null>(null);

    const [fuel, setFuel] = useState<FuelSettings | null>(null);
    const [fuelModalOpen, setFuelModalOpen] = useState(false);

    const imei = selectedTracker?.imei ?? null;

    // A configuração entra na dependência: ao configurar (ou trocar) a
    // API, recarrega.
    const { config: apiConfig, loaded: apiLoaded } = useApiConfig();

    const load = useCallback(async () => {
        if (!imei || !apiConfig) {
            setReport(null);
            return;
        }

        const { from, to } = periodRange(period, customRange);

        setLoading(true);
        setError(null);
        setVisibleRoutes(ROUTES_PAGE);

        try {
            setReport(await fetchReport(imei, from, to));
        } catch (err) {
            setReport(null);
            setError(err instanceof Error ? err.message : 'Não foi possível gerar o relatório.');
        } finally {
            setLoading(false);
        }
    }, [imei, period, customRange, apiConfig]);

    useEffect(() => {
        void load();
    }, [load]);

    useEffect(() => {
        setFuel(null);

        if (selectedTracker) {
            void loadFuelSettings(selectedTracker.id).then(setFuel);
        }
    }, [selectedTracker]);

    // ------------------------------------------------------------
    // PERÍODO PERSONALIZADO
    // ------------------------------------------------------------

    function handleSelectPeriod(key: PeriodKey) {
        if (key === 'custom') {
            setPendingFrom(null);
            setCalendarStep('from');
            return;
        }

        setPeriod(key);
    }

    function handleCalendarSelect(date: string) {
        if (calendarStep === 'from') {
            setPendingFrom(date);
            setCalendarStep('to');
            return;
        }

        if (pendingFrom) {
            setCustomRange({ from: pendingFrom, to: date });
            setPeriod('custom');
        }

        setCalendarStep(null);
    }

    const today = todayKey();
    const firstStoredDay = shiftDay(today, -(MAX_PERIOD_DAYS - 1));
    const toMax = pendingFrom
        ? [today, shiftDay(pendingFrom, MAX_PERIOD_DAYS - 1)].sort()[0]
        : today;

    // ------------------------------------------------------------
    // ABRIR NO MAPA
    // ------------------------------------------------------------

    async function handleOpenRoute(route: ApiReportRoute) {
        if (!selectedTracker || !imei || openingRouteId) return;

        setOpeningRouteId(route.id);

        try {
            const detail = await fetchHistoryRoute(imei, route.id);

            if (!detail.points.length) {
                throw new Error('Rota sem pontos.');
            }

            // Relatórios fica no Drawer; o mapa é uma aba dentro de "Início".
            navigation.navigate('Início', {
                screen: 'MapScreen',
                params: {
                    trackerId: selectedTracker.id,
                    routePoints: toMapPoints(detail.points),
                },
            });
        } catch {
            Alert.alert('Rota indisponível', 'Não foi possível carregar os pontos desta rota do servidor.');
        } finally {
            setOpeningRouteId(null);
        }
    }

    function handleOpenPlace(latitude: number, longitude: number, lastUpdate: string) {
        if (!selectedTracker) return;

        navigation.navigate('Início', {
            screen: 'MapScreen',
            params: {
                trackerId: selectedTracker.id,
                historyLocation: { latitude, longitude, lastUpdate },
            },
        });
    }

    // ------------------------------------------------------------
    // EXPORTAÇÃO
    // ------------------------------------------------------------

    async function share(uri: string, mimeType: string) {
        if (!(await Sharing.isAvailableAsync())) {
            Alert.alert('Exportar', 'Compartilhamento não disponível neste aparelho.');
            return;
        }

        await Sharing.shareAsync(uri, { mimeType, dialogTitle: 'Exportar relatório' });
    }

    async function handleExportCsv() {
        if (!report) return;

        setExporting('csv');

        try {
            const file = new File(Paths.cache, `${reportFileBaseName(selectedTracker?.name, report)}.csv`);

            if (file.exists) {
                file.delete();
            }

            file.create();
            // BOM: o Excel reconhece os acentos (UTF-8).
            file.write('\uFEFF' + buildReportCsv(report, fuel));

            await share(file.uri, 'text/csv');
        } catch (err) {
            Alert.alert('Erro ao exportar CSV', err instanceof Error ? err.message : 'Tente novamente.');
        } finally {
            setExporting(null);
        }
    }

    async function handleExportPdf() {
        if (!report) return;

        setExporting('pdf');

        try {
            const html = buildReportPdfHtml(report, fuel, selectedTracker?.name ?? '', firstStoredDay);
            const { uri } = await Print.printToFileAsync({ html });

            await share(uri, 'application/pdf');
        } catch (err) {
            Alert.alert('Erro ao exportar PDF', err instanceof Error ? err.message : 'Tente novamente.');
        } finally {
            setExporting(null);
        }
    }

    // ------------------------------------------------------------
    // RENDER
    // ------------------------------------------------------------

    const cardStyle = {
        backgroundColor: colors.surface,
        borderRadius: 14,
        padding: 14,
        borderWidth: 1,
        borderColor: colors.border,
    };

    const sectionStyle = [cardStyle, { marginBottom: 12 }];
    const mutedStyle = { color: colors.textMuted, fontSize: 12 };
    const sectionTitleStyle = { color: colors.text, fontWeight: '700' as const, fontSize: 16, marginBottom: 8 };

    const maxDayKm = Math.max(1, ...(report?.days.map(day => day.distanceKm) ?? [0]));

    function totalCard(icon: string, value: string, label: string, compare?: string | null) {
        const up = compare?.startsWith('+') || compare === 'novo';

        return (
            <View style={[cardStyle, { width: '48%', marginBottom: 10 }]}>
                <MaterialIcons name={icon as any} size={20} color={colors.primary} />
                <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 4 }}>{value}</Text>
                <Text style={mutedStyle}>{label}</Text>
                {compare ? (
                    <Text style={[mutedStyle, { marginTop: 2, fontWeight: '700', color: up ? colors.primary : colors.textMuted }]}>
                        {compare} vs anterior
                    </Text>
                ) : null}
            </View>
        );
    }

    function statRow(label: string, value: string, onPress?: () => void, loadingRow = false) {
        const content = (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 }}>
                <Text style={{ color: colors.textMuted, flex: 1 }}>{label}</Text>
                <Text style={{ color: colors.text, fontWeight: '600', textAlign: 'right', flexShrink: 1 }}>{value}</Text>
                {onPress && (
                    loadingRow
                        ? <ActivityIndicator size="small" color={colors.primary} style={{ marginLeft: 6 }} />
                        : <MaterialIcons name="chevron-right" size={18} color={colors.textMuted} />
                )}
            </View>
        );

        return onPress ? (
            <TouchableOpacity onPress={onPress} activeOpacity={0.7} disabled={openingRouteId !== null}>
                {content}
            </TouchableOpacity>
        ) : content;
    }

    function usageBar(label: string, km: number, max: number, sub: string) {
        return (
            <View key={label} style={{ paddingVertical: 5 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ color: km ? colors.text : colors.textMuted }}>{label}</Text>
                    <Text style={{ color: km ? colors.text : colors.textMuted, fontWeight: '600' }}>
                        {km ? formatKm(km) : '—'}
                    </Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.border, marginTop: 4 }}>
                    <View
                        style={{
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: colors.primary,
                            width: `${km ? Math.max(3, (km / Math.max(1, max)) * 100) : 0}%`,
                        }}
                    />
                </View>
                {km ? <Text style={[mutedStyle, { marginTop: 3 }]}>{sub}</Text> : null}
            </View>
        );
    }

    function exportButton(kind: 'csv' | 'pdf', label: string, icon: string, onPress: () => void) {
        return (
            <TouchableOpacity
                onPress={onPress}
                disabled={exporting !== null}
                style={{
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: colors.primary,
                    borderRadius: 10,
                    paddingVertical: 11,
                    opacity: exporting && exporting !== kind ? 0.6 : 1,
                }}
            >
                {exporting === kind ? (
                    <ActivityIndicator color="#FFF" />
                ) : (
                    <>
                        <MaterialIcons name={icon as any} size={18} color="#FFF" />
                        <Text style={{ color: '#FFF', fontWeight: '700', marginLeft: 6 }}>{label}</Text>
                    </>
                )}
            </TouchableOpacity>
        );
    }

    function renderReport(data: ApiReport) {
        // Só compara se o período anterior ainda está guardado no servidor
        // (senão tudo daria "novo").
        const comparable = data.previous && data.previous.from >= firstStoredDay ? data.previous : null;
        const previous: ApiReportTotals | undefined = comparable?.totals;
        const estimate = fuelEstimate(data.totals.distanceKm, fuel);
        const longest = data.highlights?.longestRoute ?? null;
        const slowest = data.highlights?.longestDurationRoute ?? null;
        const maxPartKm = Math.max(0, ...(data.dayParts ?? []).map(part => part.distanceKm));
        const maxWeekdayKm = Math.max(0, ...(data.weekdays ?? []).map(item => item.distanceKm));

        return (
            <>
                <Text style={[mutedStyle, { marginBottom: 10 }]}>
                    {formatDay(data.from, true)} a {formatDay(data.to, true)}
                    {' · '}
                    {data.totals.activeDays} {data.totals.activeDays === 1 ? 'dia com uso' : 'dias com uso'}
                    {comparable ? `\nComparado com ${formatDay(comparable.from)} a ${formatDay(comparable.to)}` : ''}
                </Text>

                {/* Totais */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                    {totalCard('route', formatKm(data.totals.distanceKm), 'Distância percorrida', delta(data.totals.distanceKm, previous?.distanceKm))}
                    {totalCard('timer', formatDuration(data.totals.movingSeconds), 'Tempo em movimento', delta(data.totals.movingSeconds, previous?.movingSeconds))}
                    {totalCard('speed', `${data.totals.maxSpeed} km/h`, 'Velocidade máxima')}
                    {totalCard('alt-route', String(data.totals.routes), 'Rotas', delta(data.totals.routes, previous?.routes))}
                    {data.totals.events !== undefined &&
                        totalCard('notifications', String(data.totals.events), 'Alertas', delta(data.totals.events, previous?.events))}
                    {data.stops &&
                        totalCard('local-parking', formatDuration(data.stops.stoppedSeconds), `Parado (${data.stops.count} paradas)`)}
                </View>

                <View style={{ flexDirection: 'row', gap: 10, marginVertical: 12 }}>
                    {exportButton('csv', 'Exportar CSV', 'table-chart', () => void handleExportCsv())}
                    {exportButton('pdf', 'Exportar PDF', 'picture-as-pdf', () => void handleExportPdf())}
                </View>

                {/* Médias e destaques */}
                {data.averages && (
                    <View style={sectionStyle}>
                        <Text style={sectionTitleStyle}>Médias e destaques</Text>
                        {statRow('Km por dia de uso', formatKm(data.averages.kmPerActiveDay))}
                        {statRow('Velocidade média em movimento', `${data.averages.avgSpeedKmh.toFixed(0)} km/h`)}
                        {statRow('Rota média', `${formatKm(data.averages.avgRouteKm)} · ${formatDuration(data.averages.avgRouteSeconds)}`)}
                        {longest && statRow(
                            'Maior rota',
                            `${formatKm(longest.distanceKm)} · ${formatDateTime(longest.startedAt)}`,
                            () => void handleOpenRoute(longest),
                            openingRouteId === longest.id
                        )}
                        {slowest && slowest.id !== longest?.id && statRow(
                            'Rota mais demorada',
                            `${formatDuration(slowest.durationSeconds)} · ${formatDateTime(slowest.startedAt)}`,
                            () => void handleOpenRoute(slowest),
                            openingRouteId === slowest.id
                        )}
                    </View>
                )}

                {/* Custo estimado */}
                <View style={sectionStyle}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Text style={[sectionTitleStyle, { marginBottom: 0 }]}>Custo estimado</Text>
                        <TouchableOpacity onPress={() => setFuelModalOpen(true)}>
                            <Text style={{ color: colors.primary, fontWeight: '700' }}>{fuel ? 'Editar' : 'Configurar'}</Text>
                        </TouchableOpacity>
                    </View>

                    {estimate ? (
                        <>
                            <Text style={{ color: colors.text, fontSize: 22, fontWeight: '700', marginTop: 8 }}>
                                {formatMoney(estimate.cost)}
                            </Text>
                            <Text style={mutedStyle}>
                                {estimate.liters.toFixed(1).replace('.', ',')} litros · {String(fuel!.kmPerLiter).replace('.', ',')} km/l · {formatMoney(fuel!.pricePerLiter)} o litro
                            </Text>
                        </>
                    ) : (
                        <Text style={[mutedStyle, { marginTop: 6 }]}>
                            Informe o consumo do veículo e o preço do combustível para ver o gasto estimado do período.
                        </Text>
                    )}
                </View>

                {/* Horários de uso */}
                {data.dayParts && data.weekdays && (
                    <View style={sectionStyle}>
                        <Text style={sectionTitleStyle}>Horários de uso</Text>

                        {data.dayParts.map(part =>
                            usageBar(
                                part.label,
                                part.distanceKm,
                                maxPartKm,
                                `${formatDuration(part.movingSeconds)} em movimento · ${part.routes} ${part.routes === 1 ? 'rota iniciada' : 'rotas iniciadas'}`
                            )
                        )}

                        <Text style={[sectionTitleStyle, { fontSize: 14, marginTop: 12 }]}>Por dia da semana</Text>

                        {data.weekdays.map(item =>
                            usageBar(
                                WEEKDAY_LABELS[item.weekday],
                                item.distanceKm,
                                maxWeekdayKm,
                                `${formatDuration(item.movingSeconds)} em movimento · ${item.routes} ${item.routes === 1 ? 'rota' : 'rotas'}`
                            )
                        )}
                    </View>
                )}

                {/* Alertas por tipo */}
                {data.events && (
                    <View style={sectionStyle}>
                        <Text style={sectionTitleStyle}>Alertas no período ({data.events.total})</Text>

                        {data.events.byType.length === 0 ? (
                            <Text style={mutedStyle}>Nenhum alerta no período.</Text>
                        ) : (
                            data.events.byType.map(item => {
                                const appearance = eventAppearance({ type: item.type });

                                return (
                                    <View key={item.type} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
                                        <MaterialIcons name={appearance.icon as any} size={20} color={appearance.color} />
                                        <Text style={{ color: colors.text, flex: 1, marginLeft: 8 }}>
                                            {eventLabel(item.type, item.title)}
                                        </Text>
                                        <Text style={{ color: colors.text, fontWeight: '700' }}>{item.count}</Text>
                                    </View>
                                );
                            })
                        )}
                    </View>
                )}

                {/* Paradas e locais frequentes */}
                {data.stops && (
                    <View style={sectionStyle}>
                        <Text style={sectionTitleStyle}>Paradas</Text>
                        {statRow('Paradas', String(data.stops.count))}
                        {statRow('Tempo total parado', formatDuration(data.stops.stoppedSeconds))}
                        {data.stops.longest && statRow(
                            'Maior parada',
                            `${formatDuration(data.stops.longest.seconds)} · desde ${formatDateTime(data.stops.longest.startedAt)}`,
                            () => handleOpenPlace(data.stops!.longest!.latitude, data.stops!.longest!.longitude, data.stops!.longest!.startedAt)
                        )}

                        {data.stops.places.length > 0 && (
                            <Text style={[sectionTitleStyle, { fontSize: 14, marginTop: 12 }]}>Locais onde mais parou</Text>
                        )}

                        {data.stops.places.map((place, index) => (
                            <TouchableOpacity
                                key={`${place.latitude},${place.longitude}`}
                                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7 }}
                                onPress={() => handleOpenPlace(place.latitude, place.longitude, place.lastAt)}
                                activeOpacity={0.7}
                            >
                                <MaterialIcons name="place" size={20} color={colors.primary} />
                                <View style={{ flex: 1, marginLeft: 8 }}>
                                    <Text style={{ color: colors.text, fontWeight: '600' }}>
                                        Local {index + 1} · {place.count} {place.count === 1 ? 'vez' : 'vezes'}
                                    </Text>
                                    <Text style={mutedStyle}>
                                        {formatDuration(place.stoppedSeconds)} parado · lat {place.latitude.toFixed(5)}, lon {place.longitude.toFixed(5)}
                                    </Text>
                                </View>
                                <MaterialIcons name="chevron-right" size={18} color={colors.textMuted} />
                            </TouchableOpacity>
                        ))}
                    </View>
                )}

                {/* Por dia (mais recente primeiro) */}
                <View style={sectionStyle}>
                    <Text style={sectionTitleStyle}>Por dia</Text>

                    {[...data.days].reverse().map(day => (
                        <View key={day.date} style={{ paddingVertical: 7 }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                <Text style={{ color: day.routes ? colors.text : colors.textMuted }}>
                                    {formatDay(day.date)} ({weekday(day.date)})
                                </Text>
                                <Text style={{ color: day.routes ? colors.text : colors.textMuted, fontWeight: '600' }}>
                                    {day.routes ? formatKm(day.distanceKm) : '—'}
                                </Text>
                            </View>

                            {day.routes > 0 && (
                                <>
                                    <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.border, marginTop: 4 }}>
                                        <View
                                            style={{
                                                height: 6,
                                                borderRadius: 3,
                                                backgroundColor: colors.primary,
                                                width: `${Math.max(3, (day.distanceKm / maxDayKm) * 100)}%`,
                                            }}
                                        />
                                    </View>
                                    <Text style={[mutedStyle, { marginTop: 3 }]}>
                                        {formatDuration(day.movingSeconds)} em movimento · máx {day.maxSpeed} km/h · {day.routes} {day.routes === 1 ? 'rota' : 'rotas'}
                                    </Text>
                                    {day.firstDepartureAt !== undefined && (
                                        <Text style={[mutedStyle, { marginTop: 1 }]}>
                                            Saída {formatClock(day.firstDepartureAt)} · chegada {formatClock(day.lastArrivalAt)}
                                            {day.events ? ` · ${day.events} ${day.events === 1 ? 'alerta' : 'alertas'}` : ''}
                                        </Text>
                                    )}
                                </>
                            )}
                        </View>
                    ))}
                </View>

                {/* Viagens realizadas no período */}
                <View style={sectionStyle}>
                    <Text style={sectionTitleStyle}>Viagens realizadas ({data.routes.length})</Text>

                    {data.routes.length === 0 ? (
                        <Text style={mutedStyle}>Nenhuma viagem realizada no período.</Text>
                    ) : (
                        data.routes.slice(0, visibleRoutes).map(route => (
                            <TouchableOpacity
                                key={route.id}
                                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}
                                onPress={() => void handleOpenRoute(route)}
                                disabled={openingRouteId !== null}
                                activeOpacity={0.7}
                            >
                                <MaterialIcons name="alt-route" size={20} color={colors.textMuted} />
                                <View style={{ flex: 1, marginLeft: 8 }}>
                                    <Text style={{ color: colors.text, fontWeight: '600' }}>
                                        {formatKm(route.distanceKm)} · {formatDuration(route.durationSeconds)}
                                    </Text>
                                    <Text style={mutedStyle}>
                                        {formatDateTime(route.startedAt)} até {formatClock(route.finishedAt)} · máx {route.maxSpeed} km/h
                                    </Text>
                                </View>
                                {openingRouteId === route.id ? (
                                    <ActivityIndicator size="small" color={colors.primary} />
                                ) : (
                                    <MaterialIcons name="chevron-right" size={18} color={colors.textMuted} />
                                )}
                            </TouchableOpacity>
                        ))
                    )}

                    {data.routes.length > visibleRoutes && (
                        <TouchableOpacity
                            onPress={() => setVisibleRoutes(count => count + ROUTES_PAGE)}
                            style={{ alignItems: 'center', paddingVertical: 10 }}
                        >
                            <Text style={{ color: colors.primary, fontWeight: '700' }}>
                                Mostrar mais ({data.routes.length - visibleRoutes} restantes)
                            </Text>
                        </TouchableOpacity>
                    )}
                </View>
            </>
        );
    }

    return (
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
            <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
                <ScreenHeader title="Relatórios" />
            </View>

            {/* O dropdown é absoluto: fica preso a esta área, abaixo do cabeçalho,
                e o conteúdo reserva espaço para ele (paddingTop). */}
            <View style={{ flex: 1 }}>
                <TrackerDropdown
                    trackers={trackers}
                    selectedTracker={selectedTracker}
                    onSelect={selectTracker}
                />

                <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 72, paddingBottom: 40 }}>
                    {/* Período */}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                        {PERIODS.map(item => {
                            const selected = item.key === period;
                            const label =
                                item.key === 'custom' && customRange && period === 'custom'
                                    ? `${formatDay(customRange.from)} – ${formatDay(customRange.to)}`
                                    : item.label;

                            return (
                                <TouchableOpacity
                                    key={item.key}
                                    onPress={() => handleSelectPeriod(item.key)}
                                    style={{
                                        flexDirection: 'row',
                                        alignItems: 'center',
                                        paddingHorizontal: 14,
                                        paddingVertical: 7,
                                        borderRadius: 16,
                                        borderWidth: 1,
                                        borderColor: selected ? colors.primary : colors.border,
                                        backgroundColor: selected ? colors.primary : colors.surface,
                                    }}
                                >
                                    {item.key === 'custom' && (
                                        <MaterialIcons
                                            name="calendar-month"
                                            size={15}
                                            color={selected ? '#FFF' : colors.textMuted}
                                            style={{ marginRight: 4 }}
                                        />
                                    )}
                                    <Text style={{ color: selected ? '#FFF' : colors.text, fontWeight: '600' }}>
                                        {label}
                                    </Text>
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    {!selectedTracker ? (
                        <Text style={mutedStyle}>Cadastre ou selecione um rastreador.</Text>
                    ) : apiLoaded && !apiConfig ? (
                        <ApiRequiredNotice feature="Os relatórios" />
                    ) : !imei ? (
                        <Text style={mutedStyle}>Este rastreador não tem IMEI cadastrado — os relatórios vêm do servidor.</Text>
                    ) : loading || !apiLoaded ? (
                        <ActivityIndicator style={{ marginTop: 24 }} color={colors.primary} />
                    ) : error || !report ? (
                        <View style={{ alignItems: 'center', marginTop: 24 }}>
                            <Text style={[mutedStyle, { textAlign: 'center' }]}>{error ?? 'Sem dados.'}</Text>
                            <TouchableOpacity onPress={() => void load()} style={{ marginTop: 12 }}>
                                <Text style={{ color: colors.primary, fontWeight: '700' }}>Tentar novamente</Text>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        renderReport(report)
                    )}
                </ScrollView>
            </View>

            <DayCalendarModal
                visible={calendarStep !== null}
                title={calendarStep === 'to' ? 'Data final' : 'Data inicial'}
                selectedDate={calendarStep === 'to' && pendingFrom ? pendingFrom : customRange?.from ?? shiftDay(today, -6)}
                minDate={calendarStep === 'to' && pendingFrom ? pendingFrom : firstStoredDay}
                maxDate={calendarStep === 'to' ? toMax : today}
                onSelect={handleCalendarSelect}
                onClose={() => setCalendarStep(null)}
            />

            {selectedTracker && (
                <FuelSettingsModal
                    visible={fuelModalOpen}
                    trackerId={selectedTracker.id}
                    current={fuel}
                    onClose={() => setFuelModalOpen(false)}
                    onSaved={settings => {
                        setFuel(settings);
                        setFuelModalOpen(false);
                    }}
                />
            )}
        </SafeAreaView>
    );
}
