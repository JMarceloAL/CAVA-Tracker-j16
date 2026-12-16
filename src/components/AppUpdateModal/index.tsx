import React from 'react';
import {
    View,
    Text,
    Modal,
    ScrollView,
    TouchableOpacity,
    ActivityIndicator,
} from 'react-native';

import { MaterialIcons } from '@expo/vector-icons';

import { styles } from './styles';
import { useTheme } from '../../contexts/ThemeContext';
import type { UpdatePhase } from '../../contexts/AppUpdateContext';
import { getInstalledVersion, type AppUpdateInfo } from '../../services/AppUpdate';
import { PopIn } from '../Motion';

type Props = {
    visible: boolean;
    info: AppUpdateInfo;
    phase: UpdatePhase;
    progress: number;
    errorMessage: string | null;
    onUpdate: () => void;
    onInstall: () => void;
    onDismiss: () => void;
};

/**
 * Aviso de nova versão: notas, barra de download e botão que abre o
 * instalador do Android. Versão obrigatória não tem "Depois".
 */
export default function AppUpdateModal({
    visible,
    info,
    phase,
    progress,
    errorMessage,
    onUpdate,
    onInstall,
    onDismiss,
}: Props) {
    const { colors } = useTheme();

    const installed = getInstalledVersion();
    const canDismiss = !info.mandatory;
    const percent = Math.round(progress * 100);

    const subtitle = info.mandatory
        ? 'Esta atualização é obrigatória para continuar usando o app.'
        : `Você está na versão ${installed.name}.`;

    let primaryLabel = 'Atualizar agora';
    let onPrimary = onUpdate;

    if (phase === 'ready') {
        primaryLabel = 'Instalar';
        onPrimary = onInstall;
    } else if (phase === 'error') {
        primaryLabel = 'Tentar de novo';
    }

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={canDismiss ? onDismiss : () => {}}
        >
            <View style={styles.overlay}>
                <PopIn variant="dialog" style={[styles.container, { backgroundColor: colors.surface }]}>
                    <View style={[styles.iconCircle, { backgroundColor: colors.backgroundAlt }]}>
                        <MaterialIcons name="system-update" size={26} color={colors.primary} />
                    </View>

                    <Text style={[styles.title, { color: colors.text }]}>
                        Versão {info.versionName} disponível
                    </Text>
                    <Text style={[styles.subtitle, { color: colors.textMuted }]}>{subtitle}</Text>

                    {info.notes ? (
                        <ScrollView
                            style={[styles.notesBox, { backgroundColor: colors.backgroundAlt }]}
                            contentContainerStyle={styles.notesContent}
                        >
                            <Text style={[styles.notesText, { color: colors.text }]}>{info.notes}</Text>
                        </ScrollView>
                    ) : null}

                    {phase === 'downloading' ? (
                        <View style={styles.progressArea}>
                            <View style={[styles.progressTrack, { backgroundColor: colors.backgroundAlt }]}>
                                <View
                                    style={[
                                        styles.progressFill,
                                        { width: `${percent}%`, backgroundColor: colors.primary },
                                    ]}
                                />
                            </View>
                            <Text style={[styles.progressText, { color: colors.textMuted }]}>
                                Baixando… {percent}%
                            </Text>
                        </View>
                    ) : null}

                    {phase === 'ready' ? (
                        <Text style={[styles.hint, { color: colors.textMuted }]}>
                            Se o Android pedir, permita "Instalar apps desconhecidos" para este
                            app e volte aqui.
                        </Text>
                    ) : null}

                    {phase === 'error' && errorMessage ? (
                        <Text style={[styles.hint, styles.errorText]}>{errorMessage}</Text>
                    ) : null}

                    {phase === 'downloading' ? (
                        <View style={[styles.primaryButton, { backgroundColor: colors.primary, opacity: 0.6 }]}>
                            <ActivityIndicator color={colors.buttonText} />
                        </View>
                    ) : (
                        <TouchableOpacity
                            style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                            onPress={onPrimary}
                            activeOpacity={0.8}
                        >
                            <Text style={[styles.primaryButtonText, { color: colors.buttonText }]}>
                                {primaryLabel}
                            </Text>
                        </TouchableOpacity>
                    )}

                    {canDismiss ? (
                        <TouchableOpacity style={styles.cancelButton} onPress={onDismiss}>
                            <Text style={[styles.cancelButtonText, { color: colors.textMuted }]}>
                                {phase === 'downloading' ? 'Cancelar' : 'Depois'}
                            </Text>
                        </TouchableOpacity>
                    ) : null}
                </PopIn>
            </View>
        </Modal>
    );
}
