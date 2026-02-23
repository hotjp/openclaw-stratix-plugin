# OpenClaw Stratix Channel Plugin

连接 OpenClaw 到 Stratix Gateway，实现与 Electron 客户端的双向消息通信。

## 架构

```
┌─────────────────────────────────────────────────────┐
│              Stratix Gateway (Go)                    │
│  - WebSocket 连接 10 万+ Electron 客户端           │
│  - 路由消息到对应的 OpenClaw Gateway 实例          │
└──────────────────────┬──────────────────────────────┘
                       │ WebSocket
        ┌──────────────┴──────────────┐
        │                             │
┌───────▼────────┐           ┌──────▼────────┐
│ OpenClaw GW #1  │    ...    │ OpenClaw GW #N │
│  (Plugin)       │           │  (Plugin)       │
└───────┬────────┘           └──────┬────────┘
        │                             │
        └──────────────┬──────────────┘
                       │ AI 响应
              ┌────────▼────────┐
              │ LLM Provider    │
              └─────────────────┘
```

## 快速开始

### 1. 安装插件

```bash
cd /root/.openclaw/workspace/openclaw-stratix-plugin
npm install
npm run build
```

### 2. 配置 OpenClaw Gateway

编辑 OpenClaw 配置文件：

```json
{
  "channels": {
    "stratix": {
      "enabled": true,
      "gatewayUrl": "ws://localhost:8080/ws",
      "clientId": "openclaw-gateway-1",
      "connectionMode": "websocket",
      "maxReconnectAttempts": 10,
      "reconnectDelay": 3000
    }
  }
}
```

### 3. 启动 Stratix Gateway

```bash
cd /root/.openclaw/workspace/stratix-gateway
bash scripts/start.sh
```

### 4. 重启 OpenClaw Gateway

```bash
openclaw gateway restart
```

## 配置选项

| 选项 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| `enabled` | boolean | false | 是否启用插件 |
| `gatewayUrl` | string | "ws://localhost:8080/ws" | Stratix Gateway WebSocket URL |
| `clientId` | string | "openclaw-default" | 此 OpenClaw 实例的客户端 ID |
| `connectionMode` | enum | "websocket" | 连接模式：websocket / polling |
| `pollingInterval` | number | 5 | 轮询间隔（秒） |
| `maxReconnectAttempts` | number | 10 | 最大重连次数 |
| `reconnectDelay` | number | 3000 | 重连延迟（毫秒） |
| `encryption.enabled` | boolean | false | 是否启用加密 |
| `auth.enabled` | boolean | false | 是否启用认证 |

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

```json
{
  "type": 0,
  "clientId": "user-123",
  "messageId": "msg-uuid",
  "timestamp": 1709078400000000000,
  "data": "base64 encoded message"
}
```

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
