import React, { useEffect, useState } from 'react';

import {
    View,
    Text,
    Modal,
    TextInput,
    TouchableOpacity,
    Alert,
    ActivityIndicator,
} from 'react-native';

import { styles } from './styles';
import { normalizeToE164 } from '../../../utils/phone';
import { useTheme } from '../../../contexts/ThemeContext';
import { PopIn } from '../../Motion';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
    fetchTrackerVehicle,
    saveTrackerVehicle,
    type RouteVehicle,
} from '../../../services/TrackerApiService';
import { VEHICLES } from '../../../utils/routing';

// IMEI padrão tem 15 dígitos (etiqueta do aparelho / resposta do PARAM#).
const IMEI_LENGTH = 15;

interface Props {

    visible: boolean;

    onClose(): void;

    /**
     * phone vazio = rastreador sem comandos SMS (só servidor).
     * imei undefined = não informado (detectado via PARAM# se houver telefone).
     */
    onAdd(name: string, phone: string, imei?: string): Promise<void> | void;

    initialName?: string;

    /** DDD + número (ex: 61999999999), como o usuário digita. */
    initialPhone?: string;

    initialImei?: string;

    title?: string;

    submitLabel?: string;

    /**
     * Ao editar um rastreador com IMEI: mostra o tipo de veículo (padrão
     * da tela Rotas, guardado no servidor). Servidor sem rotas: some.
     */
    vehicleImei?: string;

}

