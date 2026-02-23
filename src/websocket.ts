import WebSocket from "ws";
import type { ResolvedStratixAccount, StratixMessage, StratixConnectionState, DEFAULT_MESSAGE_OPTIONS } from "./types/index.js";
import { DEFAULT_MESSAGE_OPTIONS as MSG_OPTS } from "./types/index.js";

export type MessageHandler = (msg: StratixMessage) => void;
export type ConnectionChangeHandler = (state: StratixConnectionState) => void;

interface CloseEvent {
  code: number;
  reason: string;
}

/**
 * WebSocket Connection Manager
 */
export class StratixWebSocket {
  private account: ResolvedStratixAccount;
  private ws: WebSocket | null = null;
  private state: StratixConnectionState = {
    connected: false,
    connecting: false,
    reconnectAttempts: 0,
  };
  private messageHandlers: MessageHandler[] = [];
  private connectionHandlers: ConnectionChangeHandler[] = [];
  private messageQueue: StratixMessage[] = [];
  private reconnectTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private pongTimeoutTimer: NodeJS.Timeout | null = null;
  private connectTimeoutTimer: NodeJS.Timeout | null = null;
  private chunkCleanupTimer: NodeJS.Timeout | null = null;
  private messageIdCounter = 0;
  private intentionallyClosed = false;
  private lastPongTime = 0;
  private readonly CONNECT_TIMEOUT = 10000;
  private readonly PONG_TIMEOUT = 90000;
  private readonly CHUNK_TIMEOUT = 10 * 60 * 1000; // 10 minutes
  private readonly MAX_QUEUE_SIZE = 1000; // Max queued messages
  private chunkBuffer: Map<string, { 
    chunks: Map<number, Buffer>; 
    received: number; 
    total: number; 
    startTime: number;
    meta: Partial<StratixMessage>;
  }> = new Map();

  constructor(account: ResolvedStratixAccount) {
    this.account = account;
  }

  /**
   * Connect to Stratix Gateway
   */
  connect(loadHistory: boolean = false, historyLimit: number = 100): Promise<void> {
    if (this.ws?.readyState === WebSocket.OPEN) {
      if (loadHistory) {
        this.requestHistory(historyLimit);
      }
      return Promise.resolve();
    }

    if (this.state.connecting) {
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          this.removeConnectionHandler(handler);
          reject(new Error("Connection timeout"));
        }, 30000);
        
