// src/services/api/commands.ts
//
// Comandos pela internet.

import {
    DEFAULT_TIMEOUT_MS,
    apiFetch,
    normalizeImei,
} from './http';
// ============================================================
// COMANDOS PELA INTERNET
// ============================================================
//
// O servidor manda o comando ao rastreador pela própria conexão TCP,
// sem gastar SMS. Catálogo FECHADO no servidor (tcp/commands.js):
//
//   consulta              só a x-api-key
//   configuracao/controle também o header x-comando-token, tirado com
//                         o usuário e a senha do SERVIDOR (os do
//                         monitor web) — não é a senha do app
//
// O comando entra numa fila: a resposta chega segundos depois (ou
// quando o rastreador conectar), pelo WebSocket (mensagem COMMAND) ou
// consultando fetchTrackerCommand.

export type ApiCommandGroup = 'consulta' | 'configuracao' | 'controle';

export type ApiCommandParam = {
    nome: string;
    rotulo: string;
    tipo: 'inteiro';
    min: number;
    max: number;
    padrao: number;
    ajuda?: string;
};

export type ApiCommandDefinition = {
    id: string;
    grupo: ApiCommandGroup;
    titulo: string;
    descricao?: string;
    texto?: string;
    parametros: ApiCommandParam[];
    perigoso?: boolean;
    exigeParado?: boolean;
};

export type ApiCommandStatus =
    | 'PENDENTE'
    | 'ENVIADO'
    | 'RESPONDIDO'
    | 'SEM_RESPOSTA'
    | 'EXPIRADO'
    | 'CANCELADO';

export type ApiCommand = {
    id: string;
    comando: string;
    titulo: string;
    texto: string;
    parametros: Record<string, number>;
    origem: string;
    solicitante: string | null;
    status: ApiCommandStatus;
    criadoEm: string;
    enviadoEm: string | null;
    respondidoEm: string | null;
    resposta: string | null;
};

export type ApiCommandSession = {
    token: string;
    usuario: string;
    expiraEm: string;
};

/** Status que não mudam mais (o comando terminou, bem ou mal). */
export function isCommandFinished(status: ApiCommandStatus): boolean {
    return status !== 'PENDENTE' && status !== 'ENVIADO';
}

export async function fetchCommandCatalog(): Promise<ApiCommandDefinition[]> {
    const data = await apiFetch('/comandos');

    return Array.isArray(data) ? data : [];
}

/**
 * Entra com o usuário e a senha do servidor. Erros vêm com
 * error.status e error.data (401 restantes/esperarSegundos, 429,
 * 403 trocarSenha, 409 configurar).
 */
export async function openCommandSession(
    usuario: string,
    senha: string
): Promise<ApiCommandSession> {
    return apiFetch('/comandos/sessao', 15000, {
        method: 'POST',
        body: { usuario, senha },
    });
}

export async function closeCommandSession(token: string): Promise<void> {
    await apiFetch('/comandos/sessao', DEFAULT_TIMEOUT_MS, {
        method: 'DELETE',
        headers: { 'x-comando-token': token },
    });
}

/** Últimos comandos do rastreador (sem as consultas automáticas do servidor). */
export async function fetchTrackerCommands(
    imei: string,
    limite: number = 10
): Promise<ApiCommand[]> {
    const data = await apiFetch(
        `/tracker/${normalizeImei(imei)}/comandos?limite=${limite}&automaticos=0`
    );

    return Array.isArray(data?.comandos) ? data.comandos : [];
}

export async function fetchTrackerCommand(
    imei: string,
    id: string
): Promise<ApiCommand> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/comandos/${encodeURIComponent(id)}`
    );
}

/**
 * Coloca o comando na fila do servidor. `token` só é necessário para
 * configuração e controle; sem ele o servidor responde 401 com
 * error.data.exigeLogin.
 */
export async function sendTrackerCommand(
    imei: string,
    comando: string,
    parametros: Record<string, number> = {},
    token?: string | null
): Promise<ApiCommand> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/comandos`,
        DEFAULT_TIMEOUT_MS,
        {
            method: 'POST',
            body: { comando, parametros },
            headers: token ? { 'x-comando-token': token } : undefined,
        }
    );
}

export async function cancelTrackerCommand(
    imei: string,
    id: string
): Promise<ApiCommand> {
    return apiFetch(
        `/tracker/${normalizeImei(imei)}/comandos/${encodeURIComponent(id)}`,
        DEFAULT_TIMEOUT_MS,
        { method: 'DELETE' }
    );
}