export default function AddTrackerModal({

    visible,

    onClose,

    onAdd,

    initialName = '',

    initialPhone = '',

    initialImei = '',

    title = 'Novo Rastreador',

    submitLabel = 'Adicionar',

    vehicleImei,

}: Props) {

    const { isDark, colors } = useTheme();
    const [name, setName] = useState(initialName);
    const [phone, setPhone] = useState(initialPhone);
    const [imei, setImei] = useState(initialImei);
    const [loading, setLoading] = useState(false);

    // Tipo de veículo: o lido do servidor e o escolhido (null = não mostra).
    const [savedVehicle, setSavedVehicle] = useState<RouteVehicle | null>(null);
    const [vehicle, setVehicle] = useState<RouteVehicle | null>(null);

    useEffect(() => {
        setSavedVehicle(null);
        setVehicle(null);

        if (!visible || !vehicleImei) return;

        let alive = true;

        fetchTrackerVehicle(vehicleImei)
            .then(value => {
                if (!alive) return;

                setSavedVehicle(value);
                setVehicle(value);
            })
            .catch(() => undefined);

        return () => {
            alive = false;
        };
    }, [visible, vehicleImei]);

    useEffect(() => {
        setName(initialName);
        setPhone(initialPhone);
        setImei(initialImei);
    }, [initialName, initialPhone, initialImei, visible]);

    async function handleAdd() {
        if (loading) return;

        if (name.trim() === '') {
            Alert.alert('Aviso', 'Preencha o nome do rastreador.');
            return;
        }

        // Telefone = comandos SMS; IMEI = servidor. Precisa de pelo menos um.
        if (phone === '' && imei === '') {
            Alert.alert(
                'Aviso',
                'Informe o número do chip (para usar comandos SMS), o IMEI (para acompanhar pelo servidor) ou os dois.'
            );
            return;
        }

        if (phone !== '' && phone.length < 10) {
            Alert.alert('Aviso', 'Número inválido. Digite o DDD + número (ex: 61999999999).');
            return;
        }

        if (imei !== '' && imei.length !== IMEI_LENGTH) {
            Alert.alert('Aviso', `IMEI inválido. O IMEI deve ter ${IMEI_LENGTH} dígitos.`);
            return;
        }

        try {
            setLoading(true);

            if (vehicleImei && vehicle && vehicle !== savedVehicle) {
                try {
                    await saveTrackerVehicle(vehicleImei, vehicle);
                } catch (error) {
                    Alert.alert(
                        'Tipo de veículo',
                        error instanceof Error ? error.message : 'Não foi possível salvar o tipo de veículo.'
                    );
                }
            }

            await onAdd(
                name,
                phone !== '' ? normalizeToE164(phone) : '',
                imei !== '' ? imei : undefined
            );
        } catch (error: any) {
            Alert.alert(
                'Erro ao adicionar rastreador',
                error instanceof Error ? error.message : 'Erro desconhecido'
            );
        } finally {
            // Não limpa os campos aqui: se o cadastro falhar, o modal
            // continua aberto com o que foi digitado. Ao reabrir, o
            // useEffect acima reinicia os campos.
            setLoading(false);
        }
    }

    function handleClose() {
        setName('');
        setPhone('');
        setImei('');
        onClose();
    }

    function handleNameChange(value: string) {
        if (value.length <= 25) {
            setName(value);
        }
    }

    function handlePhoneChange(value: string) {
        const onlyNumbers = value.replace(/\D/g, '');

        if (onlyNumbers.length <= 11) {
            setPhone(onlyNumbers);
        }
    }

    function handleImeiChange(value: string) {
        const onlyNumbers = value.replace(/\D/g, '');

        if (onlyNumbers.length <= IMEI_LENGTH) {
            setImei(onlyNumbers);
        }
    }

    const containerStyle = [styles.container, isDark && styles.darkContainer];
    const titleStyle = [styles.title, isDark && styles.darkTitle];
    const inputStyle = [styles.input, styles.inputSpacing, isDark && styles.darkInput];
    const cancelTextStyle = [styles.cancelButtonText, isDark && styles.darkCancelButtonText];
    const hintStyle = [styles.hintText, isDark && styles.darkHintText];

    return (

        <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>

            <View style={styles.overlay}>

                <PopIn variant="dialog" style={containerStyle}>
                    {loading ? (
                        <View style={styles.loadingContainer}>
                            <ActivityIndicator size="large" color={isDark ? '#F3F4F6' : colors.primary} />
                            <Text style={[styles.loadingText, isDark && styles.darkLoadingText]}>
                                {imei !== ''
                                    ? 'Verificando IMEI...'
                                    : 'Conectando ao rastreador...'}
                            </Text>
                        </View>
                    ) : (
                        <>
                            <Text style={titleStyle}>{title}</Text>

                            <TextInput
                                placeholder="Nome"
                                placeholderTextColor={isDark ? '#AFB9C7' : '#8E8E93'}
                                value={name}
                                onChangeText={handleNameChange}
                                style={inputStyle}
                                editable={!loading}
                            />

                            <TextInput
                                placeholder="Número do chip (ex: 11912345678)"
                                placeholderTextColor={isDark ? '#AFB9C7' : '#8E8E93'}
                                keyboardType="phone-pad"
                                value={phone}
                                onChangeText={handlePhoneChange}
                                maxLength={11}
                                style={[inputStyle, styles.fieldWithHint]}
                                editable={!loading}
                            />
                            <Text style={hintStyle}>
                                Usado para comandos SMS e localização por SMS.
                            </Text>

                            <TextInput
                                placeholder="IMEI (15 dígitos)"
                                placeholderTextColor={isDark ? '#AFB9C7' : '#8E8E93'}
                                keyboardType="number-pad"
                                value={imei}
                                onChangeText={handleImeiChange}
                                maxLength={IMEI_LENGTH}
                                style={[inputStyle, styles.fieldWithHint]}
                                editable={!loading}
                            />
                            <Text style={hintStyle}>
                                Usado para acompanhar em tempo real pelo servidor. Se já souber (etiqueta do aparelho ou caixa), o app não precisa enviar SMS.
                            </Text>

                            {vehicle && (
                                <>
                                    <Text style={[hintStyle, { marginTop: 4, marginBottom: 6, fontWeight: '700' }]}>Tipo de veículo</Text>
                                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
                                        {VEHICLES.map(item => {
                                            const on = item.id === vehicle;

                                            return (
                                                <TouchableOpacity
                                                    key={item.id}
                                                    onPress={() => setVehicle(item.id)}
                                                    accessibilityLabel={item.name}
                                                    accessibilityState={{ selected: on }}
                                                    style={{
                                                        width: 44,
                                                        height: 40,
                                                        borderRadius: 10,
                                                        borderWidth: 1,
                                                        borderColor: on ? colors.primary : colors.border,
                                                        backgroundColor: on ? colors.surfaceAlt : colors.surface,
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                    }}
                                                >
                                                    <MaterialCommunityIcons name={item.icon} size={22} color={on ? colors.primary : colors.textMuted} />
                                                </TouchableOpacity>
                                            );
                                        })}
                                    </View>
                                    <Text style={[hintStyle, { marginBottom: 12 }]}>
                                        {VEHICLES.find(item => item.id === vehicle)?.name} · vem marcado ao traçar rotas; dá para trocar em cada rota.
                                    </Text>
                                </>
                            )}

                            <TouchableOpacity style={[styles.primaryButton, { backgroundColor: colors.primary }]} onPress={handleAdd} disabled={loading}>
                                <Text style={styles.primaryButtonText}>{submitLabel}</Text>
                            </TouchableOpacity>

                            <TouchableOpacity style={styles.cancelButton} onPress={handleClose} disabled={loading}>
                                <Text style={cancelTextStyle}>Cancelar</Text>
                            </TouchableOpacity>
                        </>
                    )}
                </PopIn>

            </View>

        </Modal>

    );

}
