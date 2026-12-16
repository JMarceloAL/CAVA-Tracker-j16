// src/screens/Settings/components.tsx
//
// Peças visuais da tela de Configurações (fora do componente para não
// remontar a cada render).

import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { styles } from './styles';
import { useTheme } from '../../contexts/ThemeContext';
import { RotatingChevron } from '../../components/AnimatedDropdown';

export const DANGER = '#D32F2F';
export const WARNING = '#E08A00';

type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

export function SectionTitle({ children }: { children: string }) {
    const { colors } = useTheme();

    return <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>{children}</Text>;
}

export function SettingRow({
    icon,
    title,
    subtitle,
    onPress,
    right,
    iconColor,
    titleColor,
    disabled,
}: {
    icon: IconName;
    title: string;
    subtitle?: string;
    onPress?: () => void;
    right?: React.ReactNode;
    iconColor?: string;
    titleColor?: string;
    disabled?: boolean;
}) {
    const { colors } = useTheme();

    const content = (
        <>
            <View style={[styles.rowIcon, { backgroundColor: colors.backgroundAlt }]}>
                <MaterialIcons name={icon} size={20} color={iconColor ?? colors.primary} />
            </View>

            <View style={styles.rowText}>
                <Text style={[styles.rowTitle, { color: titleColor ?? colors.text }]}>{title}</Text>
                {subtitle ? (
                    <Text style={[styles.rowSubtitle, { color: colors.textMuted }]}>{subtitle}</Text>
                ) : null}
            </View>

            {right}
        </>
    );

    if (!onPress) {
        return <View style={styles.row}>{content}</View>;
    }

    return (
        <TouchableOpacity
            style={[styles.row, disabled && { opacity: 0.6 }]}
            onPress={onPress}
            disabled={disabled}
            activeOpacity={0.7}
        >
            {content}
        </TouchableOpacity>
    );
}

export function Chevron({ open }: { open?: boolean }) {
    const { colors } = useTheme();

    if (open === undefined) {
        return <MaterialIcons name="chevron-right" size={24} color={colors.textMuted} />;
    }

    return (
        <RotatingChevron open={open}>
            <MaterialIcons name="expand-more" size={24} color={colors.textMuted} />
        </RotatingChevron>
    );
}

export function ValueText({ children, color }: { children: string; color?: string }) {
    const { colors } = useTheme();

    return (
        <Text style={[styles.rowValue, { color: color ?? colors.textMuted }]} numberOfLines={1}>
            {children}
        </Text>
    );
}

export function StopButton({ onPress }: { onPress: () => void }) {
    return (
        <TouchableOpacity
            style={[styles.smallButton, { borderColor: DANGER }]}
            onPress={onPress}
            activeOpacity={0.8}
        >
            <Text style={[styles.smallButtonText, { color: DANGER }]}>Desligar</Text>
        </TouchableOpacity>
    );
}
