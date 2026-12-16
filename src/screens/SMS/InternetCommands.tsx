// src/screens/SMS/InternetCommands.tsx
//
// Comandos ao rastreador PELA INTERNET (via Gps-Server), sem gastar SMS.
//
// - O catálogo vem do servidor (GET /api/comandos): o app não repete a
//   lista nem as faixas de valores.
// - Consultas: livres (só a API key do app).
// - Parâmetros (configuração e controle): seção trancada com o usuário
//   e a senha do SERVIDOR. O token fica só na memória e é descartado ao
//   fechar a seção ou sair da tela.
// - O comando entra na fila do servidor; o status (na fila, enviado,
//   respondido...) chega pelo WebSocket (COMMAND). Sem WebSocket, a
//   tela consulta o servidor a cada poucos segundos.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    ActivityIndicator,
    Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { TabScreenNavigation } from '../../routes/types';

import ApiRequiredNotice from '../../components/ApiRequiredNotice';
import CollapsibleSection from '../../components/CollapsibleSection';
import Collapsible from '../../components/Collapsible';
import { RotatingChevron } from '../../components/AnimatedDropdown';
import ParamCommandModal from '../../components/ParamCommandModal';
import type { Field } from '../../components/ParamCommandModal';
import ServerLoginModal from '../../components/ServerLoginModal';
import { useTheme } from '../../contexts/ThemeContext';
import { useApiConfig } from '../../services/storage/apiConfigStorage';
import { RealtimeSocket } from '../../services/RealtimeSocket';
import {
    cancelTrackerCommand,
    closeCommandSession,
    fetchCommandCatalog,
    fetchTrackerCommand,
    fetchTrackerCommands,
    isCommandFinished,
    sendTrackerCommand,
    type ApiCommand,
    type ApiCommandDefinition,
    type ApiCommandSession,
    type ApiCommandStatus,
} from '../../services/TrackerApiService';
import type { Tracker } from '../../types/Tracker';
import { styles } from './styles';

// Ver o comentário de PendingAction em ./index.tsx.
type PendingAction = (() => void) | null;

const HISTORY_SIZE = 10;
const POLL_MS = 4000;

const STATUS_INFO: Record<ApiCommandStatus, { label: string; icon: keyof typeof MaterialIcons.glyphMap }> = {
    PENDENTE: { label: 'Na fila — sai quando o rastreador estiver conectado (até 24 h)', icon: 'schedule' },
    ENVIADO: { label: 'Enviado — aguardando a resposta do rastreador', icon: 'send' },
    RESPONDIDO: { label: 'Respondido', icon: 'check-circle' },
    SEM_RESPOSTA: { label: 'O rastreador não respondeu em 1 minuto', icon: 'error-outline' },
    EXPIRADO: { label: 'Expirou na fila (o rastreador não conectou em 24 h)', icon: 'timer-off' },
    CANCELADO: { label: 'Cancelado', icon: 'cancel' },
};

const STATUS_SHORT: Record<ApiCommandStatus, string> = {
    PENDENTE: 'Na fila',
    ENVIADO: 'Enviado',
    RESPONDIDO: 'Respondido',
    SEM_RESPOSTA: 'Sem resposta',
    EXPIRADO: 'Expirou',
    CANCELADO: 'Cancelado',
};

