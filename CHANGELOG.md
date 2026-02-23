# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2024-02-23

### Added
- Initial release
- WebSocket connection management with auto-reconnect
- Binary message support with automatic chunking (>1MB)
- Message queue with size limit (1000 messages)
- Heartbeat/pong timeout detection
- History message loading on connect
- Memory statistics API
- Handler removal methods (`offMessage`, `offConnectionChange`)
- Connection state management
- TypeScript type definitions
- Exponential backoff with jitter for reconnection
- Chunk timeout cleanup (10 minutes)

### Features
- **Binary Transfer**: Images and files transmitted as Binary messages
- **Automatic Chunking**: Files >1MB automatically split into 512KB chunks
- **Independent Chunks**: Each chunk carries sequence number
- **Memory Safety**: Chunks stored by index in Map, released on completion
- **Queue Management**: Max 1000 messages, oldest dropped when full

### Configuration
- `gatewayUrl`: WebSocket URL (default: "ws://localhost:8080/ws")
- `clientId`: Client identifier (default: "openclaw-default")
- `connectionMode`: "websocket" or "polling" (default: "websocket")
- `maxReconnectAttempts`: Max reconnection tries (default: 10)
- `reconnectDelay`: Base delay in ms (default: 3000)
- `loadHistory`: Load history on connect (default: true)
- `historyLimit`: Max history messages (default: 100)

### Message Types
- `type: 0` - Text message
- `type: 1` - Binary message
- `type: 2` - Control message (ping/pong/load_history)
- `type: 3` - Chunk message

### API
- `connect(loadHistory?, historyLimit?)` - Connect to gateway
- `sendText(text, route?)` - Send text message
- `sendBinary(buffer, contentType, options?)` - Send binary with auto-chunking
- `onMessage(handler)` / `offMessage(handler)` - Message handlers
- `onConnectionChange(handler)` / `offConnectionChange(handler)` - State handlers
- `getMemoryStats()` - Get memory statistics
- `requestHistory(limit?)` - Request history messages
- `disconnect()` - Disconnect from gateway

[1.0.0]: https://www.npmjs.com/package/openclaw-stratix-plugin/v/1.0.0
