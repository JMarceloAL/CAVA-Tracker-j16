// src/contexts/RealTimeContext.tsx
//
// Tempo Real e Modo Vigilante, disponíveis para o app inteiro. Cada um
// vive no seu hook em ./realtime/; aqui só são juntados num contexto.

import React, {
    createContext,
    useContext,
} from 'react';

import {
    useRealTimeTracking,
    type RealTimeTrackingData,
} from './realtime/useRealTimeTracking';
import {
    useVigilante,
    type VigilanteData,
} from './realtime/useVigilante';

type RealTimeContextData = RealTimeTrackingData & VigilanteData;

const RealTimeContext =
    createContext<RealTimeContextData | undefined>(
        undefined
    );

// ============================================================
// PROVIDER
// ============================================================

export function RealTimeProvider({
    children,
}: {
    children: React.ReactNode;
}) {
    const realTime = useRealTimeTracking();
    const vigilante = useVigilante();

    const value: RealTimeContextData = {
        ...realTime,
        ...vigilante,
    };

    return (
        <RealTimeContext.Provider
            value={value}
        >
            {children}
        </RealTimeContext.Provider>
    );
}

// ============================================================
// HOOK
// ============================================================

export function useRealTime(): RealTimeContextData {
    const context =
        useContext(RealTimeContext);

    if (!context) {
        throw new Error(
            'useRealTime deve ser usado dentro de um RealTimeProvider.'
        );
    }

    return context;
}
