// src/services/api/pairing.ts
//
// QR "Conectar app" do painel do servidor (Servidor › Conectar app).
// O QR leva só a URL e um token de uso único (10 min):
//
//   {"app":"cavalleta","v":1,"url":"http://192.168.1.17:3000","token":"..."}
//
// O app troca o token pela chave da API e pelos rastreadores escolhidos
// no painel (POST /api/app/pareamento, sem x-api-key). A chave nunca
// aparece no QR.

import { normalizeApiUrl } from '../storage/apiConfigStorage';
import { API_TEST_TIMEOUT_MS, apiRequest } from './http';

const QR_APP = 'cavalleta';
const QR_VERSION = 1;

export type PairingQr = { url: string; token: string };

export type PairingResult = {
    url: string;
    apiKey: string;
    /** IMEI com 15 dígitos, como na etiqueta. */
    trackers: { name: string; imei: string }[];
};

/** Lê o conteúdo do QR. null se não for um QR do servidor Cavalleta. */
export function parsePairingQr(data: string): PairingQr | null {
    let qr: any;

    try {
        qr = JSON.parse(data);
    } catch {
        return null;
    }

    if (qr?.app !== QR_APP || qr?.v !== QR_VERSION || typeof qr?.token !== 'string') {
        return null;
    }

    const url = typeof qr.url === 'string' ? normalizeApiUrl(qr.url) : null;

    return url && qr.token ? { url, token: qr.token } : null;
}

/**
 * Troca o token do QR pela configuração do servidor. O token é gasto
 * aqui: se o usuário desistir depois, precisa gerar outro QR no painel.
 * Erros viram mensagens prontas para mostrar.
 */
export async function pairWithServer({ url, token }: PairingQr): Promise<PairingResult> {
    let body: any;

    try {
        body = await apiRequest({ url, apiKey: '' }, '/app/pareamento', API_TEST_TIMEOUT_MS, {
            method: 'POST',
            body: { token },
        });
    } catch (error: any) {
        if (error?.code === 'TIMEOUT' || error?.status === undefined) {
            throw new Error(
                `O celular não conseguiu chegar ao servidor em ${url}. ` +
                'Confira se está na mesma rede (Wi-Fi ou VPN) ou se a URL do QR está certa no painel.'
            );
        }

        if (error.status === 404) {
            throw new Error('Este servidor não tem a função "Conectar app". Atualize o servidor e gere o QR de novo.');
        }

        // 410: QR vencido, usado ou substituído (mensagem do servidor).
        throw new Error(error.message || `O servidor respondeu com erro ${error.status}.`);
    }

    const apiKey = typeof body?.apiKey === 'string' ? body.apiKey : '';

    if (!apiKey) {
        throw new Error('O servidor não enviou a chave da API.');
    }

    const trackers = (Array.isArray(body?.rastreadores) ? body.rastreadores : [])
        .filter((item: any) => typeof item?.nome === 'string' && /^\d{15,16}$/.test(String(item?.imei)))
        .map((item: any) => ({
            name: item.nome.trim().slice(0, 25),
            // 16 dígitos = formato do protocolo, com o zero na frente.
            imei: String(item.imei).replace(/^0(\d{15})$/, '$1'),
        }));

    return {
        // A URL que já funcionou agora (a do QR).
        url,
        apiKey,
        trackers,
    };
}
