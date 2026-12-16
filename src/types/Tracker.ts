

export interface Tracker {
    id: string;
    name: string;
    // Pelo menos um dos dois é preenchido no cadastro:
    phone: string; // número do chip; vazio = sem comandos SMS (só servidor)
    imei?: string; // necessário para localização em tempo real via API
}

export interface TrackerLocation {
    latitude: number;
    longitude: number;
    speed?: number;
    satellites?: number;
    battery?: number;
    lastUpdate?: string;
}