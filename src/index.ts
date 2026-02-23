import type { ClawdbotConfig, ChannelPlugin } from "./openclaw-plugin-sdk.js";
import { stratixConfigAdapter } from "./config.js";
import { StratixWebSocket } from "./websocket.js";
import type { ResolvedStratixAccount, StratixMessage } from "./types/index.js";

const meta = {
  id: "stratix" as const,
  label: "Stratix",
  selectionLabel: "Stratix (Electron Client)",
  docsPath: "/channels/stratix",
  docsLabel: "stratix",
  blurb: "Native Electron client messaging via Stratix gateway.",
  aliases: ["electron"],
  order: 100,
};

/**
 * Stratix Channel Plugin
 * Connects OpenClaw to Stratix Gateway for Electron clients
 */
export const stratixPlugin: ChannelPlugin<ResolvedStratixAccount> = {
  id: meta.id,
  meta,

  capabilities: {
    chatTypes: ["direct"],
    media: true,
    reactions: false,
    threads: false,
    polls: false,
    nativeCommands: true,
    blockStreaming: false,
  },

  config: stratixConfigAdapter,

  reload: {
    configPrefixes: ["channels.stratix"],
  },

  configSchema: {
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        enabled: { type: "boolean" },
        gatewayUrl: { type: "string", format: "uri" },
        clientId: { type: "string" },
        connectionMode: { type: "string", enum: ["websocket", "polling"] },
        pollingInterval: { type: "number", minimum: 1 },
        maxReconnectAttempts: { type: "number", minimum: 1 },
        reconnectDelay: { type: "number", minimum: 100 },
        encryption: {
          type: "object",
          properties: {
            enabled: { type: "boolean" },
            publicKey: { type: "string" },
            privateKey: { type: "string" },
          },
        },
        auth: {
          type: "object",
          properties: {
            enabled: { type: "boolean" },
            apiKey: { type: "string" },
            jwtSecret: { type: "string" },
          },
        },
        accounts: {
          type: "object",
          additionalProperties: {
            type: "object",
            properties: {
              enabled: { type: "boolean" },
              name: { type: "string" },
              gatewayUrl: { type: "string" },
              clientId: { type: "string" },
            },
          },
        },
      },
    },
    uiHints: {
      gatewayUrl: {
        label: "Gateway URL",
        placeholder: "ws://localhost:8080/ws",
        help: "Stratix Gateway WebSocket endpoint",
      },
      clientId: {
        label: "Client ID",
        placeholder: "openclaw-default",
        help: "Unique identifier for this OpenClaw instance",
      },
    },
  },

  /**
   * Gateway Adapter - Handles WebSocket connection and message routing
   */
  gateway: {
    start: async ({ cfg, api }) => {
      console.log(`[Stratix] Starting gateway adapter`);

      // Get enabled accounts
      const accountIds = stratixConfigAdapter.listAccountIds(cfg);
      
      if (accountIds.length === 0) {
        console.log(`[Stratix] No enabled accounts`);
        return;
      }

      // Connect to all enabled accounts
      const connections = new Map<string, StratixWebSocket>();

      for (const accountId of accountIds) {
        try {
          const account = stratixConfigAdapter.resolveAccount(cfg, accountId);
          const ws = new StratixWebSocket(account);

          ws.onMessage((msg: StratixMessage) => {
            console.log(`[Stratix] Received message from ${msg.clientId}:`, msg);
            
            // Inject messages into OpenClaw session
            if (msg.timestamp && msg.data) {
              api.runtime.emit("message:history", {
                sessionKey: `stratix:${msg.clientId}`,
                message: msg.data,
                timestamp: msg.timestamp,
              });
            }
          });

          // Connect with history loading based on config
          const loadHistory = account.loadHistory !== false;
          const historyLimit = account.historyLimit || 100;
          
          await ws.connect(loadHistory, historyLimit);
          connections.set(accountId, ws);
          
          console.log(`[Stratix] Connected account: ${accountId}`);
        } catch (error) {
          console.error(`[Stratix] Failed to connect account ${accountId}:`, error);
        }
      }

      // Store connections for cleanup
      api.runtime.env.set("stratix:connections", connections);

      // Cleanup handler
      const cleanup = () => {
        console.log(`[Stratix] Stopping gateway adapter`);
        for (const [accountId, ws] of connections.entries()) {
          console.log(`[Stratix] Disconnecting account: ${accountId}`);
          ws.disconnect();
        }
        connections.clear();
      };

      return { cleanup };
    },
  },

  /**
   * Messaging Adapter - Sends messages from OpenClaw to Stratix
   */
  messaging: {
    send: async ({ ctx, params, api }) => {
      const { to, text, mediaUrl, mediaBuffer } = params;

      console.log(`[Stratix] Sending message to ${to}:`, text?.substring(0, 100));

      // Get connection
      const connections = api.runtime.env.get("stratix:connections") as Map<string, StratixWebSocket>;
      
      if (!connections) {
        console.error(`[Stratix] No active connections`);
        return { ok: false, error: "No active connections" };
      }

      // Find connection for target
      const ws = connections.get("default");
      
      if (!ws || !ws.getState().connected) {
        console.error(`[Stratix] No connected gateway`);
        return { ok: false, error: "No connected gateway" };
      }

      // Send binary or text message
      if (mediaBuffer && Buffer.isBuffer(mediaBuffer.buffer)) {
        ws.sendBinary(mediaBuffer.buffer, mediaBuffer.contentType || "application/octet-stream", {
          compressed: mediaBuffer.compressed,
          route: to,
        });
      } else if (text) {
        ws.send({
          type: 0,
          data: text,
          route: to,
        });
      }

      return { ok: true };
    },
  },

  /**
   * Outbound Adapter - Handles outbound message formatting
   */
  outbound: {
    send: async ({ ctx, params, api }) => {
      // For Stratix, we use the messaging adapter
      // This is a wrapper for compatibility
      console.log(`[Stratix] Outbound send:`, params);
      return { ok: true };
    },
  },

  /**
   * Security Adapter - Handles access control
   */
  security: {
    resolveDmPolicy: async ({ cfg, accountId, api }) => {
      // Stratix is a direct connection, always allowed
      return {
        kind: "open",
        mode: "open",
      };
    },
  },

  /**
   * Status Adapter - Provides connection status
   */
  status: {
    collect: async ({ cfg, accountId, api }) => {
      const connections = api.runtime.env.get("stratix:connections") as Map<string, StratixWebSocket>;
      
      if (!connections || connections.size === 0) {
        return {
          kind: "connection",
          level: "warning",
          summary: "No Stratix connections",
          details: [{ label: "Status", value: "Disconnected" }],
        };
      }

      const ws = connections.get(accountId || "default");
      
      if (!ws) {
        return {
          kind: "connection",
          level: "warning",
          summary: "Account not connected",
          details: [{ label: "Account", value: accountId || "default" }],
        };
      }

      const state = ws.getState();
      
      return {
        kind: "connection",
        level: state.connected ? "ok" : "error",
        summary: state.connected ? "Connected" : "Disconnected",
        details: [
          { label: "Status", value: state.connected ? "Connected" : "Disconnected" },
          { label: "Queue", value: ws.getQueueSize().toString() },
          { label: "Reconnect Attempts", value: state.reconnectAttempts.toString() },
        ],
      };
    },
  },

  /**
   * Agent Prompt Adapter - Provides tool hints
   */
  agentPrompt: {
    messageToolHints: () => [
      "- Stratix targets use client IDs (e.g., `client-123`). Omit `target` for auto-inference.",
      "- Stratix supports text and media messages via WebSocket.",
      "- Messages are routed through Stratix Gateway to Electron clients.",
    ],
  },
};
export default function register(api) {
  api.registerChannel({ plugin: stratixPlugin });
}