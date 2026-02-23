/**
 * Stratix Channel Plugin - Type Definitions
 */
export interface StratixConfig {
    enabled?: boolean;
    /**
     * Stratix Gateway WebSocket URL
     * @default "ws://localhost:8080/ws"
     */
    gatewayUrl?: string;
    /**
     * Client ID for this OpenClaw instance
     * @default "openclaw-default"
     */
    clientId?: string;
    /**
     * Connection mode: "websocket" or "polling"
     * @default "websocket"
     */
    connectionMode?: "websocket" | "polling";
    /**
     * Polling interval in seconds (for polling mode)
     * @default 5
     */
    pollingInterval?: number;
    /**
     * Reconnection attempt limit
     * @default 10
     */
    maxReconnectAttempts?: number;
    /**
     * Reconnection delay in milliseconds
     * @default 3000
     */
    reconnectDelay?: number;
    /**
     * Enable message encryption
     * @default false
     */
    encryption?: {
        enabled: boolean;
        publicKey?: string;
        privateKey?: string;
    };
    /**
     * Authentication
     */
    auth?: {
        enabled: boolean;
        apiKey?: string;
        jwtSecret?: string;
    };
}
export interface StratixAccountConfig extends StratixConfig {
    enabled: boolean;
    name?: string;
}
export type ResolvedStratixAccount = StratixAccountConfig & {
    accountId: string;
};
export interface StratixChannelData {
    clientId: string;
    userId?: string;
    sessionId?: string;
    connectedAt: number;
    lastActivityAt: number;
}
export interface StratixMessage {
    type: number;
    clientId: string;
    messageId: string;
    timestamp: number;
    data: string;
    route?: string;
}
export interface StratixConnectionState {
    connected: boolean;
    connecting: boolean;
    reconnectAttempts: number;
    lastError?: Error;
}
export interface StratixOutboundMessage {
    clientId: string;
    text?: string;
    mediaUrl?: string;
    mediaBuffer?: Buffer;
    messageId?: string;
}
//# sourceMappingURL=index.d.ts.map