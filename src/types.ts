/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Tick {
  symbol: string;
  quote: number;
  timeMs: number;
}

export enum MarketState {
  BALANCE,
  IMBALANCE_UP,
  IMBALANCE_DOWN
}

export enum LiquidityPoolType {
  PDH,
  PDL,
  PWH,
  PWL,
  PMH,
  PML,
  H4_SWING_HIGH,
  H4_SWING_LOW,
  H1_SWING_HIGH,
  H1_SWING_LOW,
  INTERNAL_CANDLE_HIGH,
  INTERNAL_CANDLE_LOW
}

export type EventType = 'OPEN' | 'SWEEP' | 'OTE' | 'INVALID' | 'UPDATE';

export interface MarketEvent {
  id: string;
  type: EventType;
  label: string;
  timestamp: number; // timeMs
  details: string;
}

export interface Candle {
  open: number;
  high: number;
  low: number;
  close: number;
  ticks: { quote: number; timeMs: number }[];
  events: MarketEvent[];
}

export interface SymbolData {
  symbol: string;
  displayName: string;
  sessionId: number; // floor(timestampMs / 3600000)
  candle: Candle;
  previousCandle: {
    high: number;
    low: number;
    open: number;
    close: number;
    sessionId: number;
  } | null;
  lastUpdateTime: number;
  tickCount: number;
}

export interface WatchlistItem {
  symbol: string;
  displayName: string;
  triggeredAtMs: number;
  oteLevel: number;
  mitigatedPrice: number;
  sessionId: number;
}

export const ASSET_METADATA: Record<string, { displayName: string; decimals: number }> = {
  R_10: { displayName: "Volatility 10 Index", decimals: 3 },
  R_25: { displayName: "Volatility 25 Index", decimals: 3 },
  R_50: { displayName: "Volatility 50 Index", decimals: 4 },
  R_75: { displayName: "Volatility 75 Index", decimals: 4 },
  R_100: { displayName: "Volatility 100 Index", decimals: 2 },
  "1HZ10V": { displayName: "Volatility 10 (1s) Index", decimals: 3 },
  "1HZ15V": { displayName: "Volatility 15 (1s) Index", decimals: 3 },
  "1HZ25V": { displayName: "Volatility 25 (1s) Index", decimals: 3 },
  "1HZ30V": { displayName: "Volatility 30 (1s) Index", decimals: 3 },
  "1HZ50V": { displayName: "Volatility 50 (1s) Index", decimals: 3 },
  "1HZ75V": { displayName: "Volatility 75 (1s) Index", decimals: 3 },
  "1HZ90V": { displayName: "Volatility 90 (1s) Index", decimals: 3 },
  "1HZ100V": { displayName: "Volatility 100 (1s) Index", decimals: 3 }
};

export const SYMBOLS_LIST = Object.keys(ASSET_METADATA);

// Format helper
export function formatToEST(timestampMs: number, formatString: 'HH:mm' | 'HH:mm:ss' | 'full' | 'hourOnly'): string {
  const options: Intl.DateTimeFormatOptions = {
    timeZone: 'America/New_York',
    hour12: false,
  };
  
  if (formatString === 'HH:mm') {
    options.hour = '2-digit';
    options.minute = '2-digit';
  } else if (formatString === 'HH:mm:ss') {
    options.hour = '2-digit';
    options.minute = '2-digit';
    options.second = '2-digit';
  } else if (formatString === 'hourOnly') {
    options.hour = '2-digit';
  } else {
    options.year = 'numeric';
    options.month = '2-digit';
    options.day = '2-digit';
    options.hour = '2-digit';
    options.minute = '2-digit';
    options.second = '2-digit';
  }

  try {
    const formatter = new Intl.DateTimeFormat('en-US', options);
    return formatter.format(new Date(timestampMs));
  } catch (e) {
    return new Date(timestampMs).toISOString();
  }
}
