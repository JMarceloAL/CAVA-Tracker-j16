// src/components/RoutePreview/index.tsx
//
// Desenho pequeno de uma linha ([longitude, latitude]) sem mapa: prévia
// de rota salva, da viagem ao salvar e do trajeto do dia no Histórico.
// Começo em azul, fim na cor da linha.

import React, { useMemo } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';

type LngLat = [number, number];

const START_COLOR = '#2F6FD6';

export default function RoutePreview({
    points,
    width,
    height,
    color,
    background,
    padding = 8,
    strokeWidth = 3,
    markers = true,
    style,
}: {
    points: LngLat[];
    width: number;
    height: number;
    color: string;
    background?: string;
    padding?: number;
    strokeWidth?: number;
    markers?: boolean;
    style?: StyleProp<ViewStyle>;
}) {
    const drawn = useMemo(() => project(points, width, height, padding), [points, width, height, padding]);

    return (
        <View style={[{ width, height, backgroundColor: background, overflow: 'hidden' }, style]}>
            {drawn && (
                <Svg width={width} height={height}>
                    <Polyline
                        points={drawn.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')}
                        fill="none"
                        stroke={color}
                        strokeWidth={strokeWidth}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />
                    {markers && (
                        <>
                            <Circle cx={drawn[0][0]} cy={drawn[0][1]} r={strokeWidth + 1.5} fill={START_COLOR} stroke="#FFFFFF" strokeWidth={1.5} />
                            <Circle
                                cx={drawn[drawn.length - 1][0]}
                                cy={drawn[drawn.length - 1][1]}
                                r={strokeWidth + 1.5}
                                fill={color}
                                stroke="#FFFFFF"
                                strokeWidth={1.5}
                            />
                        </>
                    )}
                </Svg>
            )}
        </View>
    );
}

/** Pontos em pixels, mantendo a proporção (longitude encolhe com a latitude). */
function project(points: LngLat[], width: number, height: number, padding: number): [number, number][] | null {
    const valid = points.filter(
        p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && !(p[0] === 0 && p[1] === 0)
    );

    if (valid.length < 2) return null;

    const step = Math.max(1, Math.ceil(valid.length / 300));
    const list = valid.filter((_, i) => i % step === 0 || i === valid.length - 1);

    const midLat = list.reduce((sum, p) => sum + p[1], 0) / list.length;
    const kx = Math.cos((midLat * Math.PI) / 180);

    const xs = list.map(p => p[0] * kx);
    const ys = list.map(p => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);

    const spanX = Math.max(maxX - minX, 1e-6);
    const spanY = Math.max(maxY - minY, 1e-6);
    const innerW = Math.max(width - padding * 2, 1);
    const innerH = Math.max(height - padding * 2, 1);
    const scale = Math.min(innerW / spanX, innerH / spanY);
    const offsetX = padding + (innerW - spanX * scale) / 2;
    const offsetY = padding + (innerH - spanY * scale) / 2;

    return list.map((_, i) => [offsetX + (xs[i] - minX) * scale, offsetY + (maxY - ys[i]) * scale]);
}