function formatTime(iso: string | null): string {
    if (!iso) return '';

    const date = new Date(iso);

    if (Number.isNaN(date.getTime())) return '';

    const pad = (n: number) => String(n).padStart(2, '0');

    return `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function sessionValid(session: ApiCommandSession | null): boolean {
    return !!session && Date.parse(session.expiraEm) > Date.now();
}

/** Coloca/atualiza o comando no histórico (mais recente primeiro). */
function upsertHistory(list: ApiCommand[], command: ApiCommand): ApiCommand[] {
    if (list.some(item => item.id === command.id)) {
        return list.map(item => (item.id === command.id ? command : item));
    }

    // Consultas automáticas do servidor não entram no histórico do app.
    if (command.origem === 'automatico') {
        return list;
    }

    return [command, ...list].slice(0, HISTORY_SIZE);
}

type Props = {
    tracker: Tracker | null;
};

export default function InternetCommands({ tracker }: Props) {
    const navigation = useNavigation<TabScreenNavigation<'SmsScreen'>>();
    const { isDark, colors } = useTheme();
    const { configured } = useApiConfig();

    const imei = tracker?.imei?.trim() || null;

    const [catalog, setCatalog] = useState<ApiCommandDefinition[] | null>(null);
    const [catalogError, setCatalogError] = useState<string | null>(null);

    const [sendingId, setSendingId] = useState<string | null>(null);
    const [current, setCurrent] = useState<ApiCommand | null>(null);
    const [history, setHistory] = useState<ApiCommand[]>([]);
    const [socketConnected, setSocketConnected] = useState(false);

    const [activeParam, setActiveParam] = useState<ApiCommandDefinition | null>(null);

    // Seção Parâmetros: aberta só com sessão do servidor.
    const [session, setSession] = useState<ApiCommandSession | null>(null);
    const sessionRef = useRef<ApiCommandSession | null>(null);
    const [parametrosOpen, setParametrosOpen] = useState(false);
    const [loginVisible, setLoginVisible] = useState(false);
    const [pendingAction, setPendingAction] = useState<PendingAction>(null);

    function updateSession(next: ApiCommandSession | null) {
        sessionRef.current = next;
        setSession(next);
    }

    /** Fecha a seção e encerra o token no servidor (sem esperar). */
    const lock = useCallback(() => {
        const token = sessionRef.current?.token;

        sessionRef.current = null;
        setSession(null);
        setParametrosOpen(false);

        if (token) {
            closeCommandSession(token).catch(() => {});
        }
    }, []);

    const applyUpdate = useCallback((command: ApiCommand) => {
        setCurrent(prev => (prev && prev.id === command.id ? command : prev));
        setHistory(prev => upsertHistory(prev, command));
    }, []);

    // ------------------------------------------------------------
    // CATÁLOGO
    // ------------------------------------------------------------

    const loadCatalog = useCallback(async () => {
        setCatalogError(null);

        try {
            setCatalog(await fetchCommandCatalog());
        } catch (error) {
            setCatalog(null);
            setCatalogError(
                error instanceof Error ? error.message : 'Não foi possível carregar os comandos.'
            );
        }
    }, []);

    useEffect(() => {
        if (configured) {
            loadCatalog();
        }
    }, [configured, loadCatalog]);

    // ------------------------------------------------------------
    // HISTÓRICO (troca de rastreador zera o comando em exibição)
    // ------------------------------------------------------------

    useEffect(() => {
        setCurrent(null);
        setHistory([]);

        if (!configured || !imei) {
            return;
        }

        let cancelled = false;

        fetchTrackerCommands(imei, HISTORY_SIZE)
            .then(list => {
                if (!cancelled) setHistory(list);
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [configured, imei]);

    // ------------------------------------------------------------
    // WEBSOCKET: status dos comandos em tempo real. Sair da tela
    // fecha a conexão e tranca a seção Parâmetros.
    // ------------------------------------------------------------

    useFocusEffect(
        useCallback(() => {
            if (!configured || !imei) {
                return lock;
            }

            const socket = new RealtimeSocket(imei, {
                onMessage: message => {
                    if (message.tipo === 'COMMAND' && message.comando) {
                        applyUpdate(message.comando as ApiCommand);
                    }
                },
                onStatusChange: setSocketConnected,
            });

            return () => {
                socket.close();
                setSocketConnected(false);
                lock();
            };
        }, [configured, imei, applyUpdate, lock])
    );

    // Sem WebSocket: consulta o comando em andamento de tempos em
    // tempos. Com WebSocket: uma consulta ao (re)conectar, para não
    // perder uma mudança que aconteceu com a conexão caída.
    useEffect(() => {
        if (!imei || !current || isCommandFinished(current.status)) {
            return;
        }

        const refresh = () => {
            fetchTrackerCommand(imei, current.id).then(applyUpdate).catch(() => {});
        };

        if (socketConnected) {
            refresh();
            return;
        }

        const timer = setInterval(refresh, POLL_MS);

        return () => clearInterval(timer);
    }, [imei, current?.id, current?.status, socketConnected, applyUpdate]);

    // ------------------------------------------------------------
    // ENVIO
    // ------------------------------------------------------------

    function requestLogin(action: () => void) {
        setPendingAction(() => action);
        setLoginVisible(true);
    }

    function handleLoginSuccess(next: ApiCommandSession) {
        updateSession(next);
        setLoginVisible(false);

        if (pendingAction) {
            pendingAction();
            setPendingAction(null);
        }
    }

    function handleLoginCancel() {
        setLoginVisible(false);
        setPendingAction(null);
    }

    async function send(def: ApiCommandDefinition, parametros: Record<string, number> = {}) {
        if (!imei) return;

        const isProtected = def.grupo !== 'consulta';

        setSendingId(def.id);

        try {
            const command = await sendTrackerCommand(
                imei,
                def.id,
                parametros,
                isProtected ? sessionRef.current?.token : null
            );

            setCurrent(command);
            setHistory(prev => upsertHistory(prev, command));
        } catch (error: any) {
            // Token venceu (15 min) ou o servidor reiniciou: entra de
            // novo e manda o mesmo comando.
            if (error?.data?.exigeLogin) {
                updateSession(null);
                requestLogin(() => send(def, parametros));
                return;
            }

            Alert.alert(
                'Erro ao enviar comando',
                error instanceof Error ? error.message : 'Erro desconhecido'
            );
        } finally {
            setSendingId(null);
        }
    }

    function confirmAndSend(def: ApiCommandDefinition, parametros: Record<string, number> = {}) {
        if (!def.perigoso) {
            send(def, parametros);
            return;
        }

        Alert.alert(
            '⚠️ Atenção',
            `${def.titulo}?${def.descricao ? `\n\n${def.descricao}` : ''}`,
            [
                { text: 'Não', style: 'cancel' },
                { text: 'Sim', style: 'destructive', onPress: () => send(def, parametros) },
            ]
        );
    }

    function handlePress(def: ApiCommandDefinition) {
        if (def.parametros.length > 0) {
            setActiveParam(def);
            return;
        }

        confirmAndSend(def);
    }

    // Memorizado: o ParamCommandModal recarrega os valores quando
    // `fields` muda de referência.
    const paramFields = useMemo<Field[]>(
        () =>
            (activeParam?.parametros ?? []).map(param => ({
                key: param.nome,
                label: `${param.rotulo} (${param.min} a ${param.max})`,
                keyboardType: 'numeric',
                defaultValue: String(param.padrao),
                hint: param.ajuda,
            })),
        [activeParam]
    );

    function handleParamSubmit(values: Record<string, string>) {
        const def = activeParam;

        if (!def) return;

        const parametros: Record<string, number> = {};

        for (const param of def.parametros) {
            const value = Number(String(values[param.nome] ?? '').trim());

            if (!Number.isInteger(value) || value < param.min || value > param.max) {
                Alert.alert(
                    'Valor inválido',
                    `${param.rotulo}: use um número inteiro entre ${param.min} e ${param.max}.`
                );
                return;
            }

            parametros[param.nome] = value;
        }

        setActiveParam(null);
        confirmAndSend(def, parametros);
    }

    async function handleCancelCommand(command: ApiCommand) {
        if (!imei) return;

        try {
            applyUpdate(await cancelTrackerCommand(imei, command.id));
        } catch (error) {
            Alert.alert(
                'Não foi possível cancelar',
                error instanceof Error ? error.message : 'Erro desconhecido'
            );
        }
    }

    function handleToggleParametros() {
        if (parametrosOpen) {
            lock();
            return;
        }

        if (sessionValid(sessionRef.current)) {
            setParametrosOpen(true);
            return;
        }

        requestLogin(() => setParametrosOpen(true));
    }

    // ------------------------------------------------------------
    // RENDER
    // ------------------------------------------------------------

    const primaryActionStyle = { backgroundColor: colors.primary };
    const destructiveActionStyle = { backgroundColor: '#D95C5C' };
    const cardStyle = [styles.responseBox, isDark && styles.darkResponseBox];

    if (!configured) {
        return <ApiRequiredNotice feature="Os comandos pela internet" />;
    }

    if (!tracker) {
        return (
            <Text style={[styles.noticeText, { color: colors.textMuted }]}>
                Selecione um rastreador.
            </Text>
        );
    }

    if (!imei) {
        return (
            <View style={[styles.noticeBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <MaterialIcons name="info-outline" size={24} color={colors.primary} />
                <Text style={[styles.noticeText, { color: colors.text }]}>
                    Este rastreador não tem IMEI cadastrado. O IMEI é necessário para mandar
                    comandos pela internet — ou use a aba SMS.
                </Text>
                <TouchableOpacity
                    style={[styles.unlockButton, primaryActionStyle]}
                    onPress={() => navigation.navigate('HomeScreen', { editTrackerId: tracker.id })}
                    activeOpacity={0.85}
                >
                    <Text style={styles.unlockButtonText}>Editar rastreador</Text>
                </TouchableOpacity>
            </View>
        );
    }

    if (!catalog) {
        return (
            <View style={styles.noticeBox}>
                {catalogError ? (
                    <>
                        <Text style={[styles.noticeText, { color: colors.text }]}>{catalogError}</Text>
                        <TouchableOpacity
                            style={[styles.unlockButton, primaryActionStyle]}
                            onPress={loadCatalog}
                            activeOpacity={0.85}
                        >
                            <Text style={styles.unlockButtonText}>Tentar de novo</Text>
                        </TouchableOpacity>
                    </>
                ) : (
                    <ActivityIndicator color={colors.primary} />
                )}
            </View>
        );
    }

    const consultas = catalog.filter(def => def.grupo === 'consulta');
    const configuracoes = catalog.filter(def => def.grupo === 'configuracao');
    const controles = catalog.filter(def => def.grupo === 'controle');

    function renderButton(def: ApiCommandDefinition) {
        return (
            <TouchableOpacity
                key={def.id}
                style={[styles.listButton, def.perigoso ? destructiveActionStyle : primaryActionStyle]}
                onPress={() => handlePress(def)}
                disabled={sendingId !== null}
                activeOpacity={0.85}
            >
                {sendingId === def.id ? (
                    <ActivityIndicator size="small" color="#fff" />
                ) : (
                    <Text style={styles.buttonText}>{def.titulo}</Text>
                )}
            </TouchableOpacity>
        );
    }

    const currentInfo = current ? STATUS_INFO[current.status] : null;

    return (
        <>
            {current && currentInfo && (
                <View style={cardStyle}>
                    <View style={styles.responseHeader}>
                        <MaterialIcons name={currentInfo.icon} size={16} color={colors.primary} />
                        <Text style={[styles.responseCommand, isDark && styles.darkResponseCommand]}>
                            {current.titulo} · {current.texto}
                        </Text>
                    </View>

                    <View style={styles.statusRow}>
                        {!isCommandFinished(current.status) && (
                            <ActivityIndicator size="small" color={colors.primary} />
                        )}
                        <Text style={[styles.statusText, { color: colors.text }]}>
                            {currentInfo.label}
                        </Text>
                    </View>

                    {current.resposta ? (
                        <Text style={[styles.responseText, isDark && styles.darkResponseText]}>
                            {current.resposta}
                        </Text>
                    ) : null}

                    <Text style={[styles.metaText, { color: colors.textMuted }]}>
                        {formatTime(current.criadoEm)}
                        {current.solicitante ? ` · por ${current.solicitante}` : ''}
                        {socketConnected ? '' : ' · atualizando a cada poucos segundos'}
                    </Text>

                    {current.status === 'PENDENTE' && (
                        <TouchableOpacity onPress={() => handleCancelCommand(current)}>
                            <Text style={styles.cancelLink}>Cancelar comando</Text>
                        </TouchableOpacity>
                    )}
                </View>
            )}

            <CollapsibleSection title="Consultas" defaultOpen>
                <View style={styles.list}>{consultas.map(renderButton)}</View>
            </CollapsibleSection>

            {/* PARÂMETROS — trancada com o login do servidor */}
            <View
                style={[
                    styles.protectedSectionContainer,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
            >
                <TouchableOpacity
                    style={styles.protectedSectionHeader}
                    onPress={handleToggleParametros}
                    activeOpacity={0.8}
                >
                    <View style={styles.protectedSectionHeaderTitleGroup}>
                        <Text style={[styles.protectedSectionHeaderText, { color: colors.text }]}>
                            Parâmetros
                        </Text>

                        <MaterialIcons
                            name={parametrosOpen ? 'lock-open' : 'lock-outline'}
                            size={16}
                            color={colors.textMuted}
                            style={styles.protectedSectionLockIcon}
                        />
                    </View>

                    <RotatingChevron open={parametrosOpen}>
                        <Text style={[styles.protectedSectionChevron, { color: colors.textMuted }]}>▼</Text>
                    </RotatingChevron>
                </TouchableOpacity>

                <Collapsible open={parametrosOpen}>
                    <View style={styles.protectedSectionContent}>
                        {session && (
                            <Text style={[styles.metaText, { color: colors.textMuted, marginTop: 0, marginBottom: 10 }]}>
                                Conectado como {session.usuario} até {formatTime(session.expiraEm).slice(-5)}
                            </Text>
                        )}

                        <View style={styles.list}>{configuracoes.map(renderButton)}</View>

                        <Text style={[styles.groupLabel, { color: colors.textMuted }]}>Controle</Text>

                        <View style={styles.list}>{controles.map(renderButton)}</View>
                    </View>
                </Collapsible>
            </View>

            {history.length > 0 && (
                <CollapsibleSection title="Últimos comandos">
                    {history.map(command => (
                        <TouchableOpacity
                            key={command.id}
                            style={[styles.historyItem, { borderColor: colors.border }]}
                            onPress={() => setCurrent(command)}
                            activeOpacity={0.7}
                        >
                            <View style={{ flex: 1 }}>
                                <Text style={[styles.historyTitle, { color: colors.text }]}>
                                    {command.titulo}
                                </Text>
                                <Text style={[styles.metaText, { color: colors.textMuted, marginTop: 2 }]}>
                                    {formatTime(command.criadoEm)}
                                    {command.solicitante ? ` · ${command.solicitante}` : ''}
                                </Text>
                            </View>

                            <Text style={[styles.historyStatus, { color: colors.textMuted }]}>
                                {STATUS_SHORT[command.status]}
                            </Text>
                        </TouchableOpacity>
                    ))}
                </CollapsibleSection>
            )}

            {activeParam && (
                <ParamCommandModal
                    visible
                    title={activeParam.titulo}
                    fields={paramFields}
                    onClose={() => setActiveParam(null)}
                    onSubmit={handleParamSubmit}
                />
            )}

            <ServerLoginModal
                visible={loginVisible}
                onClose={handleLoginCancel}
                onSuccess={handleLoginSuccess}
            />
        </>
    );
}
