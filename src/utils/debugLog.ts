// src/utils/debugLog.ts
//
// console.log só em desenvolvimento. Na versão instalada, os logs vão
// para o logcat do Android, e alguns trazem número e texto de SMS.

export function debugLog(...args: unknown[]) {
    if (__DEV__) {
        console.log(...args);
    }
}
