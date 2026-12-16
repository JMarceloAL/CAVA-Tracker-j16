import { StyleSheet } from 'react-native';

// A câmera ocupa a tela inteira; textos e moldura em branco sobre ela.
const FRAME_SIZE = 250;

export const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#000000',
    },
    camera: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
    },
    overlay: {
        flex: 1,
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        paddingTop: 56,
        paddingBottom: 40,
    },
    header: {
        alignItems: 'center',
    },
    title: {
        color: '#FFFFFF',
        fontSize: 18,
        fontWeight: '700',
        textAlign: 'center',
    },
    subtitle: {
        color: '#E5E7EB',
        fontSize: 14,
        textAlign: 'center',
        marginTop: 6,
        lineHeight: 20,
    },
    frame: {
        width: FRAME_SIZE,
        height: FRAME_SIZE,
        alignSelf: 'center',
        borderWidth: 3,
        borderRadius: 20,
        borderColor: '#FFFFFF',
    },
    closeButton: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        alignSelf: 'center',
        paddingVertical: 12,
        paddingHorizontal: 24,
        borderRadius: 24,
        backgroundColor: 'rgba(0, 0, 0, 0.6)',
    },
    closeButtonText: {
        color: '#FFFFFF',
        fontWeight: '700',
        fontSize: 15,
    },
    // Sem permissão: cartão no centro, como os outros modais do app.
    permissionWrap: {
        flex: 1,
        justifyContent: 'center',
        padding: 24,
    },
    permissionCard: {
        borderRadius: 16,
        padding: 20,
        alignItems: 'center',
    },
    permissionTitle: {
        fontSize: 18,
        fontWeight: '700',
        textAlign: 'center',
        marginTop: 12,
        marginBottom: 4,
    },
    permissionText: {
        fontSize: 13,
        textAlign: 'center',
        marginBottom: 16,
        lineHeight: 19,
    },
    primaryButton: {
        alignSelf: 'stretch',
        borderRadius: 10,
        paddingVertical: 12,
        alignItems: 'center',
        marginBottom: 10,
    },
    primaryButtonText: {
        fontWeight: '700',
    },
    cancelButton: {
        alignItems: 'center',
        paddingVertical: 8,
    },
    cancelButtonText: {
        fontWeight: '600',
    },
});
