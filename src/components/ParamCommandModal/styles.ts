import { StyleSheet } from 'react-native';
import { APP_GREEN } from '../../theme/colors';

export const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.4)',
        justifyContent: 'flex-end',
    },
    container: {
        backgroundColor: '#fff',
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        padding: 20,
    },
    darkContainer: {
        backgroundColor: '#1D2733',
    },
    title: {
        fontSize: 18,
        fontWeight: 'bold',
        marginBottom: 16,
        color: '#111',
    },
    darkTitle: {
        color: '#F3F4F6',
    },
    input: {
        borderWidth: 1,
        borderColor: '#ddd',
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 12,
        fontSize: 15,
        color: '#111827',
        backgroundColor: '#FFFFFF',
    },
    darkInput: {
        borderColor: '#334155',
        backgroundColor: '#18212d',
        color: '#F3F4F6',
    },
    label: {
        fontSize: 13,
        fontWeight: '600',
        color: '#5F6F5C',
        marginBottom: 6,
    },
    darkLabel: {
        color: '#AFB9C7',
    },
    hint: {
        fontSize: 12,
        color: '#5F6F5C',
        marginTop: -6,
        marginBottom: 12,
    },
    darkHint: {
        color: '#AFB9C7',
    },
    primaryButton: {
        backgroundColor: APP_GREEN,
        borderRadius: 8,
        paddingVertical: 14,
        alignItems: 'center',
        marginTop: 4,
    },
    primaryButtonText: {
        color: '#fff',
        fontWeight: '600',
        fontSize: 15,
    },
    cancelButton: {
        alignItems: 'center',
        paddingVertical: 12,
    },
    cancelButtonText: {
        color: '#888',
        fontSize: 14,
    },
    darkCancelButtonText: {
        color: '#FCA5A5',
    },
});