        const handler = (s: StratixConnectionState) => {
          if (s.connected) {
            clearTimeout(timeout);
            this.removeConnectionHandler(handler);
            resolve();
          } else if (s.lastError) {
            clearTimeout(timeout);
            this.removeConnectionHandler(handler);
            reject(s.lastError);
          }
        };
        this.onConnectionChange(handler);
      });
    }

    this.state.connecting = true;
    this.intentionallyClosed = false;
    this.notifyStateChange();

    return new Promise((resolve, reject) => {
      const url = `${this.account.gatewayUrl}?clientId=${this.account.clientId}`;
      console.log(`[Stratix] Connecting to ${url}`);

      // Get WebSocket constructor
      const WebSocketCtor = (global as any).WebSocket;
      if (!WebSocketCtor) {
        this.state.connecting = false;
        reject(new Error("WebSocket not available in this environment"));
        return;
      }

      this.ws = new WebSocketCtor(url);

      // Connection timeout
      this.connectTimeoutTimer = setTimeout(() => {
        if (this.state.connecting) {
          console.error(`[Stratix] Connection timeout`);
          this.cleanup();
          reject(new Error("Connection timeout"));
        }
      }, this.CONNECT_TIMEOUT);

      this.ws.onopen = () => {
        this.clearConnectTimeout();
        this.state.connected = true;
        this.state.connecting = false;
        this.state.reconnectAttempts = 0;
        this.lastPongTime = Date.now();
        this.notifyStateChange();

        // Start heartbeat
        this.startHeartbeat();
        
        // Start chunk cleanup timer
        this.startChunkCleanup();

        // Flush message queue
        this.flushQueue();

        // Request history if needed
        if (loadHistory) {
          this.requestHistory(historyLimit);
        }

        console.log(`[Stratix] Connected to gateway: ${this.account.clientId}`);
        resolve();
      };

      this.ws.onmessage = (event: any) => {
        try {
          const msg: StratixMessage = JSON.parse(event.data.toString());
          
          // Handle pong response
          if (msg.type === 2 && msg.data === "pong") {
            this.lastPongTime = Date.now();
            return;
          }
          
          // Handle chunk message
          if (msg.type === 3 && msg.chunkId) {
            this.handleChunk(msg);
            return;
          }
          
          this.notifyMessage(msg);
        } catch (error) {
          console.error(`[Stratix] Failed to parse message:`, error);
        }
      };

      this.ws.onerror = (error: any) => {
        this.clearConnectTimeout();
        this.state.lastError = error as any;
        this.state.connecting = false;
        this.notifyStateChange();
        console.error(`[Stratix] WebSocket error:`, error);
        reject(error);
      };

      this.ws.onclose = (event: any) => {
        this.clearConnectTimeout();
        const wasConnected = this.state.connected;
        this.state.connected = false;
        this.state.connecting = false;
        this.stopHeartbeat();
        this.stopChunkCleanup();
        this.notifyStateChange();

        console.log(`[Stratix] Disconnected: code=${event.code} reason=${event.reason}`);

        // Only reconnect if not intentionally closed
        if (!this.intentionallyClosed) {
          if (this.state.reconnectAttempts < this.account.maxReconnectAttempts) {
            this.scheduleReconnect();
          } else {
            console.error(`[Stratix] Max reconnection attempts (${this.account.maxReconnectAttempts}) reached`);
          }
        }
      };
    });
  }

  private clearConnectTimeout(): void {
    if (this.connectTimeoutTimer) {
      clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
  }

  private cleanup(): void {
    this.clearConnectTimeout();
    if (this.ws) {
      this.ws.onopen = null;
      this.ws.onmessage = null;
      this.ws.onerror = null;
      this.ws.onclose = null;
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    this.state.connecting = false;
    this.state.connected = false;
    this.chunkBuffer.clear();
  }

  /**
   * Disconnect
   */
  disconnect(): void {
    this.intentionallyClosed = true;
    
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.stopHeartbeat();
    this.stopChunkCleanup();
    this.clearConnectTimeout();
    this.chunkBuffer.clear();
    this.messageQueue.length = 0;
    this.messageHandlers.length = 0;
    this.connectionHandlers.length = 0;
    this.cleanup();
    this.notifyStateChange();
  }

  /**
   * Reset reconnect attempts (allows reconnection after max attempts)
   */
  resetReconnectAttempts(): void {
    this.state.reconnectAttempts = 0;
  }

  /**
   * Request history messages
   */
  requestHistory(limit: number = 100): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      console.warn(`[Stratix] Cannot request history: not connected`);
      return;
    }

    console.log(`[Stratix] Requesting history (limit: ${limit})`);
    
    this.ws.send(JSON.stringify({
      type: 2,
      action: "load_history",
      limit,
    }));
  }

  /**
   * Send text message
   */
  sendText(text: string, route?: string): void {
    this.send({
      type: 0,
      data: text,
      route,
    });
  }

  /**
   * Send binary message (with optional chunking for large files)
   */
  sendBinary(
    data: Buffer,
    contentType: string,
    options?: { compressed?: boolean; route?: string }
  ): void {
    const size = data.length;
    
    if (size > MSG_OPTS.maxSize) {
      console.error(`[Stratix] Message too large: ${size} bytes (max: ${MSG_OPTS.maxSize})`);
      return;
    }

    // Chunk if exceeds threshold
    if (size > MSG_OPTS.chunkThreshold) {
      this.sendChunked(data, contentType, options);
      return;
    }

    // Single binary message
    this.send({
      type: 1,
      binaryData: data.toString("base64"),
      contentType,
      compressed: options?.compressed,
      size,
      route: options?.route,
    });
  }

  /**
   * Send large file in chunks
   */
  private sendChunked(
    data: Buffer,
    contentType: string,
    options?: { compressed?: boolean; route?: string }
  ): void {
    const chunkId = `chunk-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const totalChunks = Math.ceil(data.length / MSG_OPTS.chunkSize);

    console.log(`[Stratix] Sending chunked message: ${data.length} bytes in ${totalChunks} chunks`);

    for (let i = 0; i < totalChunks; i++) {
      const start = i * MSG_OPTS.chunkSize;
      const end = Math.min(start + MSG_OPTS.chunkSize, data.length);
      const chunk = data.slice(start, end);

      this.send({
        type: 3, // Chunk type
        binaryData: chunk.toString("base64"),
        contentType,
        compressed: options?.compressed,
        size: data.length,
        chunkIndex: i,
        chunkTotal: totalChunks,
        chunkId,
        route: options?.route,
      });
    }
  }

  /**
   * Send message (low-level)
   */
  send(message: Partial<StratixMessage>): void {
    const msg: StratixMessage = {
      type: message.type ?? 0,
      clientId: this.account.clientId,
      messageId: message.messageId || this.generateMessageId(),
      timestamp: Date.now(),
      data: message.data,
      binaryData: message.binaryData,
      contentType: message.contentType,
      compressed: message.compressed,
      size: message.size,
      chunkIndex: message.chunkIndex,
      chunkTotal: message.chunkTotal,
      chunkId: message.chunkId,
      route: message.route,
    };

    if (this.state.connected && this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(msg));
      } catch (error) {
        console.error(`[Stratix] Send error:`, error);
        this.enqueueMessage(msg);
      }
    } else {
      this.enqueueMessage(msg);
    }
  }

  private enqueueMessage(msg: StratixMessage): void {
    if (this.messageQueue.length >= this.MAX_QUEUE_SIZE) {
      console.warn(`[Stratix] Message queue full (${this.MAX_QUEUE_SIZE}), dropping oldest message`);
      this.messageQueue.shift();
    }
    this.messageQueue.push(msg);
  }

  /**
   * Handle incoming chunk message
   */
  private handleChunk(msg: StratixMessage): void {
    if (!msg.chunkId || msg.chunkIndex === undefined || !msg.chunkTotal) {
      console.error(`[Stratix] Invalid chunk message`);
      return;
    }

    // Get or create chunk buffer
    let buffer = this.chunkBuffer.get(msg.chunkId);
    if (!buffer) {
      buffer = {
        chunks: new Map(),
        received: 0,
        total: msg.chunkTotal,
        startTime: Date.now(),
        meta: {
          contentType: msg.contentType,
          compressed: msg.compressed,
          size: msg.size,
          clientId: msg.clientId,
        },
      };
      this.chunkBuffer.set(msg.chunkId, buffer);
    }

    // Store chunk by index (independent transmission)
    if (!buffer.chunks.has(msg.chunkIndex)) {
      buffer.chunks.set(msg.chunkIndex, Buffer.from(msg.binaryData || "", "base64"));
      buffer.received++;
    }

    // Check if all chunks received
    if (buffer.received === buffer.total) {
      // Reassemble in order
      const orderedChunks: Buffer[] = [];
      for (let i = 0; i < buffer.total; i++) {
        const chunk = buffer.chunks.get(i);
        if (chunk) {
          orderedChunks.push(chunk);
        }
      }
      const completeData = Buffer.concat(orderedChunks);
      
      // Emit complete binary message
      const completeMsg: StratixMessage = {
        type: 1, // Binary
        clientId: buffer.meta.clientId || msg.clientId,
        messageId: msg.chunkId,
        timestamp: Date.now(),
        binaryData: completeData.toString("base64"),
        contentType: buffer.meta.contentType,
        compressed: buffer.meta.compressed,
        size: completeData.length,
      };

      this.notifyMessage(completeMsg);
      this.chunkBuffer.delete(msg.chunkId);
      
      console.log(`[Stratix] Chunk reassembly complete: ${completeData.length} bytes`);
    }
  }

  /**
   * Register message handler
   */
  onMessage(handler: MessageHandler): void {
    this.messageHandlers.push(handler);
  }

  /**
   * Remove message handler
   */
  offMessage(handler: MessageHandler): void {
    const index = this.messageHandlers.indexOf(handler);
    if (index !== -1) {
      this.messageHandlers.splice(index, 1);
    }
  }

  /**
   * Register connection state change handler
   */
  onConnectionChange(handler: ConnectionChangeHandler): void {
    this.connectionHandlers.push(handler);
  }

  /**
   * Remove connection state change handler
   */
  offConnectionChange(handler: ConnectionChangeHandler): void {
    const index = this.connectionHandlers.indexOf(handler);
    if (index !== -1) {
      this.connectionHandlers.splice(index, 1);
    }
  }

  /**
   * Get connection state
   */
  getState(): StratixConnectionState {
    return { ...this.state };
  }

  /**
   * Get queue size
   */
  getQueueSize(): number {
    return this.messageQueue.length;
  }

  /**
   * Get memory statistics
   */
  getMemoryStats(): {
    queueSize: number;
    maxQueueSize: number;
    pendingChunks: number;
    chunkBufferBytes: number;
    handlerCount: number;
  } {
    let chunkBufferBytes = 0;
    for (const buffer of this.chunkBuffer.values()) {
      for (const chunk of buffer.chunks.values()) {
        chunkBufferBytes += chunk.length;
      }
    }

    return {
      queueSize: this.messageQueue.length,
      maxQueueSize: this.MAX_QUEUE_SIZE,
      pendingChunks: this.chunkBuffer.size,
      chunkBufferBytes,
      handlerCount: this.messageHandlers.length + this.connectionHandlers.length,
    };
  }

  /**
   * Clear message queue
   */
  clearQueue(): void {
    this.messageQueue.length = 0;
  }

  private startHeartbeat(): void {
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        // Check if we received pong within timeout
        const timeSinceLastPong = Date.now() - this.lastPongTime;
        if (timeSinceLastPong > this.PONG_TIMEOUT) {
          console.error(`[Stratix] No pong received for ${timeSinceLastPong}ms, reconnecting`);
          this.ws.close(4000, "Pong timeout");
          return;
        }

        try {
          this.ws.send(JSON.stringify({
            type: 2,
            clientId: this.account.clientId,
            messageId: this.generateMessageId(),
            timestamp: Date.now(),
            data: "ping",
          }));
        } catch (error) {
          console.error(`[Stratix] Heartbeat error:`, error);
        }
      }
    }, 30000); // 30 seconds
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.pongTimeoutTimer) {
      clearTimeout(this.pongTimeoutTimer);
      this.pongTimeoutTimer = null;
    }
  }

  private startChunkCleanup(): void {
    this.chunkCleanupTimer = setInterval(() => {
      const now = Date.now();
      for (const [chunkId, buffer] of this.chunkBuffer.entries()) {
        if (now - buffer.startTime > this.CHUNK_TIMEOUT) {
          console.warn(`[Stratix] Chunk timeout, discarding: ${chunkId} (${buffer.received}/${buffer.total} received)`);
          this.chunkBuffer.delete(chunkId);
        }
      }
    }, 60000); // Check every minute
  }

  private stopChunkCleanup(): void {
    if (this.chunkCleanupTimer) {
      clearInterval(this.chunkCleanupTimer);
      this.chunkCleanupTimer = null;
    }
  }

  private scheduleReconnect(): void {
    this.state.reconnectAttempts++;
    
    const baseDelay = this.account.reconnectDelay * Math.min(
      this.state.reconnectAttempts,
      5
    ); // Exponential backoff, max 5x
    
    // Add jitter (±25%) to prevent thundering herd
    const jitter = baseDelay * 0.25 * (Math.random() * 2 - 1);
    const delay = Math.max(0, Math.round(baseDelay + jitter));

    console.log(`[Stratix] Reconnecting in ${delay}ms (attempt ${this.state.reconnectAttempts}/${this.account.maxReconnectAttempts})`);

    this.reconnectTimer = setTimeout(() => {
      this.connect().catch((error) => {
        console.error(`[Stratix] Reconnect failed:`, error);
      });
    }, delay);
  }

  private flushQueue(): void {
    while (this.messageQueue.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
      const msg = this.messageQueue.shift();
      if (msg) {
        try {
          this.ws.send(JSON.stringify(msg));
        } catch (error) {
          console.error(`[Stratix] Failed to send queued message:`, error);
          // Put message back
          this.messageQueue.unshift(msg);
          break;
        }
      }
    }
  }

  private generateMessageId(): string {
    return `msg-${this.account.clientId}-${Date.now()}-${this.messageIdCounter++}`;
  }

  private notifyMessage(msg: StratixMessage): void {
    for (const handler of this.messageHandlers) {
      try {
        handler(msg);
      } catch (error) {
        console.error(`[Stratix] Message handler error:`, error);
      }
    }
  }

  private notifyStateChange(): void {
    for (const handler of this.connectionHandlers) {
      try {
        handler(this.getState());
      } catch (error) {
        console.error(`[Stratix] State handler error:`, error);
      }
    }
  }

  private removeConnectionHandler(handler: ConnectionChangeHandler): void {
    const index = this.connectionHandlers.indexOf(handler);
    if (index !== -1) {
      this.connectionHandlers.splice(index, 1);
    }
  }
}
