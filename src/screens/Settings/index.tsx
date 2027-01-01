// src/screens/Settings/index.tsx
//
// Configurações do app, em seções: aparência, segurança,
// notificações e monitoramento, servidor, dados do aparelho, sobre
// e zona de perigo (restaurar padrões de fábrica).

import React, {
    useCallback,
    useEffect,
    useRef,
    useState,
} from 'react';

import {
    View,
    Text,
    Switch,
    TextInput,
    TouchableOpacity,
    Alert,
    ScrollView,
    ActivityIndicator,
    AppState,
    Linking,
} from 'react-native';

import {
    SafeAreaView,
} from 'react-native-safe-area-context';

import {
    MaterialIcons,
} from '@expo/vector-icons';

import * as LocalAuthentication from 'expo-local-authentication';
import * as Notifications from 'expo-notifications';

import { useFocusEffect } from '@react-navigation/native';

import { styles } from './styles';
import {
    Chevron,
    DANGER,
    SectionTitle,
    SettingRow,
    StopButton,
    ValueText,
    WARNING,
} from './components';
import { useFactoryReset } from './useFactoryReset';

import {
    useTheme,
} from '../../contexts/ThemeContext';

import {
    getCredentials,
    saveCredentials,
    getBiometricEnabled,
    setBiometricEnabled,
    logout,
} from '../../services/storage/authStorage';

import { requestNotificationPermissions } from '../../services/NotificationService';
import {
    fetchAllTrackers,
    pairWithServer,
    parsePairingQr,
    testApiConnection,
    type PairingResult,
} from '../../services/TrackerApiService';
import {
    clearApiConfig,
    getApiConfig,
    getApiUrlSecurity,
    normalizeApiUrl,
    saveApiConfig,
    useApiConfig,
    type ApiConfig,
} from '../../services/storage/apiConfigStorage';
import { getTrackers, importTrackers, planTrackerImport } from '../../services/storage/trackerStorage';

import { useRealTime } from '../../contexts/RealTimeContext';
import { useTrackerServiceProvider } from '../../contexts/TrackerServiceContext';
import { useStoredTrackers } from '../../hooks/useStoredTrackers';
import { useAppUpdate } from '../../contexts/AppUpdateContext';
import { getInstalledVersion } from '../../services/AppUpdate';

import Collapsible from '../../components/Collapsible';
import PasswordConfirmModal from '../../components/PasswordConfirmModal';
import QrScannerModal from '../../components/QrScannerModal';
import ScreenHeader from '../../components/ScreenHeader';
import { APP_THEMES, APP_THEME_OPTIONS, type AppThemeName } from '../../theme/colors';

import appConfig from '../../../app.json';
import type { DrawerScreenNavigation, DrawerScreenRoute, RootNavigation } from '../../routes/types';

type ServerTest =
    | { state: 'idle' }
    | { state: 'testing' }
    | { state: 'ok'; ms: number; trackers: number }
    | { state: 'error'; message: string };

// Resultado do "Salvar e testar" da API, exibido abaixo dos campos.
type ApiSaveResult = { tone: 'ok' | 'warning' | 'error'; message: string };

const STOPPED_NOTE = ' Tempo real e Modo Vigilante foram desligados; ligue de novo pelo mapa.';


type Props = {
    navigation: DrawerScreenNavigation<'Configurações'>;
    route: DrawerScreenRoute<'Configurações'>;
};

