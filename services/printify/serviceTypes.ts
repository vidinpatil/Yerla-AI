export type PrintifyTokenInfo = {
  format: "jwt" | "opaque" | "unknown";
  expired: boolean;
  expiresAt?: string;
  scopeCount: number;
  hasShopsReadScope: boolean;
  hasCatalogReadScope: boolean;
  missingCoreScopes: string[];
  subjectSuffix?: string;
};

export type PrintifyConnectionStatus = {
  keyValid: boolean;
  connected: boolean;
  shopName: string;
  shops: any[];
  shopFound: boolean;
  accessibleShops: Array<{ id: string; title: string }>;
  connectionError: string;
  authFailureCode: string;
  authFailureHint: string;
  failureStage: string;
  baseUrl: string;
  authHeaderFormat: "Bearer";
  requestTimeoutMs: number;
  tokenInfo: PrintifyTokenInfo;
};
