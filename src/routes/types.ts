// src/routes/types.ts
//
// Mapa de rotas do app, para o TypeScript conferir cada navigate():
//
//   Stack (raiz)       Login | Home
//   └─ Drawer (Home)   Início | Alertas e cercas | Relatórios | Configurações | Info | Sair
//      └─ Abas (Início) HomeScreen | MapScreen | RoutesScreen | SmsScreen | HistoryScreen
//
// Uma tela só navega para rotas do próprio navegador ou dos
// navegadores acima dela. Para entrar numa aba a partir do Drawer
// (ex.: Relatórios -> Mapa), use navigate('Início', { screen, params }).

import type {
    CompositeNavigationProp,
    NavigatorScreenParams,
    RouteProp,
} from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { DrawerNavigationProp } from '@react-navigation/drawer';
import type { MaterialTopTabNavigationProp } from '@react-navigation/material-top-tabs';

import type { TrackerLocation } from '../types/Tracker';

/** O que o Mapa aceita ao ser aberto; ele consome e limpa cada parâmetro. */
export type MapScreenParams = {
    trackerId?: string;
    /** Pede a localização por SMS assim que abrir. */
    autoRequestLocation?: boolean;
    /** Mostra um ponto do histórico. */
    historyLocation?: TrackerLocation;
    /** Desenha uma rota do histórico. */
    routePoints?: TrackerLocation[];
};

/** Rota salva passada para a tela Rotas (o mesmo que "Para onde?" › Rotas salvas). */
export type RoutesSavedRouteParam = {
    imei: string;
    routeId: string;
    name: string;
    /** [longitude, latitude] */
    start: [number, number];
    end: [number, number];
    vehicle: string;
    distanceM: number;
    source?: 'directions' | 'history';
    reverse?: boolean;
};

export type TabParamList = {
    HomeScreen: { editTrackerId?: string } | undefined;
    MapScreen: MapScreenParams | undefined;
    /**
     * Abre a tela Rotas com um destino (nonce reabre com o mesmo destino):
     * o rastreador (atalho do Mapa), um ponto (Histórico › Ir até aqui) ou
     * uma rota salva (Histórico › Refazer).
     */
    RoutesScreen:
        | {
            destinationTrackerId?: string;
            destinationPlace?: { latitude: number; longitude: number; label: string };
            savedRoute?: RoutesSavedRouteParam;
            nonce?: number;
        }
        | undefined;
    SmsScreen: undefined;
    HistoryScreen: undefined;
};

export type DrawerParamList = {
    'Início': NavigatorScreenParams<TabParamList> | undefined;
    'Alertas e cercas': undefined;
    'Relatórios': undefined;
    /** section: 'api' abre direto o formulário do servidor. */
    'Configurações': { section?: 'api' } | undefined;
    Info: undefined;
    Sair: undefined;
};

export type RootStackParamList = {
    Login: undefined;
    Home: NavigatorScreenParams<DrawerParamList> | undefined;
};

export type RootNavigation = NativeStackNavigationProp<RootStackParamList>;

/** Telas do Drawer (e componentes dentro delas). */
export type DrawerScreenNavigation<T extends keyof DrawerParamList = keyof DrawerParamList> =
    CompositeNavigationProp<DrawerNavigationProp<DrawerParamList, T>, RootNavigation>;

/** Abas de "Início" (e componentes dentro delas). */
export type TabScreenNavigation<T extends keyof TabParamList = keyof TabParamList> =
    CompositeNavigationProp<MaterialTopTabNavigationProp<TabParamList, T>, DrawerScreenNavigation<'Início'>>;

export type DrawerScreenRoute<T extends keyof DrawerParamList> = RouteProp<DrawerParamList, T>;
export type TabScreenRoute<T extends keyof TabParamList> = RouteProp<TabParamList, T>;

declare global {
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace ReactNavigation {
        // eslint-disable-next-line @typescript-eslint/no-empty-object-type
        interface RootParamList extends RootStackParamList {}
    }
}
