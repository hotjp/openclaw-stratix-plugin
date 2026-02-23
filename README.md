# OpenClaw Stratix Channel Plugin

[![npm version](https://badge.fury.io/js/openclaw-stratix-plugin.svg)](https://badge.fury.io/js/openclaw-stratix-plugin)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

连接 OpenClaw 到 Stratix Gateway，实现与 Electron 客户端的双向消息通信。

## 安装

```bash
npm install openclaw-stratix-plugin
```

## API

### StratixWebSocket

```typescript
import { StratixWebSocket } from 'openclaw-stratix-plugin/websocket';

const ws = new StratixWebSocket({
  accountId: 'default',
  gatewayUrl: 'ws://localhost:8080/ws',
  clientId: 'openclaw-default',
  maxReconnectAttempts: 10,
  reconnectDelay: 3000,
});

// 连接（可选加载历史）
await ws.connect(true, 100);  // loadHistory=true, historyLimit=100

// 发送文本消息
ws.sendText('Hello World', 'target-client-id');

// 发送二进制消息（自动分片）
ws.sendBinary(buffer, 'image/png', { compressed: true });

// 接收消息
ws.onMessage((msg) => {
  console.log('Message:', msg);
});

// 连接状态变化
ws.onConnectionChange((state) => {
  console.log('State:', state);
});

// 获取内存统计
const stats = ws.getMemoryStats();
// { queueSize, maxQueueSize, pendingChunks, chunkBufferBytes, handlerCount }

// 断开连接
ws.disconnect();

// 移除消息处理器
ws.offMessage(handler);
```

### 消息类型

```typescript
interface StratixMessage {
  type: number;        // 0: Text, 1: Binary, 2: Control, 3: Chunk
  clientId: string;    // 发送方客户端 ID
  messageId: string;   // 消息唯一 ID
  timestamp: number;   // 时间戳
  
  // Text/Binary
  data?: string;       // 文本内容
  binaryData?: string; // Base64 编码的二进制数据
  contentType?: string; // MIME 类型
  compressed?: boolean; // 是否压缩
  size?: number;       // 原始大小
  
  // Control
  action?: 'load_history' | 'ping' | 'pong';
  limit?: number;
  
  // Chunking
  chunkIndex?: number;
  chunkTotal?: number;
  chunkId?: string;
}
```

## 消息流程

### Electron → OpenClaw

```
1. Electron 客户端发送消息
   ↓
2. Stratix Gateway 接收并路由
   ↓
3. OpenClaw Plugin 接收
   ↓
4. 路由到 Agent
   ↓
5. LLM 处理
```

### OpenClaw → Electron

```
1. LLM 生成响应
   ↓
2. OpenClaw Plugin 发送
   ↓
3. Stratix Gateway 转发
   ↓
4. Electron 客户端接收
```

## 使用示例

### TypeScript / JavaScript

```typescript
import { StratixClient } from './stratix-client';

const client = new StratixClient({
  clientId: 'user-123',
  gatewayUrl: 'wss://stratix-gateway.example.com/ws',
  autoReconnect: true
});

await client.connect();

client.onMessage((msg) => {
  console.log('AI Response:', msg);
});

await client.send('你好，请介绍一下自己');
```

### 消息格式

#### 发送消息（Electron → OpenClaw）

```json
{
  "type": 0,
  "clientId": "user-123",           // 发送方：Electron 客户端 ID
  "messageId": "msg-uuid",
  "timestamp": 1709078400000,
  "data": "你好，AI"
}
```

#### 回复消息（OpenClaw → Electron）

```json
{
  "type": 0,
  "clientId": "openclaw-gateway-1", // 发送方：OpenClaw 实例
  "messageId": "msg-uuid",
  "timestamp": 1709078400000,
  "data": "你好！有什么可以帮助你的？",
  "route": "user-123"               // 接收方：Electron 客户端 ID ← 关键
}
```

## 消息路由

### 关键字段

- **`clientId`**: 发送方标识（谁发送的）
- **`route`**: 接收方标识（发给谁的）⭐ **关键字段**

### 路由流程

```
1. Electron 客户端 (clientId="user-123") 发送消息
   ↓
2. Stratix Gateway 记录连接映射
   ↓
3. OpenClaw Plugin 接收消息，提取 clientId
   ↓
4. AI 处理并生成响应
   ↓
5. OpenClaw Plugin 发送响应 (route="user-123")  ← 关键：指定目标
   ↓
6. Stratix Gateway 根据 route 字段路由到对应客户端
   ↓
7. Electron 客户端 (user-123) 接收响应
```

### 代码示例

```typescript
// 接收消息时记录客户端 ID
ws.onMessage((msg) => {
  const electronClientId = msg.clientId;  // "user-123"
  
  // 存储到会话上下文
  session.context.set('targetClient', electronClientId);
});

// 发送消息时指定目标
messaging.send({
  to: "user-123",  // 目标客户端 ID
  text: "你好！"
});

// 插件内部会构造：
// { ..., route: "user-123" }
```

详细文档请查看 [docs/ROUTING.md](./docs/ROUTING.md)

## 监控

### Stratix Gateway Metrics

```bash
curl http://localhost:8080/metrics
```

响应：
```json
{
  "connectionsTotal": 50000,
  "connectionsActive": 49500,
  "openclawConnections": 10,
  "messagesReceived": 1000000,
  "messagesSent": 999950,
  "messagesFailed": 50,
  "uptimeSeconds": 3600
}
```

### OpenClaw Gateway Status

```bash
openclaw status
```

## 性能优化

### Stratix Gateway

- **连接数**：单实例支持 10 万 WebSocket 连接
- **内存**：每连接 ~1KB，10 万连接 ≈ 100MB
- **吞吐**：100K QPS/实例

### OpenClaw Plugin

- **连接复用**：与 Stratix Gateway 保持长连接
- **消息队列**：离线消息缓冲
- **自动重连**：指数退避重连策略

## 故障排查

### 无法连接到 Stratix Gateway

```bash
# 检查 Stratix Gateway 是否运行
curl http://localhost:8080/health

# 检查 WebSocket 可用性
wscat -c "ws://localhost:8080/ws?clientId=test"
```

### OpenClaw Plugin 未加载

```bash
# 查看插件列表
openclaw plugins list

# 查看日志
openclaw logs --tail 100
```

### 消息未送达

1. 检查路由配置是否正确
2. 查看 Stratix Gateway 日志
3. 查看 OpenClaw Gateway 日志
4. 检查网络连接

## 后续扩展

- [ ] 消息加密（AES-256-GCM）
- [ ] JWT 认证
- [ ] 消息追踪（OpenTelemetry）
- [ ] 速率限制
- [ ] 消息优先级
- [ ] 批量消息支持

## License

MIT
