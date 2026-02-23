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
   * Load message history on connect
   * @default true
   */
  loadHistory?: boolean;
  /**
   * Max history messages to load
   * @default 100
   */
  historyLimit?: number;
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
  type: number; // 0: Text, 1: Binary, 2: Control, 3: Chunk
  clientId: string;
  messageId: string;
  timestamp: number;
  data?: string; // Text content or base64-encoded binary
  binaryData?: string; // Base64-encoded binary data (for type=1)
  contentType?: string; // MIME type for binary data
  compressed?: boolean; // Whether data is compressed (gzip)
  size?: number; // Original data size in bytes
  route?: string;
  
  // Control message fields (type=2)
  action?: "load_history" | "ping" | "pong";
  limit?: number; // For load_history
  
  // Chunking support for large files
  chunkIndex?: number; // Current chunk index (0-based)
  chunkTotal?: number; // Total number of chunks
  chunkId?: string; // Unique ID for chunk group
}

export interface StratixMessageOptions {
  maxSize?: number; // Max message size in bytes (default: 50MB)
  chunkThreshold?: number; // Size threshold for chunking (default: 1MB)
  chunkSize?: number; // Size of each chunk (default: 512KB)
}

/**
 * Default message options:
 * - maxSize: 50MB - Single message limit
 * - chunkThreshold: 1MB - Files > 1MB will be chunked
 * - chunkSize: 512KB - Each chunk is 512KB
 * - chunkTimeout: 10 minutes - Incomplete chunks discarded
 */
export const DEFAULT_MESSAGE_OPTIONS: Required<StratixMessageOptions> = {
  maxSize: 50 * 1024 * 1024, // 50MB
  chunkThreshold: 1 * 1024 * 1024, // 1MB
  chunkSize: 512 * 1024, // 512KB per chunk
};

export interface StratixConnectionState {
  connected: boolean;
  connecting: boolean;
  reconnectAttempts: number;
  lastError?: any;
}

export interface StratixOutboundMessage {
  clientId: string;
  text?: string;
  mediaUrl?: string;
  mediaBuffer?: any;
  messageId?: string;
}
