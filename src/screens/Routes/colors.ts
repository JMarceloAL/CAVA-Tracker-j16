// src/screens/Routes/colors.ts
//
// Tons derivados da cor principal do tema (os temas do app só têm
// "primary"): o escuro dá contraste ao texto branco dos botões grandes
// (no tema padrão, #56AC00 -> ~#3F8200, o primaryDark do app) e o claro
// é o fundo suave dos ícones. Cores fixas da navegação ficam aqui também.

/** Cor mais escura (amount 0–1). Aceita #RGB e #RRGGBB. */
export function shade(hex: string, amount = 0.26): string {
    const rgb = parse(hex);

    if (!rgb) return hex;

    const [r, g, b] = rgb.map(v => Math.round(v * (1 - amount)));

    return `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

/** A cor com transparência (fundo suave). */
export function soft(hex: string, alpha = 0.16): string {
    const rgb = parse(hex);

    return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})` : hex;
}

function parse(hex: string): [number, number, number] | null {
    const clean = hex.replace('#', '');
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;

    if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;

    return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16)) as [number, number, number];
}

/** Minha posição (ponto azul) e a seta da navegação. */
export const ME_BLUE = '#2F6FD6';
export const ME_BLUE_RING = '#D6E3F8';
/** Alternativas e o trecho já percorrido. */
export const ALTERNATIVE_COLOR = '#8A96A3';
export const TRAVELED_COLOR = '#A9B3BE';
/** Bicicleta: ciclovia e rua. */
export const CYCLE_COLOR = '#2E8B57';
export const STREET_COLOR = '#E08A1E';
/** Encerrar e "saiu da rota". */
export const DANGER = '#C62828';
export const WARNING = '#E07B00';
