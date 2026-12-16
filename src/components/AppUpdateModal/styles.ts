import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 24,
    },
    container: {
        width: '100%',
        borderRadius: 16,
        padding: 20,
    },
    iconCircle: {
        width: 52,
        height: 52,
        borderRadius: 26,
        justifyContent: 'center',
        alignItems: 'center',
        alignSelf: 'center',
        marginBottom: 12,
    },
    title: {
        fontSize: 18,
        fontWeight: '700',
        textAlign: 'center',
        marginBottom: 4,
    },
    subtitle: {
        fontSize: 13,
        textAlign: 'center',
        marginBottom: 16,
    },
    notesBox: {
        maxHeight: 180,
        borderRadius: 10,
        marginBottom: 16,
    },
    notesContent: {
        padding: 12,
    },
    notesText: {
        fontSize: 13,
        lineHeight: 19,
    },
    progressArea: {
        marginBottom: 16,
    },
    progressTrack: {
        height: 8,
        borderRadius: 4,
        overflow: 'hidden',
    },
    progressFill: {
        height: '100%',
        borderRadius: 4,
    },
    progressText: {
        fontSize: 12,
        textAlign: 'center',
        marginTop: 6,
    },
    hint: {
        fontSize: 12,
        textAlign: 'center',
        marginBottom: 16,
    },
    errorText: {
        color: '#D32F2F',
    },
    primaryButton: {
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
