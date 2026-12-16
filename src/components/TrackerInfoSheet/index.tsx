// src/components/TrackerInfoSheet/index.tsx
//
// Barra inferior do mapa com as informações do rastreador selecionado:
// situação (em movimento, parado, offline), velocidade, satélites,
// direção, ignição, bateria, sinal...
//
// Tem três posições, trocadas arrastando o cabeçalho (ou tocando nele):
// - fechada: só a alça aparece;
// - resumo: situação, velocidade e há quanto tempo veio a posição;
// - aberta: tudo, sem passar da altura máxima (os controles do topo do
//   mapa continuam livres; se não couber, o corpo rola).
//
// A altura visível sai em `visibleHeight`, para o mapa subir junto os
// botões de baixo (recentralizar, abrir no mapa externo).
//
// Dados: Tempo Real ligado neste rastreador -> posição ao vivo; senão o
// status do servidor (a cada 15 s, só com a tela aberta); sem servidor,
// a última posição exibida no mapa.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Animated,
    PanResponder,
    ScrollView,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { DrawerScreenNavigation } from '../../routes/types';

import { useTheme } from '../../contexts/ThemeContext';
import { fetchTrackerStatus, type ApiTrackerStatus } from '../../services/TrackerApiService';
import { useApiConfig } from '../../services/storage/apiConfigStorage';
import type { Tracker, TrackerLocation } from '../../types/Tracker';
import { openApiSettings } from '../../utils/apiRequired';
import { normalizeServerDate } from '../../utils/serverDate';
import {
    buildStatusChips,
    formatTimeAgo,
    STATUS_TONE_COLORS,
    type StatusChip,
} from '../../utils/trackerEvents';
import { styles } from './styles';

/** Altura visível com a barra fechada (só a alça). */
export const SHEET_CLOSED_HEIGHT = 22;

const PEEK_FALLBACK = 84;
const STATUS_REFRESH_MS = 15000;
// Velocidade a partir da qual o rastreador conta como em movimento.
const MOVING_KMH = 5;
// Posição do servidor mais velha que isso não indica movimento.
const RECENT_MS = 3 * 60 * 1000;

type SnapState = 'fechado' | 'resumo' | 'aberto';

type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

