// src/components/FuelSettingsModal/index.tsx
//
// Consumo (km/l) e preço do litro de um veículo, para o custo estimado
// da tela Relatórios. Fica salvo no aparelho, por rastreador.

import React, { useEffect, useState } from 'react';
import { View, Text, Modal, TextInput, TouchableOpacity } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Mesmo visual do modal de senha do app.
import { styles } from '../PasswordConfirmModal/styles';
import { useTheme } from '../../contexts/ThemeContext';
import { PopIn } from '../Motion';

export type FuelSettings = {
    kmPerLiter: number;
    pricePerLiter: number;
};

const KEY_PREFIX = '@cavalleta:fuelSettings:';

export async function loadFuelSettings(trackerId: string): Promise<FuelSettings | null> {
    try {
        const stored = await AsyncStorage.getItem(KEY_PREFIX + trackerId);
        const parsed = stored ? JSON.parse(stored) : null;

        return parsed && parsed.kmPerLiter > 0 && parsed.pricePerLiter > 0 ? parsed : null;
    } catch {
        return null;
    }
}

async function saveFuelSettings(trackerId: string, settings: FuelSettings | null) {
    try {
        if (settings) {
            await AsyncStorage.setItem(KEY_PREFIX + trackerId, JSON.stringify(settings));
        } else {
            await AsyncStorage.removeItem(KEY_PREFIX + trackerId);
        }
    } catch (error) {
        console.warn('Erro ao salvar o consumo do veículo:', error);
    }
}

/** "12,5" ou "12.5" -> 12.5 (NaN se inválido). */
function parseDecimal(text: string): number {
    return Number(text.trim().replace(',', '.'));
}

function toText(value?: number): string {
    return value ? String(value).replace('.', ',') : '';
}

type Props = {
    visible: boolean;
    trackerId: string;
    current: FuelSettings | null;
    onClose: () => void;
    onSaved: (settings: FuelSettings | null) => void;
};

export default function FuelSettingsModal({ visible, trackerId, current, onClose, onSaved }: Props) {
    const { isDark, colors } = useTheme();

    const [kmPerLiter, setKmPerLiter] = useState('');
    const [price, setPrice] = useState('');
    const [errorText, setErrorText] = useState<string | null>(null);

    useEffect(() => {
        if (visible) {
            setKmPerLiter(toText(current?.kmPerLiter));
            setPrice(toText(current?.pricePerLiter));
            setErrorText(null);
        }
    }, [visible, current]);

    async function handleSave() {
        const settings = {
            kmPerLiter: parseDecimal(kmPerLiter),
            pricePerLiter: parseDecimal(price),
        };

        if (!(settings.kmPerLiter > 0) || !(settings.pricePerLiter > 0)) {
            setErrorText('Informe o consumo (km por litro) e o preço do litro, maiores que zero.');
            return;
        }

        await saveFuelSettings(trackerId, settings);
        onSaved(settings);
    }

    async function handleClear() {
        await saveFuelSettings(trackerId, null);
        onSaved(null);
    }

    const placeholderColor = isDark ? '#AFB9C7' : '#8E8E93';
    const inputStyle = [styles.input, isDark && styles.darkInput];
    const subtitleStyle = [styles.subtitle, isDark && styles.darkSubtitle];

    return (
        <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
            <View style={styles.overlay}>
                <PopIn variant="dialog" style={[styles.container, isDark && styles.darkContainer]}>
                    <View style={[styles.iconCircle, isDark && styles.darkIconCircle]}>
                        <MaterialIcons name="local-gas-station" size={26} color={colors.primary} />
                    </View>

                    <Text style={[styles.title, isDark && styles.darkTitle]}>Custo estimado</Text>
                    <Text style={subtitleStyle}>
                        Informe o consumo médio do veículo e o preço do combustível. Fica salvo
                        só neste aparelho.
                    </Text>

                    <TextInput
                        style={inputStyle}
                        placeholder="Consumo (km por litro), ex.: 12,5"
                        placeholderTextColor={placeholderColor}
                        keyboardType="decimal-pad"
                        value={kmPerLiter}
                        onChangeText={setKmPerLiter}
                    />

                    <TextInput
                        style={inputStyle}
                        placeholder="Preço do litro (R$), ex.: 6,29"
                        placeholderTextColor={placeholderColor}
                        keyboardType="decimal-pad"
                        value={price}
                        onChangeText={setPrice}
                    />

                    {errorText ? (
                        <Text style={[subtitleStyle, { color: '#D95C5C', marginTop: -6 }]}>{errorText}</Text>
                    ) : null}

                    <TouchableOpacity
                        style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                        onPress={() => void handleSave()}
                    >
                        <Text style={styles.primaryButtonText}>Salvar</Text>
                    </TouchableOpacity>

                    {current && (
                        <TouchableOpacity style={styles.cancelButton} onPress={() => void handleClear()}>
                            <Text style={[styles.cancelButtonText, isDark && styles.darkCancelButtonText]}>
                                Remover
                            </Text>
                        </TouchableOpacity>
                    )}

                    <TouchableOpacity style={styles.cancelButton} onPress={onClose}>
                        <Text style={[styles.cancelButtonText, isDark && styles.darkCancelButtonText]}>
                            Cancelar
                        </Text>
                    </TouchableOpacity>
                </PopIn>
            </View>
        </Modal>
    );
}
