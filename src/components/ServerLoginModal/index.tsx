// src/components/ServerLoginModal/index.tsx
//
// Login com o usuário e a senha do SERVIDOR (os mesmos do monitor web),
// exigido para os comandos de configuração e controle enviados pela
// internet. Não é a senha do app.
//
// A senha não é guardada: o servidor devolve um token curto
// (ApiCommandSession), que a tela mantém só na memória. O nome do
// usuário é lembrado para a próxima vez.

import React, { useEffect, useState } from 'react';
import {
    View,
    Text,
    Modal,
    TextInput,
    TouchableOpacity,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Mesmo visual do modal de senha do app.
import { styles } from '../PasswordConfirmModal/styles';
import { useTheme } from '../../contexts/ThemeContext';
import { PopIn } from '../Motion';
import {
    openCommandSession,
    type ApiCommandSession,
} from '../../services/TrackerApiService';

const USERNAME_KEY = '@cavalleta:serverCommandUser';

type Props = {
    visible: boolean;
    onClose: () => void;
    onSuccess: (session: ApiCommandSession) => void;
};

/** Mensagem para cada resposta do POST /api/comandos/sessao. */
function loginErrorMessage(error: any): string {
    const data = error?.data ?? {};

    if (error?.status === 429) {
        const minutes = Math.max(1, Math.ceil(Number(data.esperarSegundos) / 60) || 1);
        return `Muitas tentativas. Aguarde ${minutes} min e tente de novo.`;
    }

    if (error?.status === 401) {
        const remaining = Number(data.restantes);

        if (Number(data.esperarSegundos) > 0) {
            return 'Muitas tentativas. O acesso ficou bloqueado por alguns minutos.';
        }

        return 'Usuário ou senha do servidor inválidos.' +
            (remaining > 0 ? ` Tentativas restantes: ${remaining}.` : '');
    }

    // 403 (senha padrão) e 409 (servidor sem usuário) já vêm explicados.
    return error instanceof Error ? error.message : 'Não foi possível entrar agora.';
}

export default function ServerLoginModal({ visible, onClose, onSuccess }: Props) {
    const { isDark, colors } = useTheme();

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [checking, setChecking] = useState(false);
    const [errorText, setErrorText] = useState<string | null>(null);

    useEffect(() => {
        if (!visible) {
            return;
        }

        setPassword('');
        setErrorText(null);

        AsyncStorage.getItem(USERNAME_KEY)
            .then(saved => {
                if (saved) setUsername(saved);
            })
            .catch(() => {});
    }, [visible]);

    async function handleConfirm() {
        const user = username.trim();

        if (!user || !password) {
            setErrorText('Preencha o usuário e a senha do servidor.');
            return;
        }

        setChecking(true);
        setErrorText(null);

        try {
            const session = await openCommandSession(user, password);

            setPassword('');
            AsyncStorage.setItem(USERNAME_KEY, user).catch(() => {});
            onSuccess(session);
        } catch (error) {
            setPassword('');
            setErrorText(loginErrorMessage(error));
        } finally {
            setChecking(false);
        }
    }

    function handleClose() {
        setPassword('');
        onClose();
    }

    const containerStyle = [styles.container, isDark && styles.darkContainer];
    const iconCircleStyle = [styles.iconCircle, isDark && styles.darkIconCircle];
    const titleStyle = [styles.title, isDark && styles.darkTitle];
    const subtitleStyle = [styles.subtitle, isDark && styles.darkSubtitle];
    const inputStyle = [styles.input, isDark && styles.darkInput];
    const cancelTextStyle = [styles.cancelButtonText, isDark && styles.darkCancelButtonText];
    const primaryButtonStyle = [styles.primaryButton, { backgroundColor: colors.primary }];

    return (
        <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
            <View style={styles.overlay}>
                <PopIn variant="dialog" style={containerStyle}>
                    <View style={iconCircleStyle}>
                        <MaterialIcons name="dns" size={26} color={colors.primary} />
                    </View>

                    <Text style={titleStyle}>Login do servidor</Text>
                    <Text style={subtitleStyle}>
                        Comandos de configuração pela internet exigem o usuário e a
                        senha do servidor (os mesmos do monitor web).
                    </Text>

                    <TextInput
                        style={inputStyle}
                        placeholder="Usuário do servidor"
                        placeholderTextColor={isDark ? '#AFB9C7' : '#8E8E93'}
                        value={username}
                        onChangeText={setUsername}
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={!checking}
                    />

                    <TextInput
                        style={inputStyle}
                        placeholder="Senha do servidor"
                        placeholderTextColor={isDark ? '#AFB9C7' : '#8E8E93'}
                        value={password}
                        onChangeText={setPassword}
                        secureTextEntry
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={!checking}
                        onSubmitEditing={handleConfirm}
                    />

                    {errorText ? (
                        <Text style={[subtitleStyle, { color: '#D95C5C', marginTop: -6 }]}>
                            {errorText}
                        </Text>
                    ) : null}

                    <TouchableOpacity
                        style={primaryButtonStyle}
                        onPress={handleConfirm}
                        disabled={checking}
                    >
                        <Text style={styles.primaryButtonText}>
                            {checking ? 'Entrando...' : 'Entrar'}
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={styles.cancelButton}
                        onPress={handleClose}
                        disabled={checking}
                    >
                        <Text style={cancelTextStyle}>Cancelar</Text>
                    </TouchableOpacity>
                </PopIn>
            </View>
        </Modal>
    );
}
