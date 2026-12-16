// src/components/QrScannerModal/index.tsx
//
// Câmera em tela cheia que lê um QR code (expo-camera, CameraView) e
// devolve o texto lido uma vez só. Usado em Configurações › Servidor
// para o QR "Conectar app" do painel do servidor.
//
// Só uma câmera pode ficar ativa por vez: o CameraView só é montado
// enquanto o modal está aberto.

import React, { useEffect, useRef } from 'react';
import {
    View,
    Text,
    Modal,
    TouchableOpacity,
    Linking,
} from 'react-native';

import { MaterialIcons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';

import { styles } from './styles';
import { useTheme } from '../../contexts/ThemeContext';

type Props = {
    visible: boolean;
    title?: string;
    subtitle?: string;
    onScanned: (data: string) => void;
    onClose: () => void;
};

export default function QrScannerModal({
    visible,
    title = 'Ler QR code',
    subtitle = 'Aponte a câmera para o QR code.',
    onScanned,
    onClose,
}: Props) {
    const { colors } = useTheme();
    const [permission, requestPermission] = useCameraPermissions();

    // O leitor dispara várias vezes por segundo: só a primeira leitura vale.
    const scannedRef = useRef(false);

    useEffect(() => {
        if (!visible) {
            return;
        }

        scannedRef.current = false;

        if (permission && !permission.granted && permission.canAskAgain) {
            void requestPermission();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible, permission?.granted]);

    function handleScanned({ data }: BarcodeScanningResult) {
        if (scannedRef.current || !data) {
            return;
        }

        scannedRef.current = true;
        onScanned(data);
    }

    function renderPermission() {
        const blocked = permission && !permission.granted && !permission.canAskAgain;

        return (
            <View style={[styles.permissionWrap, { backgroundColor: colors.background }]}>
                <View style={[styles.permissionCard, { backgroundColor: colors.surface }]}>
                    <MaterialIcons name="photo-camera" size={40} color={colors.primary} />
                    <Text style={[styles.permissionTitle, { color: colors.text }]}>Acesso à câmera</Text>
                    <Text style={[styles.permissionText, { color: colors.textMuted }]}>
                        {blocked
                            ? 'O acesso à câmera foi negado. Libere nos ajustes do Android para ler o QR code.'
                            : 'O app usa a câmera só para ler o QR code do servidor.'}
                    </Text>

                    <TouchableOpacity
                        style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                        onPress={() =>
                            blocked
                                ? Linking.openSettings().catch(() => undefined)
                                : void requestPermission()
                        }
                        activeOpacity={0.85}
                    >
                        <Text style={[styles.primaryButtonText, { color: colors.buttonText }]}>
                            {blocked ? 'Abrir ajustes' : 'Permitir câmera'}
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity style={styles.cancelButton} onPress={onClose}>
                        <Text style={[styles.cancelButtonText, { color: colors.textMuted }]}>Cancelar</Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
            {visible && permission?.granted ? (
                <View style={styles.container}>
                    <CameraView
                        style={styles.camera}
                        facing="back"
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onBarcodeScanned={handleScanned}
                    />

                    <View style={styles.overlay} pointerEvents="box-none">
                        <View style={styles.header}>
                            <Text style={styles.title}>{title}</Text>
                            <Text style={styles.subtitle}>{subtitle}</Text>
                        </View>

                        <View style={styles.frame} />

                        <TouchableOpacity style={styles.closeButton} onPress={onClose} activeOpacity={0.8}>
                            <MaterialIcons name="close" size={20} color="#FFFFFF" />
                            <Text style={styles.closeButtonText}>Cancelar</Text>
                        </TouchableOpacity>
                    </View>
                </View>
            ) : visible ? (
                renderPermission()
            ) : null}
        </Modal>
    );
}
