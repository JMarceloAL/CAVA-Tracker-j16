import { StyleSheet } from 'react-native';

// As cores vêm do tema (index.tsx); aqui só forma e espaçamento.

const shadow = {
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
};

export const styles = StyleSheet.create({
    container: {
        position: 'absolute',
        top: 10,
        left: 16,
        right: 16,
        zIndex: 10,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 14,
        paddingLeft: 10,
        paddingRight: 12,
        paddingVertical: 8,
        borderWidth: 1,
        ...shadow,
    },
    badge: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    headerTexts: {
        flex: 1,
    },
    caption: {
        fontSize: 11,
        fontWeight: '600',
        textTransform: 'uppercase',
        letterSpacing: 0.4,
    },
    headerText: {
        fontSize: 15,
        fontWeight: '700',
        marginTop: 1,
    },
    list: {
        borderRadius: 14,
        marginTop: 6,
        borderWidth: 1,
        overflow: 'hidden',
        ...shadow,
    },
    listContent: {
        padding: 6,
        gap: 2,
    },
    item: {
        flexDirection: 'row',
        alignItems: 'center',
        borderRadius: 10,
        paddingHorizontal: 10,
        paddingVertical: 10,
    },
    itemBadge: {
        width: 30,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: 10,
    },
    itemText: {
        flex: 1,
        fontSize: 15,
        fontWeight: '500',
    },
    itemTextSelected: {
        fontWeight: '700',
    },
    emptyText: {
        padding: 16,
        textAlign: 'center',
    },
});
