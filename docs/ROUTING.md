# 消息路由机制

## 问题：如何确定消息发送给哪个 Electron 客户端？

## 消息结构

```typescript
interface StratixMessage {
  type: number;        // 消息类型
  clientId: string;    // 发送方 ID（OpenClaw 实例）
  messageId: string;   // 消息唯一 ID
  timestamp: number;   // 时间戳
  data?: string;       // 消息内容
  route?: string;      // 接收方 ID（Electron 客户端）
}
```

## 路由流程

```
┌─────────────────────────────────────────────────────────────┐
│                    OpenClaw Gateway                          │
│                                                               │
│  1. 接收 AI 响应                                              │
│  2. 调用 messaging.send({                                     │
│       to: "user-123",      // Electron 客户端 ID              │
│       text: "你好！"                                         │
│     })                                                        │
│                                                               │
│  3. 插件发送消息：                                             │
│     {                                                         │
│       type: 0,                                                │
│       clientId: "openclaw-gateway-1",  // 发送方              │
│       data: "你好！",                                         │
│       route: "user-123"                // 接收方 ← 关键！     │
│     }                                                         │
└────────────────────┬──────────────────────────────────────────┘
                     │
                     │ WebSocket 连接
                     ↓
┌─────────────────────────────────────────────────────────────┐
│                 Stratix Gateway (Go)                         │
│                                                               │
│  路由逻辑：                                                   │
│  1. 接收消息                                                  │
│  2. 解析 route 字段 = "user-123"                             │
│  3. 查找 route 对应的 WebSocket 连接                          │
│  4. 转发消息到目标客户端                                       │
│                                                               │
│  路由表：                                                     │
│  ┌──────────────┬────────────────┐                          │
│  │ ClientID     │ WebSocket Conn │                          │
│  ├──────────────┼────────────────┤                          │
│  │ user-123     │ conn_1         │                          │
│  │ user-456     │ conn_2         │                          │
│  │ openclaw-gw  │ conn_gateway   │                          │
│  └──────────────┴────────────────┘                          │
└────────────────────┬──────────────────────────────────────────┘
                     │
                     │ 根据 route="user-123" 查找连接
                     ↓
┌─────────────────────────────────────────────────────────────┐
│               Electron Client (user-123)                     │
│                                                               │
│  接收消息：                                                   │
│  {                                                            │
│    type: 0,                                                   │
│    clientId: "openclaw-gateway-1",                           │
│    data: "你好！",                                            │
│    route: "user-123"                                         │
│  }                                                            │
└─────────────────────────────────────────────────────────────┘
```

## 关键字段说明

### 1. `clientId` - 发送方标识

- **作用**：标识消息的来源
- **值**：OpenClaw Gateway 实例的客户端 ID
- **配置**：`config.json` 中的 `clientId` 字段
- **示例**：`"openclaw-gateway-1"`

### 2. `route` - 接收方标识 ⭐ 关键

- **作用**：指定消息的目标客户端
- **值**：Electron 客户端的唯一 ID
- **来源**：
  - 从接收到的消息中提取（`msg.clientId`）
  - 存储在会话上下文中
  - 发送时使用 `to` 参数
- **示例**：`"user-123"`

## 实际示例

### 场景 1：Electron 客户端发送消息

```typescript
// Electron 客户端连接时
{
  "clientId": "user-123"  // 客户端自己的 ID
}

// 客户端发送消息
{
  "type": 0,
  "clientId": "user-123",        // 发送方：Electron 客户端
  "data": "你好，AI",
  "route": "openclaw-gateway-1"  // 可选，指定 OpenClaw 实例
}
```

### 场景 2：OpenClaw 回复消息

```typescript
// 1. 插件接收消息
ws.onMessage((msg) => {
  const electronClientId = msg.clientId;  // "user-123"
  
  // 2. 注入到 OpenClaw 会话
  api.runtime.emit("message:history", {
    sessionKey: `stratix:${electronClientId}`,
    message: msg.data,
    timestamp: msg.timestamp,
  });
});

// 3. AI 生成响应后，发送回客户端
messaging.send({
  to: "user-123",    // 目标：Electron 客户端 ID
  text: "你好！有什么可以帮助你的？"
});

// 4. 插件构造消息
{
  "type": 0,
  "clientId": "openclaw-gateway-1",  // 发送方：OpenClaw
  "data": "你好！有什么可以帮助你的？",
  "route": "user-123"                // 接收方：Electron 客户端 ← 关键！
}

// 5. Stratix Gateway 根据 route 字段路由到对应客户端
```

## 代码实现

### 插件发送消息（src/index.ts）

```typescript
messaging: {
  send: async ({ ctx, params, api }) => {
    const { to, text, mediaBuffer } = params;
    
    // to = 目标 Electron 客户端的 ID
    // 例如: "user-123"
    
    ws.send({
      type: 0,
      data: text,
      route: to,  // ← 这里指定目标客户端
    });
    
    return { ok: true };
  }
}
```

### WebSocket 发送（src/websocket.ts）

```typescript
send(message: Partial<StratixMessage>): void {
  const msg: StratixMessage = {
    type: message.type ?? 0,
    clientId: this.account.clientId,  // 发送方：OpenClaw 实例
    messageId: message.messageId || this.generateMessageId(),
    timestamp: Date.now(),
    data: message.data,
    route: message.route,  // ← 接收方：Electron 客户端
  };
  
  this.ws.send(JSON.stringify(msg));
}
```

## Stratix Gateway 路由逻辑（伪代码）

```go
// Go 代码示例
func handleMessage(msg StratixMessage, conn *WebSocket) {
    if msg.Route != "" {
        // 有明确路由目标
        targetConn := router.GetConnection(msg.Route)
        if targetConn != nil {
            targetConn.Send(msg)
        }
    } else {
        // 无路由，广播或默认行为
        broadcast(msg)
    }
}
```

## 总结

### 确保消息正确路由的关键：

1. **`route` 字段**：必须填写目标 Electron 客户端的 ID
2. **来源识别**：从接收的消息中提取 `clientId` 作为回复目标
3. **会话管理**：OpenClaw 需要维护会话与客户端 ID 的映射
4. **网关路由**：Stratix Gateway 根据 `route` 字段转发消息

### 消息流向：

```
Electron Client (user-123)
  ↓ 发送消息 (clientId="user-123")
Stratix Gateway
  ↓ 转发 (根据连接映射)
OpenClaw Plugin
  ↓ 处理并记录 clientId
AI 处理
  ↓ 生成响应
OpenClaw Plugin
  ↓ 发送 (route="user-123") ← 关键
Stratix Gateway
  ↓ 路由 (根据 route 字段)
Electron Client (user-123)
```

### 配置建议

```json
{
  "channels": {
    "stratix": {
      "enabled": true,
      "clientId": "openclaw-gateway-1",  // OpenClaw 实例标识
      "gatewayUrl": "ws://stratix-gateway:8080/ws"
    }
  }
}
```
