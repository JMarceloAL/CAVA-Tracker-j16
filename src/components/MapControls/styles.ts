// mapcontrols styles.ts
import { StyleSheet } from 'react-native';

// Controles do topo do mapa, abaixo do seletor de rastreador
// (TrackerDropdown: top 10, ~54 de altura) com 12 de folga. Ancorados no
// topo e nas laterais, ficam no mesmo lugar em qualquer tamanho de tela
// — a barra de informações do rastreador ocupa a parte de baixo.
export const CONTROLS_TOP = 76;

/** Onde terminam os controles do topo. */
export const CONTROLS_BOTTOM = CONTROLS_TOP + 46;

const floating = {
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
} as const;

export const styles = StyleSheet.create({

    container: {
        position: 'absolute',
        top: CONTROLS_TOP,
        left: 12,
        right: 10,
    },
    row: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        rowGap: 8,
    },
    group: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },

    // Botão do mapa externo: canto de baixo à esquerda (sobe junto com a
    // barra de informações; a tela do mapa posiciona o conjunto).
    fab: {
        width: 46,
        height: 46,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        ...floating,
        position: 'absolute',
        bottom: 25,
        left: 16,
    },
    his: {
        width: 46,
        height: 46,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        ...floating,
    },
    sms: {
        width: 46,
        height: 46,
        borderRadius: 16,
        justifyContent: 'center',
        alignItems: 'center',
        ...floating,
    },

    // ============================================================
    // TEMPO REAL
    // ============================================================
    switchWrapper: {
        width: 106,
        height: 46,
        backgroundColor: '#F9FBF7',
        borderRadius: 18,
        borderWidth: 1,
        borderColor: '#EAF0E5',
        paddingHorizontal: 10,
        paddingVertical: 6,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        ...floating,
        shadowOpacity: 0.08,
    },

    // ============================================================
    // MODO VIGILANTE
    // ============================================================
    vigilanteSwitchWrapper: {
        width: 106,
        height: 46,
        backgroundColor: '#F9FBF7',
        borderRadius: 18,
        borderWidth: 1,
        borderColor: '#EAF0E5',
        paddingHorizontal: 10,
        paddingVertical: 6,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        ...floating,
        shadowOpacity: 0.08,
        marginLeft: 2,
    },

    signalIcon: {
        marginRight: 6,
    },
    switch: {
        transform: [{ scale: 0.9 }],
    },
});
