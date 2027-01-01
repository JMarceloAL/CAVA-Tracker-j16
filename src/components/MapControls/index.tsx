import React from 'react';

import {
    View,
    TouchableOpacity,
    Switch,
    ActivityIndicator,
    Text,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import FontAwesome from '@expo/vector-icons/FontAwesome';
import Octicons from '@expo/vector-icons/Octicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

import { useTheme } from '../../contexts/ThemeContext';
import { styles } from './styles';

type Props = {
    onShowLastLocation: () => void;

    onRequestSmsLocation: () => void;

    smsLoading: boolean;

    // ============================================================
    // TEMPO REAL
    // ============================================================

    realTimeEnabled: boolean;

    onToggleRealTime: (
        value: boolean
    ) => void;

    checkingRealTime?: boolean;

    realTimeDisabled?: boolean;

    // ============================================================
    // VIGILANTE
    // ============================================================

    vigilanteEnabled: boolean;

    onToggleVigilante: (
        value: boolean
    ) => void;

    checkingVigilante?: boolean;

    vigilanteDisabled?: boolean;
};

export default function MapControls({
    onShowLastLocation,
    onRequestSmsLocation,
    smsLoading,

    realTimeEnabled,
    onToggleRealTime,
    checkingRealTime = false,
    realTimeDisabled = false,

    vigilanteEnabled,
    onToggleVigilante,
    checkingVigilante = false,
    vigilanteDisabled = false,

}: Props) {
    const { colors } = useTheme();

    const primaryButtonStyle = { backgroundColor: colors.primary };

    return (
        <View style={styles.container} pointerEvents="box-none">
            <View style={styles.row} pointerEvents="box-none">
                <View style={styles.group}>
                    {/* ==================================================
                        HISTÓRICO
                    ================================================== */}

                    <TouchableOpacity
                        style={[styles.his, primaryButtonStyle]}
                        onPress={
                            onShowLastLocation
                        }
                        activeOpacity={0.8}
                    >
                        <Octicons
                            name="history"
                            size={24}
                            color="white"
                        />
                    </TouchableOpacity>

                    {/* ==================================================
                        SMS / LOCALIZAÇÃO
                    ================================================== */}

                    <TouchableOpacity
                        style={[styles.sms, primaryButtonStyle]}
                        onPress={
                            onRequestSmsLocation
                        }
                        activeOpacity={0.8}
                        disabled={smsLoading}
                    >
                        {smsLoading ? (
                            <ActivityIndicator
                                size="small"
                                color="#fff"
                            />
                        ) : (
                            <FontAwesome
                                name="map-marker"
                                size={24}
                                color="white"
                            />
                        )}
                    </TouchableOpacity>
                </View>

                <View style={styles.group}>
                    {/* ==================================================
                        MODO VIGILANTE
                    ================================================== */}

                    <View
                        style={
                            styles.vigilanteSwitchWrapper
                        }
                    >
                        <Ionicons
                            name="shield-checkmark-outline"
                            size={25}
                            color={
                                vigilanteEnabled
                                    ? colors.primary
                                    : '#999'
                            }
                            style={styles.signalIcon}
                        />

                        {checkingVigilante ? (
                            <ActivityIndicator
                                size="small"
                                color={colors.primary}
                                style={styles.switch}
                            />
                        ) : (
                            <Switch
                                style={styles.switch}
                                value={
                                    vigilanteEnabled
                                }
                                onValueChange={
                                    onToggleVigilante
                                }
                                disabled={
                                    checkingVigilante ||
                                    vigilanteDisabled
                                }
                            />
                        )}
                    </View>

                    {/* ==================================================
                        TEMPO REAL
                    ================================================== */}

                    <View style={styles.switchWrapper}>
                        <Ionicons
                            name="radio-outline"
                            size={25}
                            color={
                                realTimeEnabled
                                    ? colors.primary
                                    : '#999'
                            }
                            style={styles.signalIcon}
                        />

                        {checkingRealTime ? (
                            <ActivityIndicator
                                size="small"
                                color={colors.primary}
                                style={styles.switch}
                            />
                        ) : (
                            <Switch
                                style={styles.switch}
                                value={
                                    realTimeEnabled
                                }
                                onValueChange={
                                    onToggleRealTime
                                }
                                disabled={
                                    checkingRealTime ||
                                    realTimeDisabled
                                }
                            />
                        )}
                    </View>
                </View>
            </View>
        </View>
    );
}

/**
 * Botão "abrir no mapa externo", no canto de baixo do mapa. Fica fora do
 * MapControls para subir junto com a barra de informações do rastreador.
 */
export function ExternalMapButton({ onPress }: { onPress: () => void }) {
    const { colors } = useTheme();

    return (
        <TouchableOpacity
            style={[styles.fab, { backgroundColor: colors.primary }]}
            onPress={onPress}
            activeOpacity={0.8}
            accessibilityLabel="Abrir no mapa externo"
        >
            <Ionicons
                name="paper-plane"
                size={24}
                color="white"
                style={{
                    marginRight: 2,
                    marginTop: 3,
                }}
            />
        </TouchableOpacity>
    );
}

/** Atalho do Mapa para a tela Rotas: rota daqui até o rastreador. */
export function RouteToTrackerButton({ onPress }: { onPress: () => void }) {
    const { colors } = useTheme();

    return (
        <TouchableOpacity
            style={[styles.fab, { left: 72, backgroundColor: colors.primary }]}
            onPress={onPress}
            activeOpacity={0.8}
            accessibilityLabel="Traçar rota até o rastreador"
        >
            <MaterialCommunityIcons name="directions" size={26} color="white" />
        </TouchableOpacity>
    );
}
