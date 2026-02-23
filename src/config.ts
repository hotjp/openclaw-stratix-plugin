import type { ClawdbotConfig } from "./openclaw-plugin-sdk.js";
import type { ResolvedStratixAccount } from "./types/index.js";

/**
 * Configuration Adapter
 */
export const stratixConfigAdapter = {
  listAccountIds: (cfg: ClawdbotConfig): string[] => {
    const stratixCfg = cfg.channels?.stratix as any;
    if (!stratixCfg) return [];
    
    const ids: string[] = [];
    if (stratixCfg.enabled !== false) {
      ids.push("default" as any);
    }
    
    if (stratixCfg.accounts) {
      for (const accountId of Object.keys(stratixCfg.accounts)) {
        if (stratixCfg.accounts[accountId]?.enabled) {
          ids.push(accountId);
        }
      }
    }
    
    return ids;
  },

  resolveAccount: (
    cfg: ClawdbotConfig,
    accountId: string
  ): ResolvedStratixAccount => {
    const stratixCfg = cfg.channels?.stratix as any;
    const isDefault = accountId === "default";
    
    let accountConfig: any;
    
    if (isDefault) {
      accountConfig = stratixCfg || { enabled: true };
    } else {
      accountConfig = stratixCfg?.accounts?.[accountId];
    }
    
    if (!accountConfig) {
      throw new Error(`Stratix account ${accountId} not found`);
    }
    
    return {
      accountId,
      enabled: accountConfig.enabled !== false,
      gatewayUrl: accountConfig.gatewayUrl || "ws://localhost:8080/ws",
      clientId: accountConfig.clientId || `openclaw-${accountId}`,
      connectionMode: accountConfig.connectionMode || "websocket",
      pollingInterval: accountConfig.pollingInterval || 5,
      maxReconnectAttempts: accountConfig.maxReconnectAttempts || 10,
      reconnectDelay: accountConfig.reconnectDelay || 3000,
      loadHistory: accountConfig.loadHistory !== false,
      historyLimit: accountConfig.historyLimit || 100,
      encryption: accountConfig.encryption || { enabled: false },
      auth: accountConfig.auth || { enabled: false },
      name: accountConfig.name,
    };
  },

  defaultAccountId: (cfg: ClawdbotConfig): string | null => {
    const stratixCfg = cfg.channels?.stratix as any;
    if (!stratixCfg) return null;
    
    // Check named accounts first
    if (stratixCfg.accounts) {
      for (const [accountId, account] of Object.entries(stratixCfg.accounts)) {
        if ((account as any).enabled !== false) {
          return accountId;
        }
      }
    }
    
    // Fall back to default account
    if (stratixCfg.enabled !== false) {
      return "default";
    }
    
    return null;
  },
};
