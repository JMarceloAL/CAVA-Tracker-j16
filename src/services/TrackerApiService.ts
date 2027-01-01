// src/services/TrackerApiService.ts
//
// Ponto de entrada da API do servidor. O código fica dividido por
// assunto em ./api/; as telas continuam importando daqui.

export {
    API_NOT_CONFIGURED,
    isApiNotConfiguredError,
    normalizeImei,
} from './api/http';
export {
    checkRealtimeAvailability,
    checkTrackerOnline,
    fetchAllTrackers,
    fetchRouteDetail,
    fetchRoutes,
    fetchStoppedLocations,
    fetchTrackerData,
    fetchTrackerLocationFromApi,
    fetchTrackerStatus,
    testApiConnection,
    type ApiConnectionTest,
    type ApiDeviceAlarmConfig,
    type ApiDeviceConfig,
    type ApiDeviceStatus,
    type ApiMovement,
    type ApiRouteDetail,
    type ApiRoutePoint,
    type ApiRouteSummary,
    type ApiStoppedLocation,
    type ApiTracker,
    type ApiTrackerStatus,
    type RealtimeAvailability,
} from './api/trackers';
export {
    buildRealtimeSocketUrl,
} from './api/realtime';
export {
    pairWithServer,
    parsePairingQr,
    type PairingQr,
    type PairingResult,
} from './api/pairing';
export {
    fetchTrackerEvents,
    type ApiTrackerEvent,
    type TrackerEventType,
} from './api/events';
export {
    createGeofence,
    deleteGeofence,
    fetchAlertSettings,
    fetchGeofences,
    saveAlertSettings,
    type ApiAlertSettings,
    type ApiGeofence,
    type GeofenceInput,
    updateGeofence,
} from './api/alerts';
export {
    fetchReport,
    type ApiReport,
    type ApiReportDay,
    type ApiReportPlace,
    type ApiReportRoute,
    type ApiReportTotals,
    type ApiReportUsage,
} from './api/reports';
export {
    fetchDayHistory,
    fetchDayPositions,
    fetchHistoryDays,
    fetchHistoryRoute,
    type ApiDayHistory,
    type ApiDayPosition,
    type ApiHistoryDay,
} from './api/history';
export {
    cancelTrackerCommand,
    closeCommandSession,
    fetchCommandCatalog,
    fetchTrackerCommand,
    fetchTrackerCommands,
    isCommandFinished,
    openCommandSession,
    sendTrackerCommand,
    type ApiCommand,
    type ApiCommandDefinition,
    type ApiCommandGroup,
    type ApiCommandParam,
    type ApiCommandSession,
    type ApiCommandStatus,
} from './api/commands';
export {
    deleteSavedRoute,
    fetchRoutingStatus,
    fetchSavedRoutes,
    fetchTrackerVehicle,
    guideSavedRoute,
    reverseGeocode,
    saveHistoryRoute,
    saveTracedRoute,
    saveTrackerVehicle,
    searchAddress,
    traceRoute,
    updateSavedRoute,
    type DirectionsPoint,
    type DirectionsRequest,
    type DirectionsResponse,
    type GeocodePlace,
    type LngLat,
    type RouteManeuver,
    type RoutePlace,
    type RouteStep,
    type RouteVehicle,
    type RouteWayType,
    type RoutingStatus,
    type SavedRoute,
    type SavedRouteGuide,
    type SavedRouteList,
    type TracedRoute,
} from './api/routing';
