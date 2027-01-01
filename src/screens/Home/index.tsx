import React, { useCallback, useEffect, useState } from 'react';

import {
    Alert,
    FlatList,
    Text,
    TouchableOpacity,
    View,
} from 'react-native';

import { TrackerService } from '../../services/Trackerservice';

import { MaterialIcons } from '@expo/vector-icons';
import { getTrackers, saveTrackers as persistTrackers } from '../../services/storage/trackerStorage';
import { useFocusEffect } from '@react-navigation/native';

import TrackerCard from '../../components/Card/TrackerCard';
import AddTrackerModal from '../../components/Modal/AddTrackerModal/AddTrackerModal';
import EmptyList from '../../components/List/EmptyList';

import { styles } from './styles';
import type { Tracker } from '../../types/Tracker';
import { useTrackerServiceProvider } from '../../contexts/TrackerServiceContext';
import { useTheme } from '../../contexts/ThemeContext';
import { requestSmsPermissions } from '../../services/Smsgateway';
import { detectImeiInBackground } from '../../services/ImeiDetection';
import { toLocalPhone } from '../../utils/phone';
import { useTrackerSelection } from '../../contexts/TrackerSelectionContext';
import { useRealTime } from '../../contexts/RealTimeContext';
import { clearTrackerLocationCache } from '../../services/storage/LastlocationStorage';
import { clearTrackerRoutes } from '../../services/storage/RouteHistoryStorage';
import { clearTrackerDayHistory } from '../../services/storage/DayHistoryStorage';
import {
    fetchAllTrackers,
    fetchTrackerData,
    normalizeImei,
    type ApiTracker,
} from '../../services/TrackerApiService';
import { getApiConfig, loadApiConfig } from '../../services/storage/apiConfigStorage';
import { debugLog } from '../../utils/debugLog';
import type { TabScreenNavigation, TabScreenRoute } from '../../routes/types';

async function hasApiConfig(): Promise<boolean> {
    return !!(getApiConfig() ?? (await loadApiConfig()));
}

// Atualização do painel de status enquanto a tela está aberta.
const STATUS_REFRESH_MS = 30 * 1000;

// Consulta ao servidor ao validar um IMEI digitado manualmente.
const IMEI_CHECK_TIMEOUT_MS = 8000;

