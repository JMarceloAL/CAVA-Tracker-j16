import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 16,
    },
    container: {
        width: '100%',
        maxWidth: 420,
        borderRadius: 16,
        padding: 16,
    },
    title: {
        fontSize: 17,
        fontWeight: '700',
        textAlign: 'center',
        marginBottom: 8,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
    },
    navButton: {
        width: 40,
        height: 40,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    monthGroup: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    monthText: {
        fontSize: 16,
        fontWeight: '700',
    },
    weekRow: {
        flexDirection: 'row',
        marginBottom: 4,
    },
    weekday: {
        width: `${100 / 7}%`,
        textAlign: 'center',
        fontSize: 12,
        fontWeight: '700',
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    cell: {
        width: `${100 / 7}%`,
        alignItems: 'center',
        paddingVertical: 3,
    },
    dayCircle: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
    },
    dayText: {
        fontSize: 14,
        fontWeight: '600',
    },
    dot: {
        width: 5,
        height: 5,
        borderRadius: 3,
        marginTop: 2,
    },
    disabled: {
        opacity: 0.3,
    },
    legend: {
        fontSize: 12,
        textAlign: 'center',
        marginTop: 8,
    },
    footer: {
        marginTop: 14,
        gap: 6,
    },
    todayButton: {
        height: 46,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
    },
    todayButtonText: {
        fontSize: 15,
        fontWeight: '700',
    },
    closeButton: {
        alignItems: 'center',
        paddingVertical: 10,
    },
    closeButtonText: {
        fontSize: 14,
    },
});
