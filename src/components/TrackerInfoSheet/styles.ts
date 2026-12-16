import { StyleSheet } from 'react-native';

// As cores vêm do tema (useTheme) no componente; aqui ficam só medidas
// e tipografia.
export const styles = StyleSheet.create({
    sheet: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
        borderWidth: 1,
        borderBottomWidth: 0,
        elevation: 12,
        shadowColor: '#000',
        shadowOpacity: 0.16,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: -3 },
        zIndex: 30,
        overflow: 'hidden',
    },

    // ============================================================
    // CABEÇALHO (área de arrastar)
    // ============================================================

    header: {
        paddingHorizontal: 16,
        paddingBottom: 10,
    },
    handleArea: {
        alignItems: 'center',
        paddingTop: 8,
        paddingBottom: 8,
    },
    handle: {
        width: 42,
        height: 5,
        borderRadius: 3,
    },
    summary: {
        flexDirection: 'row',
        alignItems: 'center',
    },
    statusPill: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 14,
        paddingHorizontal: 10,
        paddingVertical: 5,
        marginRight: 10,
        flexShrink: 1,
    },
    statusDot: {
        width: 8,
        height: 8,
        borderRadius: 4,
        marginRight: 6,
    },
    statusText: {
        fontSize: 13,
        fontWeight: '700',
        flexShrink: 1,
    },
    speedGroup: {
        flexDirection: 'row',
        alignItems: 'baseline',
        marginRight: 10,
    },
    speedValue: {
        fontSize: 24,
        fontWeight: 'bold',
    },
    speedUnit: {
        fontSize: 13,
        fontWeight: '600',
        marginLeft: 3,
    },
    updated: {
        flex: 1,
        fontSize: 12,
        textAlign: 'right',
    },

    // ============================================================
    // CORPO
    // ============================================================

    body: {
        paddingHorizontal: 16,
        paddingBottom: 16,
    },
    grid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginHorizontal: -4,
    },
    tile: {
        paddingHorizontal: 4,
        marginBottom: 8,
    },
    tileInner: {
        borderRadius: 14,
        borderWidth: 1,
        paddingHorizontal: 10,
        paddingVertical: 9,
    },
    tileLabelRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 3,
    },
    tileLabel: {
        fontSize: 11,
        fontWeight: '600',
        marginLeft: 4,
        flexShrink: 1,
    },
    tileValue: {
        fontSize: 15,
        fontWeight: '700',
    },
    chips: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        marginTop: 2,
    },
    chip: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 12,
        paddingHorizontal: 9,
        paddingVertical: 5,
        marginRight: 6,
        marginBottom: 6,
    },
    chipText: {
        fontSize: 12,
        fontWeight: '600',
        marginLeft: 4,
    },
    coords: {
        fontSize: 12,
        marginTop: 4,
    },
    note: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 12,
        borderWidth: 1,
        padding: 10,
        marginTop: 4,
    },
    noteText: {
        flex: 1,
        fontSize: 12,
        marginLeft: 8,
    },
    noteAction: {
        fontSize: 13,
        fontWeight: '700',
        marginLeft: 8,
    },
});