/** Alert de confirmação como Promise: true = confirmou. */
function askConfirmation(title: string, message: string, confirmText: string): Promise<boolean> {
    return new Promise((resolve) => {
        Alert.alert(
            title,
            message,
            [
                { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
                { text: confirmText, onPress: () => resolve(true) },
            ],
            { cancelable: true, onDismiss: () => resolve(false) }
        );
    });
}

/**
 * Quando o PARAM# falha: reenviar o SMS, voltar ao formulário para
 * digitar o IMEI, ou salvar sem IMEI (uso só por SMS, sem servidor).
 */
function askImeiFallback(message: string): Promise<'retry' | 'manual' | 'smsOnly'> {
    return new Promise((resolve) => {
        Alert.alert(
            'Não foi possível obter o IMEI',
            message,
            [
                { text: 'Informar IMEI', onPress: () => resolve('manual') },
                { text: 'Tentar novamente', onPress: () => resolve('retry') },
                { text: 'Salvar só com SMS', onPress: () => resolve('smsOnly') },
            ],
            { cancelable: true, onDismiss: () => resolve('manual') }
        );
    });
}

/**
 * Valida um IMEI digitado no servidor. Só avisa: se o servidor não
 * conhecer o IMEI (ou estiver fora), o usuário decide se salva mesmo assim.
 */
async function confirmImeiOnServer(imei: string): Promise<boolean> {
    // Sem servidor configurado não há onde validar (uso só por SMS).
    if (!(await hasApiConfig())) {
        return true;
    }

    try {
        await fetchTrackerData(imei, IMEI_CHECK_TIMEOUT_MS);
        return true;
    } catch (error: any) {
        const reason = error?.status === 404
            ? 'Este IMEI ainda não se comunicou com o servidor. Confira se o número está correto e se o rastreador está ligado.'
            : 'Não foi possível consultar o servidor para validar o IMEI.';

        return askConfirmation(
            'IMEI não confirmado',
            `${reason}\n\nSe você usa apenas SMS, pode salvar normalmente.`,
            'Salvar mesmo assim'
        );
    }
}

interface Props {
    navigation: TabScreenNavigation<'HomeScreen'>;
    route: TabScreenRoute<'HomeScreen'>;
}


export default function Home({ navigation, route }: Props) {
    const { isDark, colors } = useTheme();
    const { selectedTrackerId, setSelectedTrackerId, resolveSelectedTracker } = useTrackerSelection();
    const [trackers, setTrackers] = useState<Tracker[]>([]);
    const [modalVisible, setModalVisible] = useState(false);
    const [editingTracker, setEditingTracker] = useState<Tracker | null>(null);

    // Status de cada rastreador no servidor, por IMEI normalizado.
    const [serverStatus, setServerStatus] = useState<Record<string, ApiTracker>>({});

    const refreshServerStatus = useCallback(async () => {
        if (!(await hasApiConfig())) {
            setServerStatus({});
            return;
        }

        try {
            const list = await fetchAllTrackers();
            const byImei: Record<string, ApiTracker> = {};

            list.forEach(item => {
                byImei[normalizeImei(item.imei)] = item;
            });

            setServerStatus(byImei);
        } catch (error) {
            // Sem servidor: os cards ficam sem o painel de status.
            console.warn('Erro ao buscar status dos rastreadores', error);
        }
    }, []);

    useFocusEffect(
        useCallback(() => {
            void refreshServerStatus();

            const timer = setInterval(() => {
                void refreshServerStatus();
            }, STATUS_REFRESH_MS);

            return () => clearInterval(timer);
        }, [refreshServerStatus])
    );

    const { getService } = useTrackerServiceProvider();
    const {
        activeTrackerId,
        stopRealTime,
        activeVigilanteTrackerId,
        stopVigilante,
    } = useRealTime();

    useEffect(() => {
        loadTrackers();
    }, []);

    useEffect(() => {
        if (trackers.length === 0) {
            setSelectedTrackerId(null);
            return;
        }

        const selected = resolveSelectedTracker(trackers);
        if (selected && selected.id !== selectedTrackerId) {
            setSelectedTrackerId(selected.id);
        }
    }, [trackers, selectedTrackerId, resolveSelectedTracker, setSelectedTrackerId]);

    // Outras telas (Mapa, SMS) abrem a edição de um rastreador sem
    // telefone navegando para cá com { editTrackerId }.
    const editTrackerId = route?.params?.editTrackerId;

    useEffect(() => {
        if (!editTrackerId) {
            return;
        }

        const tracker = trackers.find(item => item.id === editTrackerId);

        if (tracker) {
            openEditModal(tracker);
            navigation.setParams({ editTrackerId: undefined });
        }
    }, [editTrackerId, trackers]);

    async function loadTrackers() {
        try {
            setTrackers(await getTrackers());
        } catch (error) {
            console.warn('Erro ao carregar rastreadores', error);
        }
    }

    async function saveTrackers(nextTrackers: Tracker[]) {
        try {
            setTrackers(nextTrackers);
            await persistTrackers(nextTrackers);

            const selected = resolveSelectedTracker(nextTrackers);
            if (selected) {
                setSelectedTrackerId(selected.id);
            }
        } catch (error) {
            console.warn('Erro ao salvar rastreadores', error);
        }
    }

    /** Avisa e retorna true se o IMEI já pertence a outro rastreador da lista. */
    function isDuplicateImei(imei: string, ignoreId?: string): boolean {
        const target = normalizeImei(imei);
        const existing = trackers.find(tracker =>
            tracker.id !== ignoreId &&
            !!tracker.imei &&
            normalizeImei(tracker.imei) === target
        );

        if (existing) {
            Alert.alert(
                'Rastreador já cadastrado',
                `Este IMEI já está cadastrado como "${existing.name}".`
            );
            return true;
        }

        return false;
    }

    /**
     * Detecta o IMEI enviando PARAM# via SMS. Em caso de falha, o usuário
     * pode reenviar, salvar sem IMEI ({ imei: undefined }) ou voltar ao
     * formulário para informar o IMEI (null).
     */
    async function detectImeiBySms(phone: string): Promise<{ imei: string | undefined } | null> {
        while (true) {
            let failureMessage: string;

            try {
                await requestSmsPermissions();

                const service = new TrackerService(phone, { timeoutMs: 60000 });
                const imei = await detectImeiInBackground(service, (detectedImei) => {
                    debugLog('🔗 IMEI confirmado para cadastro:', detectedImei);
                }, 60000);

                service.destroy();

                if (imei) {
                    return { imei };
                }

                failureMessage = 'Não recebemos a resposta do IMEI em 1 minuto. Verifique o número do chip e tente novamente.\n\nSe você usa apenas SMS (sem servidor), pode salvar sem o IMEI.';
            } catch (error: any) {
                debugLog('⚠️ Falha ao detectar IMEI via SMS:', error.message);
                failureMessage = `${error?.message ?? 'Não foi possível confirmar o IMEI do rastreador.'}\n\nTente novamente, informe o IMEI manualmente ou salve sem ele.`;
            }

            const choice = await askImeiFallback(failureMessage);

            if (choice === 'manual') {
                return null;
            }

            if (choice === 'smsOnly') {
                return { imei: undefined };
            }
        }
    }

    /**
     * Retorna true se o rastreador foi cadastrado (o modal só fecha
     * nesse caso — em caso de erro, o que foi digitado é mantido).
     *
     * Com IMEI informado, nenhum SMS é enviado: o IMEI só é conferido
     * no servidor (apenas aviso). Sem IMEI (só telefone), ele é
     * detectado via PARAM# — ou o rastreador fica só com SMS.
     */
    async function handleAddTracker(name: string, phone: string, manualImei?: string): Promise<boolean> {
        let imei = manualImei;

        if (manualImei) {
            if (isDuplicateImei(manualImei)) {
                return false;
            }

            if (!(await confirmImeiOnServer(manualImei))) {
                return false;
            }
        } else {
            const detected = await detectImeiBySms(phone);

            if (!detected) {
                return false;
            }

            imei = detected.imei;

            if (imei && isDuplicateImei(imei)) {
                return false;
            }
        }

        const newTracker: Tracker = {
            id: String(Date.now()),
            name,
            phone,
            imei,
        };

        await saveTrackers([newTracker, ...trackers]);
        return true;
    }

    /** Retorna true se salvou. Telefone e IMEI podem ser alterados ou removidos. */
    async function handleEditTracker(id: string, name: string, phone: string, imei?: string): Promise<boolean> {
        const current = trackers.find(tracker => tracker.id === id);

        if (!current) {
            return false;
        }

        const imeiChanged =
            (imei ? normalizeImei(imei) : '') !==
            (current.imei ? normalizeImei(current.imei) : '');

        if (imei && imeiChanged) {
            if (isDuplicateImei(imei, id)) {
                return false;
            }

            if (!(await confirmImeiOnServer(imei))) {
                return false;
            }
        }

        if (imeiChanged) {
            // Tempo Real / Vigilante e o cache seguem o IMEI antigo.
            if (activeTrackerId === id) {
                stopRealTime();
            }

            if (activeVigilanteTrackerId === id) {
                stopVigilante();
            }

            if (current.imei) {
                await clearTrackerLocationCache(id);
                await clearTrackerRoutes(id);
                await clearTrackerDayHistory(id);
            }
        }

        const nextTrackers = trackers.map(tracker =>
            tracker.id === id
                ? { ...tracker, name, phone, imei }
                : tracker
        );

        await saveTrackers(nextTrackers);
        return true;
    }

    function openAddModal() {
        setEditingTracker(null);
        setModalVisible(true);
    }

    function openEditModal(tracker: Tracker) {
        setEditingTracker(tracker);
        setModalVisible(true);
    }

    function closeModal() {
        setModalVisible(false);
        setEditingTracker(null);
    }

    async function handleSaveTracker(name: string, phone: string, imei?: string) {
        const saved = editingTracker
            ? await handleEditTracker(editingTracker.id, name, phone, imei)
            : await handleAddTracker(name, phone, imei);

        if (saved) {
            closeModal();
        }
    }

    async function handleDeleteTracker(id: string) {
        Alert.alert(
            'Remover rastreador',
            'Deseja remover este rastreador?',
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Sim',
                    onPress: async () => {
                        // Não deixa Tempo Real / Vigilante rodando (e
                        // notificando) para um rastreador apagado.
                        if (activeTrackerId === id) {
                            stopRealTime();
                        }

                        if (activeVigilanteTrackerId === id) {
                            stopVigilante();
                        }

                        const nextTrackers = trackers.filter(
                            tracker => tracker.id !== id
                        );
                        await saveTrackers(nextTrackers);

                        await clearTrackerLocationCache(id);
                        await clearTrackerRoutes(id);
                        await clearTrackerDayHistory(id);
                    },
                },
            ]
        );
    }

    function handleLocateTracker(id: string) {
        const tracker = trackers.find(item => item.id === id);

        if (!tracker) {
            return;
        }

        setSelectedTrackerId(tracker.id);

        navigation.navigate('MapScreen', {
            trackerId: tracker.id,
        });
    }

    const containerStyle = [styles.container, { backgroundColor: colors.background }, isDark && styles.darkContainer];
    const titleStyle = [styles.title, { color: colors.text }, isDark && styles.darkTitle];
    const subtitleStyle = [styles.subtitle, { color: colors.textMuted }, isDark && styles.darkSubtitle];

    return (
        <View style={containerStyle}>
            <View style={[styles.header, isDark && styles.darkHeader]}>
                <View style={styles.headerTextGroup}>
                    <Text style={titleStyle}>Meus Rastreadores</Text>
                    <Text style={subtitleStyle}>
                        {trackers.length === 0
                            ? 'Nenhum cadastrado'
                            : `${trackers.length} ${trackers.length === 1 ? 'cadastrado' : 'cadastrados'}`}
                    </Text>
                </View>

                <TouchableOpacity
                    style={[styles.addButton, { backgroundColor: colors.primary, shadowColor: colors.primary + '66' }]}
                    onPress={openAddModal}
                    activeOpacity={0.85}
                >
                    <MaterialIcons name="add" size={18} color="#FFF" />
                    <Text style={styles.addButtonText}>Adicionar</Text>
                </TouchableOpacity>
            </View>

            <FlatList
                data={trackers}
                keyExtractor={item => item.id}
                contentContainerStyle={[
                    styles.listContent,
                    trackers.length === 0 && styles.emptyListContainer,
                ]}
                ListEmptyComponent={<EmptyList onAdd={openAddModal} />}
                renderItem={({ item }) => (
                    <TrackerCard
                        tracker={item}
                        onDelete={handleDeleteTracker}
                        onLocate={handleLocateTracker}
                        onEdit={openEditModal}
                        serverStatus={
                            item.imei
                                ? serverStatus[normalizeImei(item.imei)] ?? null
                                : null
                        }
                        onPress={(tracker) => {
                            setSelectedTrackerId(tracker.id);
                            navigation.navigate('MapScreen', {
                                trackerId: tracker.id,
                            });
                        }}
                    />
                )}
            />

            <AddTrackerModal
                visible={modalVisible}
                onClose={closeModal}
                onAdd={handleSaveTracker}
                initialName={editingTracker?.name ?? ''}
                initialPhone={editingTracker ? toLocalPhone(editingTracker.phone) : ''}
                initialImei={editingTracker?.imei ?? ''}
                vehicleImei={editingTracker?.imei || undefined}
                title={editingTracker ? 'Editar Rastreador' : 'Novo Rastreador'}
                submitLabel={editingTracker ? 'Salvar' : 'Adicionar'}
            />
        </View>
    );
}