type Props = {
    tracker: Tracker;
    /** Posição exibida no mapa (cache, SMS, histórico ou ao vivo). */
    location: TrackerLocation | null;
    /** Tempo Real ligado neste rastreador. */
    live: {
        active: boolean;
        moving: boolean;
        location: TrackerLocation | null;
        tripKm: number;
    };
    /** Altura máxima da barra aberta (calculada pela tela do mapa). */
    maxHeight: number;
    /** Altura visível da barra, animada (lida pela tela do mapa). */
    visibleHeight: Animated.Value;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function formatDistance(km: number): string {
    return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace('.', ',')} km`;
}

function cardinal(degrees: number): string {
    return ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(degrees / 45) % 8];
}

function formatClock(value?: string | null): string {
    if (!value) return '';

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? ''
        : date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export default function TrackerInfoSheet({
    tracker,
    location,
    live,
    maxHeight,
    visibleHeight,
}: Props) {
    const { colors, isDark } = useTheme();
    const navigation = useNavigation<DrawerScreenNavigation>();
    const isFocused = useIsFocused();
    const { configured: apiConfigured } = useApiConfig();

    // ============================================================
    // STATUS DO SERVIDOR
    // ============================================================

    const [server, setServer] = useState<ApiTrackerStatus | null>(null);

    useEffect(() => {
        setServer(null);

        if (!apiConfigured || !tracker.imei || !isFocused) {
            return;
        }

        const imei = tracker.imei;
        let cancelled = false;

        const load = () => {
            fetchTrackerStatus(imei, 8000)
                .then(status => {
                    if (!cancelled) setServer(status);
                })
                .catch(() => {
                    // sem resposta: mantém o último status recebido
                });
        };

        load();
        const timer = setInterval(load, STATUS_REFRESH_MS);

        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [apiConfigured, tracker.imei, isFocused]);

    // "há X min" continua andando mesmo sem dado novo
    const [, setTick] = useState(0);

    useEffect(() => {
        const timer = setInterval(() => setTick(t => t + 1), 30000);

        return () => clearInterval(timer);
    }, []);

    // ============================================================
    // O QUE MOSTRAR
    // ============================================================

    const liveLocation = live.active ? live.location : null;
    const gps = server?.gps ?? null;
    const status = server?.deviceStatus;

    const speed =
        liveLocation?.speed ??
        (typeof gps?.velocidade === 'number' ? gps.velocidade : location?.speed);

    const satellites =
        liveLocation?.satellites ??
        (typeof gps?.satelites === 'number' ? gps.satelites : location?.satellites);

    const positionAt =
        liveLocation?.lastUpdate ??
        normalizeServerDate(gps?.dataUTC) ??
        location?.lastUpdate ??
        null;

    const lastSeen = server?.lastSeen ?? null;
    const online = server ? server.online === true : undefined;
    const recent = !!lastSeen && Date.now() - new Date(lastSeen).getTime() < RECENT_MS;

    const moving = live.active
        ? live.moving
        : typeof gps?.velocidade === 'number' && gps.velocidade >= MOVING_KMH && recent && online !== false;

    const situation: { label: string; tone: StatusChip['tone'] } =
        server && !online && !live.active
            ? { label: 'Offline', tone: 'danger' }
            : moving
                ? { label: 'Em movimento', tone: 'ok' }
                : status?.acc === true
                    ? { label: 'Ignição ligada', tone: 'warn' }
                    : server || live.active
                        ? { label: 'Parado', tone: 'neutral' }
                        : { label: 'Última posição', tone: 'neutral' };

    const tone = STATUS_TONE_COLORS[situation.tone];

    // ignição, alimentação, bateria, GSM... (online e satélites já
    // aparecem nos quadros)
    const chips = server
        ? buildStatusChips(online, lastSeen, status).filter(c => c.key !== 'online' && c.key !== 'sat')
        : [];

    // A velocidade fica só no resumo (cabeçalho), sempre visível.
    const tiles: { key: string; icon: IconName; label: string; value: string }[] = [];

    if (live.active) {
        tiles.push({ key: 'trip', icon: 'route', label: 'Viagem', value: formatDistance(live.tripKm) });
    }

    if (typeof satellites === 'number') {
        tiles.push({ key: 'sat', icon: 'satellite-alt', label: 'Satélites', value: String(satellites) });
    }

    if (typeof gps?.curso === 'number') {
        tiles.push({ key: 'course', icon: 'explore', label: 'Direção', value: `${cardinal(gps.curso)} · ${Math.round(gps.curso)}°` });
    }

    if (server) {
        tiles.push({
            key: 'seen',
            icon: online ? 'wifi' : 'wifi-off',
            label: 'Comunicação',
            value: online ? 'Online' : formatTimeAgo(lastSeen),
        });
    }

    tiles.push({
        key: 'position',
        icon: 'schedule',
        label: formatClock(positionAt) ? `Posição · ${formatClock(positionAt)}` : 'Posição',
        value: positionAt ? formatTimeAgo(positionAt) : '—',
    });

    // ============================================================
    // ALTURAS
    // ============================================================

    const [headerHeight, setHeaderHeight] = useState(PEEK_FALLBACK);
    const [bodyHeight, setBodyHeight] = useState(0);
    const [bodyWidth, setBodyWidth] = useState(0);

    const peek = headerHeight;
    const full = Math.max(peek, Math.min(headerHeight + bodyHeight, maxHeight));
    const bodyOverflows = headerHeight + bodyHeight > maxHeight;
    const columns = bodyWidth >= 560 ? 4 : bodyWidth >= 330 ? 3 : 2;

    // A barra tem sempre a altura "aberta" e desce (translateY) para
    // mostrar só o resumo ou a alça.
    const fullAnim = useRef(new Animated.Value(full)).current;
    const translateY = useMemo(() => Animated.subtract(fullAnim, visibleHeight), [fullAnim, visibleHeight]);

    const [snap, setSnap] = useState<SnapState>('resumo');
    const snapRef = useRef<SnapState>('resumo');

    const current = useRef(0);
    const limits = useRef({ peek, full });
    limits.current = { peek, full };

    useEffect(() => {
        const id = visibleHeight.addListener(({ value }) => {
            current.current = value;
        });

        return () => visibleHeight.removeListener(id);
    }, [visibleHeight]);

    function heightOf(state: SnapState) {
        const { peek: p, full: f } = limits.current;

        return state === 'fechado' ? SHEET_CLOSED_HEIGHT : state === 'resumo' ? p : f;
    }

    function snapTo(state: SnapState) {
        setSnap(state);
        snapRef.current = state;

        Animated.spring(visibleHeight, {
            toValue: heightOf(state),
            useNativeDriver: true,
            damping: 20,
            stiffness: 190,
            mass: 0.9,
        }).start();
    }

    // Ao abrir no mapa, e quando o conteúdo muda de altura, acomoda na
    // posição atual.
    useEffect(() => {
        fullAnim.setValue(full);
        snapTo(snapRef.current);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [full, peek]);

    // Saindo do mapa (ou sem rastreador), os botões de baixo voltam.
    useEffect(() => {
        return () => {
            Animated.timing(visibleHeight, { toValue: 0, duration: 180, useNativeDriver: true }).start();
        };
    }, [visibleHeight]);

    // ============================================================
    // ARRASTAR
    // ============================================================

    const start = useRef(0);

    const pan = useRef(
        PanResponder.create({
            onStartShouldSetPanResponder: () => true,
            onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
            onPanResponderTerminationRequest: () => false,

            onPanResponderGrant: () => {
                visibleHeight.stopAnimation();
                start.current = current.current;
            },

            onPanResponderMove: (_, g) => {
                visibleHeight.setValue(clamp(start.current - g.dy, SHEET_CLOSED_HEIGHT, limits.current.full));
            },

            onPanResponderRelease: (_, g) => {
                // Toque: fechada -> resumo -> aberta -> resumo
                if (Math.abs(g.dy) < 6 && Math.abs(g.vy) < 0.3) {
                    snapTo(snapRef.current === 'resumo' ? 'aberto' : 'resumo');
                    return;
                }

                const position = clamp(start.current - g.dy, SHEET_CLOSED_HEIGHT, limits.current.full);
                const order: SnapState[] = ['fechado', 'resumo', 'aberto'];

                if (g.vy < -0.5) {
                    snapTo(order.find(s => heightOf(s) > position + 1) ?? 'aberto');
                } else if (g.vy > 0.5) {
                    snapTo([...order].reverse().find(s => heightOf(s) < position - 1) ?? 'fechado');
                } else {
                    snapTo(order.reduce((best, s) =>
                        Math.abs(heightOf(s) - position) < Math.abs(heightOf(best) - position) ? s : best
                    ));
                }
            },

            onPanResponderTerminate: () => snapTo(snapRef.current),
        })
    ).current;

    // ============================================================
    // UI
    // ============================================================

    const updatedText = positionAt ? `Posição ${formatTimeAgo(positionAt)}` : 'Sem posição';

    return (
        <Animated.View
            style={[
                styles.sheet,
                {
                    height: full,
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    transform: [{ translateY }],
                },
            ]}
        >
            <View
                {...pan.panHandlers}
                style={styles.header}
                onLayout={e => setHeaderHeight(Math.round(e.nativeEvent.layout.height))}
                accessibilityRole="button"
                accessibilityLabel={`Informações do rastreador: ${situation.label}. Toque ou arraste para ${snap === 'aberto' ? 'recolher' : 'ver mais'}.`}
            >
                <View style={styles.handleArea}>
                    <View style={[styles.handle, { backgroundColor: colors.textMuted, opacity: 0.45 }]} />
                </View>

                <View style={styles.summary}>
                    <View style={[styles.statusPill, { backgroundColor: isDark ? tone.darkBg : tone.bg }]}>
                        <View style={[styles.statusDot, { backgroundColor: tone.fg }]} />
                        <Text style={[styles.statusText, { color: tone.fg }]} numberOfLines={1}>
                            {situation.label}
                        </Text>
                    </View>

                    <View style={styles.speedGroup}>
                        <Text style={[styles.speedValue, { color: colors.text }]}>
                            {typeof speed === 'number' ? Math.round(speed) : '—'}
                        </Text>
                        <Text style={[styles.speedUnit, { color: colors.textMuted }]}>km/h</Text>
                    </View>

                    <Text style={[styles.updated, { color: colors.textMuted }]} numberOfLines={1}>
                        {updatedText}
                    </Text>
                </View>
            </View>

            <ScrollView
                style={{ height: Math.max(0, full - headerHeight) }}
                scrollEnabled={bodyOverflows}
                showsVerticalScrollIndicator={bodyOverflows}
            >
                <View
                    style={styles.body}
                    onLayout={e => {
                        setBodyHeight(Math.round(e.nativeEvent.layout.height));
                        setBodyWidth(e.nativeEvent.layout.width);
                    }}
                >
                    <View style={styles.grid}>
                        {tiles.map(tile => (
                            <View key={tile.key} style={[styles.tile, { width: `${100 / columns}%` }]}>
                                <View style={[styles.tileInner, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                                    <View style={styles.tileLabelRow}>
                                        <MaterialIcons name={tile.icon} size={14} color={colors.primary} />
                                        <Text style={[styles.tileLabel, { color: colors.textMuted }]} numberOfLines={1}>
                                            {tile.label}
                                        </Text>
                                    </View>
                                    <Text style={[styles.tileValue, { color: colors.text }]} numberOfLines={1}>
                                        {tile.value}
                                    </Text>
                                </View>
                            </View>
                        ))}
                    </View>

                    {chips.length > 0 && (
                        <View style={styles.chips}>
                            {chips.map(chip => {
                                const c = STATUS_TONE_COLORS[chip.tone];

                                return (
                                    <View key={chip.key} style={[styles.chip, { backgroundColor: isDark ? c.darkBg : c.bg }]}>
                                        <MaterialIcons name={chip.icon as IconName} size={14} color={c.fg} />
                                        <Text style={[styles.chipText, { color: c.fg }]}>{chip.label}</Text>
                                    </View>
                                );
                            })}
                        </View>
                    )}

                    {location && (
                        <Text style={[styles.coords, { color: colors.textMuted }]}>
                            lat {location.latitude.toFixed(5)}, lon {location.longitude.toFixed(5)}
                        </Text>
                    )}

                    {!apiConfigured ? (
                        <TouchableOpacity
                            style={[styles.note, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}
                            onPress={() => openApiSettings(navigation)}
                            activeOpacity={0.8}
                        >
                            <MaterialIcons name="cloud-off" size={18} color={colors.textMuted} />
                            <Text style={[styles.noteText, { color: colors.textMuted }]}>
                                Configure a API do servidor para ver ignição, bateria e sinal em tempo real.
                            </Text>
                            <Text style={[styles.noteAction, { color: colors.primary }]}>Configurar</Text>
                        </TouchableOpacity>
                    ) : !tracker.imei ? (
                        <View style={[styles.note, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
                            <MaterialIcons name="info-outline" size={18} color={colors.textMuted} />
                            <Text style={[styles.noteText, { color: colors.textMuted }]}>
                                Sem IMEI cadastrado: aparece só a última posição recebida por SMS.
                            </Text>
                        </View>
                    ) : null}
                </View>
            </ScrollView>
        </Animated.View>
    );
}