export default function SettingsScreen({
    navigation,
    route,
}: Props) {
    const {
        isDark,
        activeTheme,
        colors,
        setTheme,
    } = useTheme();

    const {
        stopRealTime,
        stopVigilante,
        realTimeEnabled,
        activeTrackerName,
        vigilanteEnabled,
        activeVigilanteTrackerName,
    } = useRealTime();
    const { clearService } = useTrackerServiceProvider();
    const { trackers, reload: reloadTrackers } = useStoredTrackers();

    const {
        config: apiConfig,
        configured: apiConfigured,
        loaded: apiLoaded,
    } = useApiConfig();

    const scrollRef = useRef<ScrollView>(null);
    const serverSectionY = useRef(0);

    // Conta
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [credentialsOpen, setCredentialsOpen] = useState(false);

    // Biometria
    const [biometricAvailable, setBiometricAvailable] = useState(false);
    const [biometricEnabled, setBiometricEnabledState] = useState(false);

    // Aparência
    const [themeMenuOpen, setThemeMenuOpen] = useState(false);

    // Notificações
    const [notificationsGranted, setNotificationsGranted] = useState<boolean | null>(null);

    // Servidor
    const [serverTest, setServerTest] = useState<ServerTest>({ state: 'idle' });
    const [apiOpen, setApiOpen] = useState(false);
    // O formulário da API só abre com a senha do app (a mesma dos
    // parâmetros por SMS), para não ser alterado por engano.
    const [apiPasswordVisible, setApiPasswordVisible] = useState(false);
    const [apiUrl, setApiUrl] = useState('');
    const [apiKey, setApiKey] = useState('');
    const [showApiKey, setShowApiKey] = useState(false);
    const [apiSaving, setApiSaving] = useState(false);
    const [apiResult, setApiResult] = useState<ApiSaveResult | null>(null);
    // QR "Conectar app" do painel do servidor (Servidor › Conectar app).
    const [scannerVisible, setScannerVisible] = useState(false);

    // Restaurar padrões de fábrica
    const {
        clearing,
        resetPasswordVisible,
        setResetPasswordVisible,
        handleFactoryReset,
        handleResetPasswordSuccess,
    } = useFactoryReset({
        trackerCount: trackers.length,
        apiConfigured,
        onDone: goToLogin,
    });

    // Atualização do app
    const {
        enabled: updaterEnabled,
        available: updateAvailable,
        checking: checkingUpdate,
        checkNow: checkUpdateNow,
        openUpdate,
    } = useAppUpdate();
    const installedVersion = getInstalledVersion();

    /**
     * ========================================================
     * CARREGAMENTO
     * ========================================================
     */
    useEffect(() => {
        async function loadCredentials() {
            try {
                const credentials = await getCredentials();

                setUsername(credentials.username);
            } catch (error) {
                console.warn('Erro ao carregar credenciais:', error);
            } finally {
                setIsLoading(false);
            }
        }

        async function loadBiometricState() {
            try {
                const hasHardware = await LocalAuthentication.hasHardwareAsync();
                const isEnrolled = await LocalAuthentication.isEnrolledAsync();
                const enabled = await getBiometricEnabled();

                setBiometricAvailable(!!hasHardware && !!isEnrolled);
                setBiometricEnabledState(!!enabled);
            } catch (error) {
                console.warn('Erro ao verificar biometria:', error);
            }
        }

        loadCredentials();
        loadBiometricState();
    }, []);

    const refreshNotificationStatus = useCallback(async () => {
        try {
            const { status } = await Notifications.getPermissionsAsync();
            setNotificationsGranted(status === 'granted');
        } catch (error) {
            console.warn('Erro ao verificar notificações:', error);
        }
    }, []);

    // Atualiza ao abrir a tela e ao voltar dos ajustes do sistema.
    useFocusEffect(
        useCallback(() => {
            void refreshNotificationStatus();
        }, [refreshNotificationStatus])
    );

    useEffect(() => {
        const subscription = AppState.addEventListener('change', (state) => {
            if (state === 'active') {
                void refreshNotificationStatus();
            }
        });

        return () => subscription.remove();
    }, [refreshNotificationStatus]);

    /**
     * ========================================================
     * BIOMETRIA
     * ========================================================
     *
     * Ao ATIVAR, pede uma confirmação biométrica na hora — aqui é
     * uma ação deliberada nas Configurações, então faz sentido
     * confirmar.
     */
    async function handleToggleBiometric(value: boolean) {
        if (!value) {
            await setBiometricEnabled(false);
            setBiometricEnabledState(false);
            return;
        }

        try {
            const hasHardware = await LocalAuthentication.hasHardwareAsync();
            const isEnrolled = await LocalAuthentication.isEnrolledAsync();

            if (!hasHardware || !isEnrolled) {
                Alert.alert(
                    'Biometria indisponível',
                    'Este dispositivo não tem biometria configurada. Configure a impressão digital ou reconhecimento facial nas configurações do sistema primeiro.'
                );
                return;
            }

            const auth = await LocalAuthentication.authenticateAsync({
                promptMessage: 'Confirme sua impressão digital ou PIN',
            });

            if (!auth.success) {
                Alert.alert('Autenticação', 'Não foi possível validar sua impressão digital/PIN.');
                return;
            }

            await setBiometricEnabled(true);
            setBiometricEnabledState(true);
        } catch (error) {
            console.warn('Erro ao ativar biometria:', error);
            Alert.alert('Erro', 'Não foi possível ativar a biometria.');
        }
    }

    /**
     * ========================================================
     * USUÁRIO E SENHA
     * ========================================================
     *
     * Senha em branco mantém a senha atual (permite trocar só o
     * usuário).
     */
    async function handleSaveCredentials() {
        const nextUsername = username.trim();

        if (nextUsername === '') {
            Alert.alert('Aviso', 'O usuário não pode ficar em branco.');
            return;
        }

        if (password !== '' && password !== confirmPassword) {
            Alert.alert(
                'Senhas não conferem',
                'A confirmação de senha precisa ser igual à nova senha digitada.'
            );
            return;
        }

        try {
            const nextPassword =
                password !== ''
                    ? password
                    : (await getCredentials()).password;

            // Um único lugar de armazenamento (SecureStore) — vale
            // tanto pro login com senha quanto pela biometria.
            await saveCredentials(nextUsername, nextPassword);

            Alert.alert(
                'Sucesso',
                password !== '' ? 'Usuário e senha atualizados.' : 'Usuário atualizado.'
            );

            setUsername(nextUsername);
            setPassword('');
            setConfirmPassword('');
            setShowPassword(false);
            setCredentialsOpen(false);
        } catch (error) {
            Alert.alert('Erro', 'Não foi possível salvar as credenciais.');
        }
    }

    /**
     * ========================================================
     * NOTIFICAÇÕES
     * ========================================================
     */
    async function handleNotificationsPress() {
        if (notificationsGranted) {
            Linking.openSettings().catch(() => undefined);
            return;
        }

        const granted = await requestNotificationPermissions();
        setNotificationsGranted(granted);

        if (!granted) {
            Alert.alert(
                'Notificações bloqueadas',
                'Permita as notificações do app nos ajustes do sistema para receber os alertas do Modo Vigilante.',
                [
                    { text: 'Agora não', style: 'cancel' },
                    { text: 'Abrir ajustes', onPress: () => Linking.openSettings().catch(() => undefined) },
                ]
            );
        }
    }

    /**
     * ========================================================
     * SERVIDOR
     * ========================================================
     */
    function openApiForm() {
        // A chave salva nunca volta para o campo: em branco = manter.
        setApiUrl(getApiConfig()?.url ?? '');
        setApiKey('');
        setShowApiKey(false);
        setApiResult(null);
        setApiOpen(true);
    }

    function toggleApiForm() {
        if (apiOpen) {
            setApiOpen(false);
            return;
        }

        setApiPasswordVisible(true);
    }

    function handleApiPasswordSuccess() {
        setApiPasswordVisible(false);
        openApiForm();

        setTimeout(() => {
            scrollRef.current?.scrollTo({
                y: Math.max(0, serverSectionY.current - 40),
                animated: true,
            });
        }, 350);
    }

    // Ao sair da tela o formulário fecha: na volta, pede a senha de novo.
    useFocusEffect(
        useCallback(() => {
            return () => {
                setApiOpen(false);
                setApiPasswordVisible(false);
            };
        }, [])
    );

    // Outras telas abrem esta já no formulário da API, navegando com
    // { section: 'api' } (alertApiNotConfigured / ApiRequiredNotice).
    const requestedSection = route.params?.section;

    useEffect(() => {
        if (requestedSection !== 'api') {
            return;
        }

        navigation.setParams({ section: undefined });
        setApiPasswordVisible(true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [requestedSection]);

    /**
     * Grava (ou remove, com null) a configuração. Tempo Real e Vigilante
     * ligados continuariam no servidor antigo (o WebSocket guarda o
     * endereço): são desligados. Retorna true se desligou algum.
     */
    async function applyApiConfig(next: ApiConfig | null): Promise<boolean> {
        const changed =
            next?.url !== apiConfig?.url ||
            next?.apiKey !== apiConfig?.apiKey;

        if (next) {
            await saveApiConfig(next);
        } else {
            await clearApiConfig();
        }

        setServerTest({ state: 'idle' });

        if (changed && (realTimeEnabled || vigilanteEnabled)) {
            stopRealTime();
            stopVigilante();
            return true;
        }

        return false;
    }

    async function handleSaveApi() {
        const url = normalizeApiUrl(apiUrl);

        if (!url) {
            Alert.alert(
                'URL inválida',
                'Informe o endereço do servidor com a porta, por exemplo: https://meuservidor.com:9443'
            );
            return;
        }

        const key = apiKey.trim() || apiConfig?.apiKey || '';

        if (!key) {
            Alert.alert('Chave obrigatória', 'Informe a chave da API do servidor.');
            return;
        }

        const next: ApiConfig = { url, apiKey: key };

        setApiUrl(url);
        setApiSaving(true);
        setApiResult(null);

        try {
            const result = await testApiConnection(next);

            if (result.ok) {
                const stopped = await applyApiConfig(next);

                setApiKey('');
                setShowApiKey(false);
                setApiResult({
                    tone: 'ok',
                    message:
                        `Conectado em ${result.ms} ms · ${result.trackers} rastreador(es) no servidor. Configuração salva.` +
                        (stopped ? STOPPED_NOTE : ''),
                });
                return;
            }

            setApiResult({ tone: 'error', message: `${result.message} Nada foi salvo.` });

            // Servidor fora do ar no momento não quer dizer que a
            // configuração está errada: deixa o usuário decidir.
            if (result.unreachable) {
                Alert.alert(
                    'Servidor não respondeu',
                    `${result.message}\n\nSe o servidor estiver fora do ar só agora, você pode salvar assim mesmo.`,
                    [
                        { text: 'Cancelar', style: 'cancel' },
                        {
                            text: 'Salvar mesmo assim',
                            onPress: async () => {
                                try {
                                    const stopped = await applyApiConfig(next);

                                    setApiKey('');
                                    setShowApiKey(false);
                                    setApiResult({
                                        tone: 'warning',
                                        message:
                                            'Configuração salva sem confirmar a conexão. Use "Testar conexão" quando o servidor voltar.' +
                                            (stopped ? STOPPED_NOTE : ''),
                                    });
                                } catch {
                                    setApiResult({ tone: 'error', message: 'Não foi possível salvar a configuração.' });
                                }
                            },
                        },
                    ]
                );
            }
        } catch (error) {
            console.warn('Erro ao salvar a configuração da API:', error);
            setApiResult({ tone: 'error', message: 'Não foi possível salvar a configuração.' });
        } finally {
            setApiSaving(false);
        }
    }

    function handleRemoveApi() {
        Alert.alert(
            'Remover configuração da API',
            'Tempo real, Modo Vigilante, alertas, relatórios e o histórico do servidor deixam de funcionar até você configurar de novo. Os recursos por SMS continuam funcionando.',
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: 'Remover',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await applyApiConfig(null);

                            setApiUrl('');
                            setApiKey('');
                            setApiResult(null);
                            setApiOpen(false);
                        } catch {
                            Alert.alert('Erro', 'Não foi possível remover a configuração.');
                        }
                    },
                },
            ]
        );
    }

    /**
     * QR "Conectar app": o QR traz a URL e um token de uso único; o
     * servidor troca o token pela chave da API e pelos rastreadores
     * escolhidos no painel. Confirma antes de gravar.
     */
    function handleOpenScanner() {
        setApiResult(null);
        setScannerVisible(true);
    }

    async function handleQrScanned(data: string) {
        setScannerVisible(false);

        const qr = parsePairingQr(data);

        if (!qr) {
            Alert.alert(
                'QR code não reconhecido',
                'Este não é o QR do servidor. No painel do servidor, abra Servidor › Conectar app e gere o QR code.'
            );
            return;
        }

        setApiSaving(true);
        setApiResult(null);

        try {
            const paired = await pairWithServer(qr);
            const plan = planTrackerImport(await getTrackers(), paired.trackers);

            const lines = [`URL: ${paired.url}`, ''];

            if (paired.trackers.length === 0) {
                lines.push('Nenhum rastreador escolhido no painel.');
            } else {
                lines.push(
                    plan.added.length > 0
                        ? `${plan.added.length} rastreador(es) novo(s): ${plan.added.map(t => t.name).join(', ')}.`
                        : 'Nenhum rastreador novo.'
                );

                if (plan.existing.length > 0) {
                    lines.push(`${plan.existing.length} já cadastrado(s) neste celular, que ficam como estão.`);
                }
            }

            if (apiConfigured) {
                lines.push('', 'A URL e a chave da API atuais serão substituídas.');
            }

            Alert.alert('Servidor encontrado', lines.join('\n'), [
                {
                    text: 'Cancelar',
                    style: 'cancel',
                    onPress: () =>
                        setApiResult({
                            tone: 'warning',
                            message: 'Nada foi salvo. Cada QR vale uma vez: para configurar, gere outro no painel do servidor.',
                        }),
                },
                { text: 'Configurar', onPress: () => void finishPairing(paired) },
            ]);
        } catch (error: any) {
            setApiResult({ tone: 'error', message: error?.message ?? 'Não foi possível ler a configuração do servidor.' });
        } finally {
            setApiSaving(false);
        }
    }

    async function finishPairing(paired: PairingResult) {
        const next: ApiConfig = { url: paired.url, apiKey: paired.apiKey };

        setApiSaving(true);

        try {
            const stopped = await applyApiConfig(next);
            const imported = await importTrackers(paired.trackers);

            setApiUrl(next.url);
            setApiKey('');
            setShowApiKey(false);
            void reloadTrackers();

            const added = imported.added.length > 0
                ? ` ${imported.added.length} rastreador(es) adicionado(s); preencha o número do chip na tela inicial para usar SMS.`
                : '';

            const result = await testApiConnection(next);

            setApiResult(
                result.ok
                    ? {
                        tone: 'ok',
                        message: `Configurado pelo QR. Conectado em ${result.ms} ms.${added}` + (stopped ? STOPPED_NOTE : ''),
                    }
                    : {
                        tone: 'warning',
                        message: `Configuração salva, mas o teste falhou: ${result.message}${added}` + (stopped ? STOPPED_NOTE : ''),
                    }
            );
        } catch (error) {
            console.warn('Erro ao salvar a configuração do QR:', error);
            setApiResult({ tone: 'error', message: 'Não foi possível salvar a configuração.' });
        } finally {
            setApiSaving(false);
        }
    }

    async function handleTestServer() {
        setServerTest({ state: 'testing' });

        const startedAt = Date.now();

        try {
            const list = await fetchAllTrackers();

            setServerTest({
                state: 'ok',
                ms: Date.now() - startedAt,
                trackers: Array.isArray(list) ? list.length : 0,
            });
        } catch (error: any) {
            setServerTest({
                state: 'error',
                message:
                    (error?.message ?? 'Não foi possível conectar ao servidor.') +
                    ' Se o servidor mudou de endereço ou de chave, leia o QR de novo em API do servidor.',
            });
        }
    }

    /**
     * Volta à tela de login: as telas são montadas de novo, já sem
     * os dados antigos em memória.
     */
    function goToLogin() {
        navigation.getParent<RootNavigation>()?.replace('Login');
    }

    function handleLogout() {
        Alert.alert('Sair', 'Deseja sair da sua conta?', [
            { text: 'Cancelar', style: 'cancel' },
            {
                text: 'Sair',
                style: 'destructive',
                onPress: async () => {
                    try {
                        // Ao sair, nada continua rodando (nem
                        // notificando) em nome do usuário.
                        stopRealTime();
                        stopVigilante();
                        clearService();

                        await logout();
                        goToLogin();
                    } catch (error) {
                        console.error(error);
                    }
                },
            },
        ]);
    }

    async function handleCheckUpdate() {
        if (updateAvailable) {
            openUpdate();
            return;
        }

        const result = await checkUpdateNow();

        if (result === 'up-to-date') {
            Alert.alert('Tudo certo', `Você já está na versão mais recente (${installedVersion.name}).`);
        } else if (result === 'error') {
            Alert.alert('Erro', 'Não foi possível verificar atualizações. Confira a conexão e tente de novo.');
        }
        // 'available' abre o modal de atualização sozinho.
    }

    const cardStyle = [styles.card, { backgroundColor: colors.surface, borderColor: colors.border }];
    const dividerStyle = [styles.divider, { backgroundColor: colors.border }];
    const inputStyle = [styles.input, { backgroundColor: colors.input, borderColor: colors.border, color: colors.text }];
    const switchColors = { false: isDark ? '#475569' : '#D1D5DB', true: colors.primary };

    const isCustomTheme = activeTheme !== 'light' && activeTheme !== 'dark';
    const placeholderColor = colors.textMuted;

    const typedApiUrl = normalizeApiUrl(apiUrl);
    const typedUrlSecurity = typedApiUrl ? getApiUrlSecurity(typedApiUrl) : 'secure';
    const savedUrlSecurity = apiConfig ? getApiUrlSecurity(apiConfig.url) : 'secure';

    const apiResultColor =
        apiResult?.tone === 'ok' ? colors.primary : apiResult?.tone === 'warning' ? WARNING : DANGER;

    /**
     * ========================================================
     * UI
     * ========================================================
     */
    return (
        <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
            <View style={styles.header}>
                <ScreenHeader title="Configurações" />
            </View>

            <ScrollView
                ref={scrollRef}
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
            >
                {/* =================================================
                    VERSÃO
                ================================================= */}
                <Text style={[styles.versionText, { color: colors.textMuted }]}>
                    Cavalleta Connect · versão {appConfig.expo.version}
                </Text>

                {/* =================================================
                    APARÊNCIA
                ================================================= */}
                <SectionTitle>Aparência</SectionTitle>
                <View style={cardStyle}>
                    <SettingRow
                        icon="palette"
                        title="Tema"
                        subtitle={APP_THEMES[activeTheme].label}
                        onPress={() => setThemeMenuOpen(prev => !prev)}
                        right={<Chevron open={themeMenuOpen} />}
                    />

                    <Collapsible open={themeMenuOpen}>
                        <View style={styles.themeMenu}>
                            {APP_THEME_OPTIONS.map((themeKey) => {
                                const option = APP_THEMES[themeKey];
                                const selected = activeTheme === themeKey;

                                return (
                                    <TouchableOpacity
                                        key={themeKey}
                                        style={[
                                            styles.themeMenuItem,
                                            { borderColor: selected ? colors.primary : colors.border },
                                            selected && { backgroundColor: colors.backgroundAlt },
                                        ]}
                                        activeOpacity={0.9}
                                        onPress={async () => {
                                            await setTheme(themeKey as AppThemeName);
                                            setThemeMenuOpen(false);
                                        }}
                                    >
                                        <View style={styles.themePreviewRow}>
                                            {option.preview.map((color, index) => (
                                                <View
                                                    key={`${themeKey}-${index}`}
                                                    style={[styles.themePreviewSwatch, { backgroundColor: color }]}
                                                />
                                            ))}
                                        </View>

                                        <View style={styles.rowText}>
                                            <Text style={[styles.themeName, { color: selected ? colors.primary : colors.text }]}>
                                                {option.label}
                                            </Text>
                                            <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>
                                                {option.description}
                                            </Text>
                                        </View>

                                        {selected && (
                                            <MaterialIcons name="check" size={20} color={colors.primary} />
                                        )}
                                    </TouchableOpacity>
                                );
                            })}
                        </View>
                    </Collapsible>

                    <View style={dividerStyle} />

                    <SettingRow
                        icon="dark-mode"
                        title="Modo escuro"
                        subtitle={
                            isCustomTheme
                                ? 'Indisponível com tema personalizado.'
                                : 'Alterna entre os temas Padrão e Escuro.'
                        }
                        right={
                            <Switch
                                value={isDark}
                                onValueChange={async (value) => {
                                    await setTheme(value ? 'dark' : 'light');
                                }}
                                disabled={isCustomTheme}
                                thumbColor="#FFFFFF"
                                trackColor={switchColors}
                            />
                        }
                    />
                </View>

                {/* =================================================
                    SEGURANÇA
                ================================================= */}
                <SectionTitle>Segurança</SectionTitle>
                <View style={cardStyle}>
                    <SettingRow
                        icon="fingerprint"
                        title="Login por biometria"
                        subtitle={
                            biometricAvailable
                                ? 'Impressão digital ou PIN para entrar mais rápido.'
                                : 'Nenhuma biometria configurada neste aparelho.'
                        }
                        right={
                            <Switch
                                value={biometricEnabled}
                                onValueChange={handleToggleBiometric}
                                disabled={!biometricAvailable}
                                thumbColor="#FFFFFF"
                                trackColor={switchColors}
                            />
                        }
                    />

                    <View style={dividerStyle} />

                    <SettingRow
                        icon="lock"
                        title="Alterar usuário e senha"
                        subtitle="Credenciais usadas no login do app."
                        onPress={() => setCredentialsOpen(prev => !prev)}
                        right={<Chevron open={credentialsOpen} />}
                    />

                    <Collapsible open={credentialsOpen}>
                        <View style={styles.form}>
                            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Usuário</Text>
                            <TextInput
                                style={inputStyle}
                                placeholder="Usuário"
                                placeholderTextColor={placeholderColor}
                                value={username}
                                onChangeText={setUsername}
                                autoCapitalize="none"
                                editable={!isLoading}
                            />

                            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Nova senha</Text>
                            <View style={[inputStyle, styles.passwordWrap]}>
                                <TextInput
                                    style={[styles.passwordInput, { color: colors.text }]}
                                    placeholder="Deixe em branco para manter a atual"
                                    placeholderTextColor={placeholderColor}
                                    value={password}
                                    onChangeText={setPassword}
                                    secureTextEntry={!showPassword}
                                    autoCapitalize="none"
                                    editable={!isLoading}
                                />
                                <TouchableOpacity onPress={() => setShowPassword(prev => !prev)} hitSlop={8}>
                                    <MaterialIcons
                                        name={showPassword ? 'visibility-off' : 'visibility'}
                                        size={22}
                                        color={colors.textMuted}
                                    />
                                </TouchableOpacity>
                            </View>

                            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Confirmar nova senha</Text>
                            <TextInput
                                style={inputStyle}
                                placeholder="Repita a nova senha"
                                placeholderTextColor={placeholderColor}
                                value={confirmPassword}
                                onChangeText={setConfirmPassword}
                                secureTextEntry={!showPassword}
                                autoCapitalize="none"
                                editable={!isLoading && password !== ''}
                            />

                            <TouchableOpacity
                                style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                                onPress={handleSaveCredentials}
                                activeOpacity={0.85}
                            >
                                <Text style={[styles.primaryButtonText, { color: colors.buttonText }]}>
                                    Salvar alterações
                                </Text>
                            </TouchableOpacity>
                        </View>
                    </Collapsible>
                </View>

                {/* =================================================
                    NOTIFICAÇÕES E MONITORAMENTO
                ================================================= */}
                <SectionTitle>Notificações e monitoramento</SectionTitle>
                <View style={cardStyle}>
                    <SettingRow
                        icon={notificationsGranted === false ? 'notifications-off' : 'notifications'}
                        iconColor={notificationsGranted === false ? DANGER : colors.primary}
                        title="Notificações"
                        subtitle={
                            notificationsGranted === null
                                ? 'Verificando permissão...'
                                : notificationsGranted
                                    ? 'Permitidas. Toque para abrir os ajustes do sistema.'
                                    : 'Bloqueadas. Toque para permitir os alertas.'
                        }
                        onPress={handleNotificationsPress}
                        right={<Chevron />}
                    />

                    <View style={dividerStyle} />

                    <SettingRow
                        icon="security"
                        title="Modo Vigilante"
                        subtitle={
                            vigilanteEnabled
                                ? `Ativo em ${activeVigilanteTrackerName ?? 'rastreador'}.`
                                : 'Desligado. Ative pela tela do mapa.'
                        }
                        right={vigilanteEnabled ? <StopButton onPress={stopVigilante} /> : null}
                    />

                    <View style={dividerStyle} />

                    <SettingRow
                        icon="my-location"
                        title="Tempo real"
                        subtitle={
                            realTimeEnabled
                                ? `Acompanhando ${activeTrackerName ?? 'rastreador'}.`
                                : 'Desligado. Ative pela tela do mapa.'
                        }
                        right={realTimeEnabled ? <StopButton onPress={stopRealTime} /> : null}
                    />
                </View>

                {/* =================================================
                    SERVIDOR
                ================================================= */}
                <SectionTitle>Servidor</SectionTitle>
                <View
                    style={cardStyle}
                    onLayout={(event) => {
                        serverSectionY.current = event.nativeEvent.layout.y;
                    }}
                >
                    <SettingRow
                        icon="dns"
                        iconColor={apiConfigured || !apiLoaded ? colors.primary : DANGER}
                        title="API do servidor"
                        subtitle={
                            apiConfig
                                ? apiConfig.url + (savedUrlSecurity === 'secure' ? '' : ' · sem HTTPS')
                                : apiLoaded
                                    ? 'Não configurada. Toque para informar a URL e a chave.'
                                    : 'Carregando...'
                        }
                        onPress={toggleApiForm}
                        right={
                            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                                {!apiOpen && apiLoaded ? (
                                    <ValueText color={apiConfigured ? colors.primary : DANGER}>
                                        {apiConfigured ? 'Configurada' : 'Pendente'}
                                    </ValueText>
                                ) : null}
                                <Chevron open={apiOpen} />
                            </View>
                        }
                    />

                    <Collapsible open={apiOpen}>
                        <View style={styles.form}>
                            <TouchableOpacity
                                style={[
                                    styles.primaryButton,
                                    styles.qrButton,
                                    { backgroundColor: colors.primary },
                                    apiSaving && { opacity: 0.7 },
                                ]}
                                onPress={handleOpenScanner}
                                disabled={apiSaving}
                                activeOpacity={0.85}
                            >
                                <MaterialIcons name="qr-code-scanner" size={22} color={colors.buttonText} />
                                <Text style={[styles.primaryButtonText, { color: colors.buttonText }]}>
                                    Ler QR do servidor
                                </Text>
                            </TouchableOpacity>
                            <Text style={[styles.qrHint, { color: colors.textMuted }]}>
                                No painel do servidor: Servidor › Conectar app. Configura a URL e a chave e traz os rastreadores.
                            </Text>

                            <View style={styles.orDivider}>
                                <View style={[styles.orLine, { backgroundColor: colors.border }]} />
                                <Text style={[styles.orText, { color: colors.textMuted }]}>ou preencha manualmente</Text>
                                <View style={[styles.orLine, { backgroundColor: colors.border }]} />
                            </View>

                            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>URL da API</Text>
                            <TextInput
                                style={inputStyle}
                                placeholder="https://meuservidor.com:9443"
                                placeholderTextColor={placeholderColor}
                                value={apiUrl}
                                onChangeText={(text) => {
                                    setApiUrl(text);
                                    setApiResult(null);
                                }}
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="url"
                                editable={!apiSaving}
                            />
                            <Text style={[styles.inputHint, { color: colors.textMuted }]}>
                                Endereço com a porta: domínio ou IP, com https:// ou http://. Sem nada na frente, o app usa https://.
                            </Text>

                            {typedUrlSecurity !== 'secure' ? (
                                <View style={[styles.securityNote, { borderColor: typedUrlSecurity === 'exposed' ? WARNING : colors.border }]}>
                                    <MaterialIcons
                                        name={typedUrlSecurity === 'exposed' ? 'warning-amber' : 'info-outline'}
                                        size={18}
                                        color={typedUrlSecurity === 'exposed' ? WARNING : colors.textMuted}
                                    />
                                    <Text style={[styles.securityNoteText, { color: colors.text }]}>
                                        {typedUrlSecurity === 'exposed'
                                            ? 'Funciona, mas sem HTTPS a chave da API e as posições passam pela internet sem criptografia. O modo mais seguro é usar https:// no servidor (um certificado gratuito, como o do Let\'s Encrypt, resolve).'
                                            : 'Funciona na rede local. Se o servidor também oferecer https://, prefira — é o modo mais seguro, mesmo dentro de casa.'}
                                    </Text>
                                </View>
                            ) : null}

                            <Text style={[styles.inputLabel, { color: colors.textMuted }]}>Chave da API</Text>
                            <View style={[inputStyle, styles.passwordWrap]}>
                                <TextInput
                                    style={[styles.passwordInput, { color: colors.text }]}
                                    placeholder={
                                        apiConfigured
                                            ? 'Deixe em branco para manter a atual'
                                            : 'Chave fornecida pelo servidor'
                                    }
                                    placeholderTextColor={placeholderColor}
                                    value={apiKey}
                                    onChangeText={(text) => {
                                        setApiKey(text);
                                        setApiResult(null);
                                    }}
                                    secureTextEntry={!showApiKey}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    editable={!apiSaving}
                                />
                                <TouchableOpacity onPress={() => setShowApiKey(prev => !prev)} hitSlop={8}>
                                    <MaterialIcons
                                        name={showApiKey ? 'visibility-off' : 'visibility'}
                                        size={22}
                                        color={colors.textMuted}
                                    />
                                </TouchableOpacity>
                            </View>

                            {apiResult ? (
                                <View
                                    style={[
                                        styles.apiResult,
                                        { borderColor: apiResultColor, backgroundColor: colors.backgroundAlt },
                                    ]}
                                >
                                    <MaterialIcons
                                        name={
                                            apiResult.tone === 'ok'
                                                ? 'check-circle'
                                                : apiResult.tone === 'warning'
                                                    ? 'warning'
                                                    : 'error'
                                        }
                                        size={20}
                                        color={apiResultColor}
                                    />
                                    <Text style={[styles.apiResultText, { color: colors.text }]}>
                                        {apiResult.message}
                                    </Text>
                                </View>
                            ) : null}

                            <TouchableOpacity
                                style={[
                                    styles.primaryButton,
                                    { backgroundColor: colors.primary },
                                    apiSaving && { opacity: 0.7 },
                                ]}
                                onPress={handleSaveApi}
                                disabled={apiSaving}
                                activeOpacity={0.85}
                            >
                                {apiSaving ? (
                                    <ActivityIndicator color={colors.buttonText} />
                                ) : (
                                    <Text style={[styles.primaryButtonText, { color: colors.buttonText }]}>
                                        Salvar e testar
                                    </Text>
                                )}
                            </TouchableOpacity>

                            {apiConfigured ? (
                                <TouchableOpacity
                                    style={[styles.secondaryButton, { borderColor: DANGER }]}
                                    onPress={handleRemoveApi}
                                    disabled={apiSaving}
                                    activeOpacity={0.8}
                                >
                                    <Text style={[styles.secondaryButtonText, { color: DANGER }]}>
                                        Remover configuração
                                    </Text>
                                </TouchableOpacity>
                            ) : null}
                        </View>
                    </Collapsible>

                    {apiConfigured ? (
                        <>
                            <View style={dividerStyle} />

                            <SettingRow
                                icon="network-check"
                                title="Testar conexão"
                                subtitle={
                                    serverTest.state === 'ok'
                                        ? `Conectado em ${serverTest.ms} ms · ${serverTest.trackers} rastreador(es) no servidor.`
                                        : serverTest.state === 'error'
                                            ? serverTest.message
                                            : 'Verifica se o app alcança o servidor.'
                                }
                                onPress={handleTestServer}
                                disabled={serverTest.state === 'testing'}
                                right={
                                    serverTest.state === 'testing' ? (
                                        <ActivityIndicator color={colors.primary} />
                                    ) : serverTest.state === 'ok' ? (
                                        <MaterialIcons name="check-circle" size={22} color={colors.primary} />
                                    ) : serverTest.state === 'error' ? (
                                        <MaterialIcons name="error" size={22} color={DANGER} />
                                    ) : (
                                        <Chevron />
                                    )
                                }
                            />
                        </>
                    ) : null}
                </View>

                {/* =================================================
                    DADOS DO APARELHO
                ================================================= */}
                <SectionTitle>Dados do aparelho</SectionTitle>
                <View style={cardStyle}>
                    <SettingRow
                        icon="gps-fixed"
                        title="Rastreadores cadastrados"
                        right={<ValueText>{String(trackers.length)}</ValueText>}
                    />
                </View>

                {/* =================================================
                    SOBRE
                ================================================= */}
                <SectionTitle>Sobre</SectionTitle>
                <View style={cardStyle}>
                    <SettingRow
                        icon="info-outline"
                        title="Sobre o app"
                        subtitle="Recursos e código-fonte."
                        onPress={() => navigation.navigate('Info')}
                        right={<Chevron />}
                    />

                    <View style={dividerStyle} />

                    {updaterEnabled ? (
                        <SettingRow
                            icon="system-update"
                            title={updateAvailable ? `Atualizar para ${updateAvailable.versionName}` : 'Verificar atualizações'}
                            subtitle={`Instalada: ${installedVersion.name} (build ${installedVersion.code})`}
                            onPress={handleCheckUpdate}
                            disabled={checkingUpdate}
                            right={checkingUpdate ? <ActivityIndicator color={colors.primary} /> : <Chevron />}
                        />
                    ) : (
                        <SettingRow
                            icon="system-update"
                            title="Atualizações"
                            subtitle={`Instalada: ${installedVersion.name}. Atualização pelo app desativada nesta compilação.`}
                        />
                    )}
                </View>

                {/* =================================================
                    ZONA DE PERIGO
                ================================================= */}
                <SectionTitle>Zona de perigo</SectionTitle>
                <View style={[cardStyle, { borderColor: DANGER }]}>
                    <SettingRow
                        icon="restore"
                        iconColor={DANGER}
                        titleColor={DANGER}
                        title="Restaurar padrões de fábrica"
                        subtitle="Apaga rastreadores, senha, servidor e preferências deste aparelho. Pede a senha do app."
                        onPress={handleFactoryReset}
                        disabled={clearing}
                        right={clearing ? <ActivityIndicator color={DANGER} /> : <Chevron />}
                    />
                </View>

                {/* =================================================
                    SAIR
                ================================================= */}
                <TouchableOpacity
                    style={[styles.logoutButton, { borderColor: DANGER }]}
                    onPress={handleLogout}
                    activeOpacity={0.8}
                >
                    <MaterialIcons name="exit-to-app" size={20} color={DANGER} />
                    <Text style={[styles.logoutText, { color: DANGER }]}>Sair da conta</Text>
                </TouchableOpacity>
            </ScrollView>

            <PasswordConfirmModal
                visible={apiPasswordVisible}
                onClose={() => setApiPasswordVisible(false)}
                onSuccess={handleApiPasswordSuccess}
                title="API do servidor"
                subtitle="Digite a senha do app para ver ou alterar a URL e a chave da API."
            />

            <QrScannerModal
                visible={scannerVisible}
                title="QR do servidor"
                subtitle="No painel do servidor, abra Servidor › Conectar app e aponte a câmera para o QR code."
                onScanned={handleQrScanned}
                onClose={() => setScannerVisible(false)}
            />

            <PasswordConfirmModal
                visible={resetPasswordVisible}
                onClose={() => setResetPasswordVisible(false)}
                onSuccess={handleResetPasswordSuccess}
                title="Confirmar restauração"
                subtitle="Digite a senha do app para apagar todos os dados deste aparelho."
            />
        </SafeAreaView>
    );
}
