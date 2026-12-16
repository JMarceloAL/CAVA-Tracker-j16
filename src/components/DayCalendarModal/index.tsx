// src/components/DayCalendarModal/index.tsx
//
// Calendário de um mês para escolher o dia do Histórico. Datas
// "AAAA-MM-DD" no horário de Brasília (as mesmas de utils/dayTrack).
// Os dias com dados no servidor ganham um ponto (loadMarks).

import React, { useEffect, useState } from 'react';
import { View, Text, Modal, TouchableOpacity, ActivityIndicator } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';

import { useTheme } from '../../contexts/ThemeContext';
import { PopIn } from '../Motion';
import { styles } from './styles';

const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

type Props = {
    visible: boolean;
    selectedDate: string;
    /** Primeiro e último dia que dá para escolher ("AAAA-MM-DD"). */
    minDate: string;
    maxDate: string;
    onSelect: (date: string) => void;
    onClose: () => void;
    /** Dias ("AAAA-MM-DD") com dados num mês ("AAAA-MM"). */
    loadMarks?: (month: string) => Promise<string[]>;
    /** Ex.: "Data inicial". Sem título, só o mês. */
    title?: string;
};

function shiftMonth(month: string, delta: number): string {
    const [year, monthNumber] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));

    return date.toISOString().slice(0, 7);
}

function monthLabel(month: string): string {
    const text = new Date(`${month}-01T12:00:00Z`).toLocaleDateString('pt-BR', {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    });

    return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Células do mês: null para os dias antes do dia 1 (alinha a semana). */
function monthCells(month: string): (string | null)[] {
    const [year, monthNumber] = month.split('-').map(Number);
    const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();

    const cells: (string | null)[] = Array(firstWeekday).fill(null);

    for (let day = 1; day <= daysInMonth; day++) {
        cells.push(`${month}-${String(day).padStart(2, '0')}`);
    }

    return cells;
}

export default function DayCalendarModal({
    visible,
    selectedDate,
    minDate,
    maxDate,
    onSelect,
    onClose,
    loadMarks,
    title,
}: Props) {
    const { colors } = useTheme();

    const [month, setMonth] = useState(selectedDate.slice(0, 7));
    const [marked, setMarked] = useState<Set<string>>(new Set());
    const [loadingMarks, setLoadingMarks] = useState(false);

    // Abre sempre no mês do dia escolhido.
    useEffect(() => {
        if (visible) {
            setMonth(selectedDate.slice(0, 7));
        }
    }, [visible, selectedDate]);

    useEffect(() => {
        if (!visible || !loadMarks) {
            return;
        }

        let cancelled = false;

        setMarked(new Set());
        setLoadingMarks(true);

        loadMarks(month)
            .then(days => {
                if (!cancelled) setMarked(new Set(days));
            })
            .catch(() => {})
            .finally(() => {
                if (!cancelled) setLoadingMarks(false);
            });

        return () => {
            cancelled = true;
        };
    }, [visible, month, loadMarks]);

    const canGoBack = month > minDate.slice(0, 7);
    const canGoForward = month < maxDate.slice(0, 7);

    const containerStyle = [styles.container, { backgroundColor: colors.surface }];

    return (
        <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
            <View style={styles.overlay}>
                <PopIn variant="dialog" style={containerStyle}>
                    {title ? (
                        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
                    ) : null}

                    <View style={styles.header}>
                        <TouchableOpacity
                            style={[styles.navButton, !canGoBack && styles.disabled]}
                            onPress={() => setMonth(prev => shiftMonth(prev, -1))}
                            disabled={!canGoBack}
                            accessibilityLabel="Mês anterior"
                        >
                            <MaterialIcons name="chevron-left" size={24} color={colors.text} />
                        </TouchableOpacity>

                        <View style={styles.monthGroup}>
                            <Text style={[styles.monthText, { color: colors.text }]}>{monthLabel(month)}</Text>
                            {loadingMarks && <ActivityIndicator size="small" color={colors.primary} />}
                        </View>

                        <TouchableOpacity
                            style={[styles.navButton, !canGoForward && styles.disabled]}
                            onPress={() => setMonth(prev => shiftMonth(prev, 1))}
                            disabled={!canGoForward}
                            accessibilityLabel="Próximo mês"
                        >
                            <MaterialIcons name="chevron-right" size={24} color={colors.text} />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.weekRow}>
                        {WEEKDAYS.map((label, index) => (
                            <Text key={index} style={[styles.weekday, { color: colors.textMuted }]}>
                                {label}
                            </Text>
                        ))}
                    </View>

                    <View style={styles.grid}>
                        {monthCells(month).map((date, index) => {
                            if (!date) {
                                return <View key={`vazio-${index}`} style={styles.cell} />;
                            }

                            const disabled = date < minDate || date > maxDate;
                            const selected = date === selectedDate;
                            const isToday = date === maxDate;

                            return (
                                <TouchableOpacity
                                    key={date}
                                    style={styles.cell}
                                    onPress={() => onSelect(date)}
                                    disabled={disabled}
                                    activeOpacity={0.7}
                                >
                                    <View
                                        style={[
                                            styles.dayCircle,
                                            isToday && !selected && { borderColor: colors.primary, borderWidth: 1 },
                                            selected && { backgroundColor: colors.primary },
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.dayText,
                                                { color: selected ? colors.buttonText : colors.text },
                                                disabled && styles.disabled,
                                            ]}
                                        >
                                            {Number(date.slice(8))}
                                        </Text>
                                    </View>

                                    <View
                                        style={[
                                            styles.dot,
                                            { backgroundColor: marked.has(date) ? colors.primary : 'transparent' },
                                        ]}
                                    />
                                </TouchableOpacity>
                            );
                        })}
                    </View>

                    <Text style={[styles.legend, { color: colors.textMuted }]}>
                        • dias com dados no servidor
                    </Text>

                    <View style={styles.footer}>
                        <TouchableOpacity
                            style={[styles.todayButton, { backgroundColor: colors.primary }]}
                            onPress={() => onSelect(maxDate)}
                            activeOpacity={0.85}
                        >
                            <Text style={[styles.todayButtonText, { color: colors.buttonText }]}>Hoje</Text>
                        </TouchableOpacity>

                        <TouchableOpacity style={styles.closeButton} onPress={onClose}>
                            <Text style={[styles.closeButtonText, { color: colors.textMuted }]}>
                                Fechar
                            </Text>
                        </TouchableOpacity>
                    </View>
                </PopIn>
            </View>
        </Modal>
    );
}
