/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import Header from './components/Header';
import { 
  Tick, 
  SymbolData, 
  WatchlistItem, 
  SYMBOLS_LIST, 
  ASSET_METADATA, 
  Candle, 
  MarketEvent,
  MarketState,
  LiquidityPoolType
} from './types';
import { 
  Terminal, 
  ShieldCheck, 
  Zap, 
  TrendingUp, 
  TrendingDown, 
  ChevronDown, 
  ChevronUp, 
  Radio, 
  Target, 
  AlertCircle 
} from 'lucide-react';

interface LiquidityLevel {
  type: LiquidityPoolType;
  price: number;
  label: string;
  tier: 1 | 2 | 3;
}

function calculateATR(candles: { high: number; low: number; close: number }[], period = 14): number {
  if (candles.length < 2) return 0;
  
  const trs: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i === 0) {
      trs.push(c.high - c.low);
    } else {
      const prevC = candles[i - 1];
      const tr = Math.max(
        c.high - c.low,
        Math.abs(c.high - prevC.close),
        Math.abs(c.low - prevC.close)
      );
      trs.push(tr);
    }
  }

  const effectivePeriod = Math.min(period, trs.length);
  if (effectivePeriod === 0) return 0;

  let sum = 0;
  for (let i = 0; i < effectivePeriod; i++) {
    sum += trs[i];
  }
  let currentATR = sum / effectivePeriod;
  for (let i = effectivePeriod; i < trs.length; i++) {
    currentATR = (currentATR * (period - 1) + trs[i]) / period;
  }
  return currentATR;
}

function parseDailyCandles(h1Candles: any[]) {
  const days: Record<string, { high: number; low: number; epoch: number }> = {};
  h1Candles.forEach(c => {
    const epochVal = c.epoch ? c.epoch * 1000 : c.timeMs || Date.now();
    const d = new Date(epochVal);
    const dayStr = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    if (!days[dayStr]) {
      days[dayStr] = { high: c.high, low: c.low, epoch: c.epoch };
    } else {
      days[dayStr].high = Math.max(days[dayStr].high, c.high);
      days[dayStr].low = Math.min(days[dayStr].low, c.low);
    }
  });
  return Object.keys(days).sort().map(k => ({ dayStr: k, ...days[k] }));
}

function parseWeeklyCandles(h1Candles: any[]) {
  const weeks: Record<string, { high: number; low: number; epoch: number }> = {};
  h1Candles.forEach(c => {
    const epochVal = c.epoch ? c.epoch * 1000 : c.timeMs || Date.now();
    const d = new Date(epochVal);
    const target = new Date(d.valueOf());
    const dayNr = (d.getUTCDay() + 6) % 7;
    target.setUTCDate(target.getUTCDate() - dayNr + 3);
    const firstThursday = target.valueOf();
    target.setUTCMonth(0, 1);
    if (target.getUTCDay() !== 4) {
      target.setUTCMonth(0, 1 + ((4 - target.getUTCDay() + 7) % 7));
    }
    const weekNum = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);
    const weekStr = `${d.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;

    if (!weeks[weekStr]) {
      weeks[weekStr] = { high: c.high, low: c.low, epoch: c.epoch };
    } else {
      weeks[weekStr].high = Math.max(weeks[weekStr].high, c.high);
      weeks[weekStr].low = Math.min(weeks[weekStr].low, c.low);
    }
  });
  return Object.keys(weeks).sort().map(k => ({ weekStr: k, ...weeks[k] }));
}

function parseMonthlyCandles(h1Candles: any[]) {
  const months: Record<string, { high: number; low: number; epoch: number }> = {};
  h1Candles.forEach(c => {
    const epochVal = c.epoch ? c.epoch * 1000 : c.timeMs || Date.now();
    const d = new Date(epochVal);
    const monthStr = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (!months[monthStr]) {
      months[monthStr] = { high: c.high, low: c.low, epoch: c.epoch };
    } else {
      months[monthStr].high = Math.max(months[monthStr].high, c.high);
      months[monthStr].low = Math.min(months[monthStr].low, c.low);
    }
  });
  return Object.keys(months).sort().map(k => ({ monthStr: k, ...months[k] }));
}

function parseH4Candles(h1Candles: any[]) {
  const h4s: any[] = [];
  let currentH4: any = null;
  h1Candles.forEach(c => {
    const h4Epoch = Math.floor(c.epoch / 14400) * 14400;
    if (!currentH4 || currentH4.epoch !== h4Epoch) {
      if (currentH4) h4s.push(currentH4);
      currentH4 = { epoch: h4Epoch, open: c.open, high: c.high, low: c.low, close: c.close };
    } else {
      currentH4.high = Math.max(currentH4.high, c.high);
      currentH4.low = Math.min(currentH4.low, c.low);
      currentH4.close = c.close;
    }
  });
  if (currentH4) h4s.push(currentH4);
  return h4s;
}

function getValidPools(h1Candles: any[], k: number): LiquidityLevel[] {
  const completed = h1Candles.slice(0, k);
  if (completed.length === 0) return [];

  const pools: LiquidityLevel[] = [];

  // 1. Previous Day High / Low
  const days = parseDailyCandles(completed);
  if (days.length >= 2) {
    const currentDayStr = days[days.length - 1].dayStr;
    const prevDay = days.slice().reverse().find(d => d.dayStr !== currentDayStr);
    if (prevDay) {
      pools.push({ type: LiquidityPoolType.PDH, price: prevDay.high, label: 'PDH', tier: 1 });
      pools.push({ type: LiquidityPoolType.PDL, price: prevDay.low, label: 'PDL', tier: 1 });
    }
  }

  // 2. Previous Week High / Low
  const weeks = parseWeeklyCandles(completed);
  if (weeks.length >= 2) {
    const currentWeekStr = weeks[weeks.length - 1].weekStr;
    const prevWeek = weeks.slice().reverse().find(w => w.weekStr !== currentWeekStr);
    if (prevWeek) {
      pools.push({ type: LiquidityPoolType.PWH, price: prevWeek.high, label: 'PWH', tier: 1 });
      pools.push({ type: LiquidityPoolType.PWL, price: prevWeek.low, label: 'PWL', tier: 1 });
    }
  }

  // 3. Previous Month High / Low
  const months = parseMonthlyCandles(completed);
  if (months.length >= 2) {
    const currentMonthStr = months[months.length - 1].monthStr;
    const prevMonth = months.slice().reverse().find(m => m.monthStr !== currentMonthStr);
    if (prevMonth) {
      pools.push({ type: LiquidityPoolType.PMH, price: prevMonth.high, label: 'PMH', tier: 1 });
      pools.push({ type: LiquidityPoolType.PML, price: prevMonth.low, label: 'PML', tier: 1 });
    }
  }

  // 4. Validated H4 Swing High / Low (Fractal: 2 candles left, 2 candles right)
  const h4s = parseH4Candles(completed);
  for (let i = 2; i < h4s.length - 2; i++) {
    const candidate = h4s[i];
    const left1 = h4s[i - 1];
    const left2 = h4s[i - 2];
    const right1 = h4s[i + 1];
    const right2 = h4s[i + 2];

    const isSwingHigh = candidate.high > left1.high && candidate.high > left2.high &&
                        candidate.high > right1.high && candidate.high > right2.high;
    const isSwingLow = candidate.low < left1.low && candidate.low < left2.low &&
                       candidate.low < right1.low && candidate.low < right2.low;

    if (isSwingHigh) {
      pools.push({ type: LiquidityPoolType.H4_SWING_HIGH, price: candidate.high, label: 'H4_SWING', tier: 1 });
    }
    if (isSwingLow) {
      pools.push({ type: LiquidityPoolType.H4_SWING_LOW, price: candidate.low, label: 'H4_SWING', tier: 1 });
    }
  }

  // 5. Validated H1 Swing High / Low (Fractal: 2 candles left, 2 candles right)
  for (let i = 2; i < completed.length - 2; i++) {
    const candidate = completed[i];
    const left1 = completed[i - 1];
    const left2 = completed[i - 2];
    const right1 = completed[i + 1];
    const right2 = completed[i + 2];

    const isSwingHigh = candidate.high > left1.high && candidate.high > left2.high &&
                        candidate.high > right1.high && candidate.high > right2.high;
    const isSwingLow = candidate.low < left1.low && candidate.low < left2.low &&
                       candidate.low < right1.low && candidate.low < right2.low;

    if (isSwingHigh) {
      pools.push({ type: LiquidityPoolType.H1_SWING_HIGH, price: candidate.high, label: 'H1_SWING', tier: 2 });
    }
    if (isSwingLow) {
      pools.push({ type: LiquidityPoolType.H1_SWING_LOW, price: candidate.low, label: 'H1_SWING', tier: 2 });
    }
  }

  // 6. Previous Candle High / Low (Tier 3)
  const prevCandle = completed[completed.length - 1];
  pools.push({ type: LiquidityPoolType.INTERNAL_CANDLE_HIGH, price: prevCandle.high, label: 'PREV_CANDLE', tier: 3 });
  pools.push({ type: LiquidityPoolType.INTERNAL_CANDLE_LOW, price: prevCandle.low, label: 'PREV_CANDLE', tier: 3 });

  return pools;
}

// Persistent invalidation helpers to prevent repetitive items on refresh
const invalidateAssetPersistent = (symbol: string, sessionId: number) => {
  try {
    const stored = localStorage.getItem("invalidated_session_assets");
    let arr: Array<{ symbol: string; sessionId: number }> = stored ? JSON.parse(stored) : [];
    // prune old sessions (older than sessionId - 1)
    arr = arr.filter(item => item.sessionId >= sessionId - 1);
    
    if (!arr.some(item => item.symbol === symbol && item.sessionId === sessionId)) {
      arr.push({ symbol, sessionId });
    }
    localStorage.setItem("invalidated_session_assets", JSON.stringify(arr));
  } catch (e) {
    // suppress storage noise
  }
};

const isAssetPersistentlyInvalidated = (symbol: string, sessionId: number): boolean => {
  try {
    const stored = localStorage.getItem("invalidated_session_assets");
    if (!stored) return false;
    const arr: Array<{ symbol: string; sessionId: number }> = JSON.parse(stored);
    return arr.some(item => item.symbol === symbol && item.sessionId === sessionId);
  } catch (e) {
    return false;
  }
};

export default function App() {
  // Connection and alerts configuration states
  const [connected, setConnected] = useState<boolean>(false);
  const [alertsEnabled, setAlertsEnabled] = useState<boolean>(false);
  const [latencyMs, setLatencyMs] = useState<number>(0);

  // Selected symbol for telemetry expansion inside the H1 Watchlist
  const [expandedSymbol, setExpandedSymbol] = useState<string | null>("R_10");

  // State to toggle active display bubble/panel in mobile portrait mode
  const [activeMobileTab, setActiveMobileTab] = useState<'watchlist' | 'surveillance'>('surveillance');

  // React states representing final UI values (updated in batch by requestAnimationFrame)
  const [symbolsState, setSymbolsState] = useState<Record<string, SymbolData>>({});
  const [watchlistState, setWatchlistState] = useState<WatchlistItem[]>([]);

  // Raw non-blocking references to decouple WebSocket threads from UI rendering threads
  const tickBufferRef = useRef<Tick[]>([]);
  const symbolsRef = useRef<Record<string, SymbolData>>({});
  const watchlistRef = useRef<WatchlistItem[]>([]);
  const wsRef = useRef<WebSocket | null>(null);

  // Timing refs for ping roundtrip latency verification
  const pingSentTimeRef = useRef<number>(0);
  const pingIntervalRef = useRef<number | null>(null);
  const reconnectTimeoutRef = useRef<number | null>(null);

  // Audio mute toggler reference for the animation updater
  const alertsEnabledRef = useRef<boolean>(false);

  const lastHourlyAlertTimeRef = useRef<number>(0);

  // 1st Alert: Once every 60 minutes ONLY IF across all 13 assets, there is an asset with a Liquidity Sweep Audit = Yes. Rings only once.
  const playAlert1 = () => {
    if (!alertsEnabledRef.current) return;
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(329.63, now); // E4
      
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(493.88, now); // B4
      
      gainNode.gain.setValueAtTime(0.04, now);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 1.5);
      
      osc1.connect(gainNode);
      osc2.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      osc1.start(now);
      osc2.start(now);
      
      osc1.stop(now + 1.5);
      osc2.stop(now + 1.5);
    } catch (e) {
      // safe fallback on browser audio policy limits
    }
  };

  // 2nd Alert: Rings Immediately O.T.E Mitigation occurs for an Asset being sent to M5 Priority Watchlist
  const playAlert2 = () => {
    if (!alertsEnabledRef.current) return;
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.1); // E5
      
      gainNode.gain.setValueAtTime(0.03, now);
      gainNode.gain.setValueAtTime(0.03, now + 0.1);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
      
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      osc.start(now);
      osc.stop(now + 0.4);
    } catch (e) {
      // safe fallback on browser audio policy limits
    }
  };

  // 3rd Alert: Rings Once Core Violation Audit for an Asset is VIOLATED and is removed from M5 PRIORITY WATCHLIST.
  const playAlert3 = () => {
    if (!alertsEnabledRef.current) return;
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220.00, now); // A3
      osc.frequency.setValueAtTime(164.81, now + 0.12); // E3
      
      gainNode.gain.setValueAtTime(0.04, now);
      gainNode.gain.setValueAtTime(0.04, now + 0.12);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
      
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      
      osc.start(now);
      osc.stop(now + 0.5);
    } catch (e) {
      // safe fallback on browser audio policy limits
    }
  };

  // Trigger mini synth sound on alerts (No orange accents, only high pitch laser terminal sound)
  const playMiniAlertSound = () => {
    if (!alertsEnabledRef.current) return;
    try {
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime); // crystal clean keybeep
      
      gain.gain.setValueAtTime(0.03, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.05); // immediate decay
      
      osc.connect(gain);
      gain.connect(ctx.destination);
      
      osc.start();
      osc.stop(ctx.currentTime + 0.05);
    } catch (e) {
      // safe fallback on browser audio policy limits
    }
  };

  // Helper inside loop context to inject events while maintaining capped size limit
  const addMarketEvent = (candle: Candle, event: MarketEvent) => {
    if (event.type === 'UPDATE') {
      const existingUpdateIdx = candle.events.findIndex(e => e.type === 'UPDATE');
      if (existingUpdateIdx !== -1) {
        candle.events[existingUpdateIdx] = event;
        return;
      }
    }

    if (event.type !== 'UPDATE') {
      const hasDuplicate = candle.events.some(
        e => e.type === event.type && e.label === event.label
      );
      if (hasDuplicate) {
        return;
      }
    }

    candle.events.push(event);
    if (candle.events.length > 5) {
      candle.events.shift();
    }
  };

  function computeSweepQuality(data: {
    sweepPWH?: boolean;
    sweepPWL?: boolean;
    sweepPDH?: boolean;
    sweepPDL?: boolean;
    sweepPSH?: boolean;
    sweepPSL?: boolean;
    sweepPHH?: boolean;
    sweepPHL?: boolean;
    sweepEQH?: boolean;
    sweepEQL?: boolean;
    doubleTopBottom?: boolean;
    rejectionStrength: "strong" | "medium" | "weak";
  }): { score: number; layers: number } {
    let score = 0;
    let layers = 0;

    if (data.sweepPWH || data.sweepPWL) { score += 35; layers++; }
    if (data.sweepPDH || data.sweepPDL) { score += 25; layers++; }
    if (data.sweepPSH || data.sweepPSL) { score += 15; layers++; }
    if (data.sweepPHH || data.sweepPHL) { score += 10; layers++; }
    if (data.sweepEQH || data.sweepEQL || data.doubleTopBottom) { score += 10; layers++; }

    if (data.rejectionStrength === "strong") score += 15;
    else if (data.rejectionStrength === "medium") score += 8;

    return {
      score: Math.min(100, score),
      layers
    };
  }

  function classifyQuality(score: number, layers: number): "ELITE" | "HIGH" | "MEDIUM" | "LOW" {
    if (score >= 80 && layers >= 2) return "ELITE";
    if (score >= 60) return "HIGH";
    if (score >= 35) return "MEDIUM";
    return "LOW";
  }

  function getRetracement(price: number, high: number, low: number): "BULLISH_RETRACE_ZONE" | "BEARISH_RETRACE_ZONE" | "EQUILIBRIUM" {
    const mid = (high + low) / 2;

    if (price > mid) return "BULLISH_RETRACE_ZONE";
    if (price < mid) return "BEARISH_RETRACE_ZONE";

    return "EQUILIBRIUM";
  }

  function computeAssetTelemetry(data: any): {
    sweepAudit: string;
    sweepQuality: string;
    retracementStatus: string;
    violations: string;
  } {
    const history = data.candlesHistory || [];
    const candleToTest = data.candle;
    const candleHigh = candleToTest?.high ?? 0;
    const candleLow = candleToTest?.low ?? 0;
    const candleClose = candleToTest?.close ?? 0;
    const candleOpen = candleToTest?.open ?? 0;

    // We compute the levels that existed BEFORE the previous hour candle (the last closed H1 bar)
    const completedBeforePrev = history.slice(0, -1);
    const prevCandle = history[history.length - 1];

    // 1. Weekly levels (PWH, PWL) before previous candle
    let pwh = 999999999;
    let pwl = -999999999;
    const weeks = parseWeeklyCandles(completedBeforePrev);
    if (weeks.length >= 2) {
      const currentWeekStr = weeks[weeks.length - 1].weekStr;
      const prevWeek = weeks.slice().reverse().find(w => w.weekStr !== currentWeekStr);
      if (prevWeek) {
        pwh = prevWeek.high;
        pwl = prevWeek.low;
      }
    } else if (weeks.length === 1) {
      pwh = weeks[0].high;
      pwl = weeks[0].low;
    }

    // 2. Daily levels (PDH, PDL) before previous candle
    let pdh = 999999999;
    let pdl = -999999999;
    const days = parseDailyCandles(completedBeforePrev);
    if (days.length >= 2) {
      const currentDayStr = days[days.length - 1].dayStr;
      const prevDay = days.slice().reverse().find(d => d.dayStr !== currentDayStr);
      if (prevDay) {
        pdh = prevDay.high;
        pdl = prevDay.low;
      }
    } else if (days.length === 1) {
      pdh = days[0].high;
      pdl = days[0].low;
    }

    // 3. H4 structure levels (PSH, PSL) before previous candle
    let psh = 999999999;
    let psl = -999999999;
    const h4s = parseH4Candles(completedBeforePrev);
    if (h4s.length >= 1) {
      const prevH4 = h4s[h4s.length - 1];
      psh = prevH4.high;
      psl = prevH4.low;
    }

    // 4. H1/Hourly levels (PHH, PHL) before previous candle
    let phh = 999999999;
    let phl = -999999999;
    if (completedBeforePrev.length > 0) {
      const prevH1 = completedBeforePrev[completedBeforePrev.length - 1];
      phh = prevH1.high;
      phl = prevH1.low;
    }

    // 5. EQH / EQL Double Tops & Bottoms Micro Liquidity Detection
    const atr14 = data.atr14 || calculateATR(history, 14) || 10;
    let eqhLevel: number | null = null;
    let eqlLevel: number | null = null;
    if (completedBeforePrev.length >= 3) {
      const swingHighs: number[] = [];
      const swingLows: number[] = [];
      for (let j = 1; j < completedBeforePrev.length - 1; j++) {
        const prev = completedBeforePrev[j - 1];
        const curr = completedBeforePrev[j];
        const next = completedBeforePrev[j + 1];
        if (curr.high > prev.high && curr.high > next.high) {
          swingHighs.push(curr.high);
        }
        if (curr.low < prev.low && curr.low < next.low) {
          swingLows.push(curr.low);
        }
      }

      let foundEqh = false;
      for (let a = 0; a < swingHighs.length; a++) {
        for (let b = a + 1; b < swingHighs.length; b++) {
          const diff = Math.abs(swingHighs[a] - swingHighs[b]);
          const maxDiff = atr14 * 0.10;
          if (diff <= maxDiff) {
            eqhLevel = Math.max(swingHighs[a], swingHighs[b]);
            foundEqh = true;
            break;
          }
        }
        if (foundEqh) break;
      }

      let foundEql = false;
      for (let a = 0; a < swingLows.length; a++) {
        for (let b = a + 1; b < swingLows.length; b++) {
          const diff = Math.abs(swingLows[a] - swingLows[b]);
          const maxDiff = atr14 * 0.10;
          if (diff <= maxDiff) {
            eqlLevel = Math.min(swingLows[a], swingLows[b]);
            foundEql = true;
            break;
          }
        }
        if (foundEql) break;
      }
    }

    let sweepPWH = false;
    let sweepPWL = false;
    let sweepPDH = false;
    let sweepPDL = false;
    let sweepPSH = false;
    let sweepPSL = false;
    let sweepPHH = false;
    let sweepPHL = false;
    let sweepEQH = false;
    let sweepEQL = false;

    if (prevCandle) {
      const prev_high = prevCandle.high;
      const prev_low = prevCandle.low;
      const prev_close = prevCandle.close;

      const delta = atr14 * 0.10; // minimum penetration
      sweepPWH = pwh !== 999999999 && prev_high > pwh && prev_close <= pwh;
      sweepPWL = pwl !== -999999999 && prev_low < pwl && prev_close >= pwl;
      sweepPDH = pdh !== 999999999 && prev_high > pdh && prev_close <= pdh;
      sweepPDL = pdl !== -999999999 && prev_low < pdl && prev_close >= pdl;
      sweepPSH = psh !== 999999999 && prev_high > psh && prev_close <= psh;
      sweepPSL = psl !== -999999999 && prev_low < psl && prev_close >= psl;
      sweepPHH = phh !== 999999999 && prev_high > phh && prev_close <= phh;
      sweepPHL = phl !== -999999999 && prev_low < phl && prev_close >= phl;
      if (eqhLevel !== null) {
        sweepEQH = prev_high > eqhLevel && prev_close <= eqhLevel;
      }
      if (eqlLevel !== null) {
        sweepEQL = prev_low < eqlLevel && prev_close >= eqlLevel;
      }
    }

    const hasAnySweep = (data as any).previousCandleWasSwept || 
                        sweepPWH || sweepPWL || 
                        sweepPDH || sweepPDL || 
                        sweepPSH || sweepPSL || 
                        sweepPHH || sweepPHL || 
                        sweepEQH || sweepEQL;

    const sweepAudit = hasAnySweep ? "YES" : "NO";

    // 3. Sweep Quality Grading (no numerical values)
    let sweepQuality = "LOW";
    if (prevCandle) {
      // High/Low of the last 300 minutes before the previous candle
      let h300_high = -999999999;
      let h300_low = 999999999;
      if (completedBeforePrev.length > 0) {
        const last5 = completedBeforePrev.slice(-5);
        h300_high = Math.max(...last5.map(c => c.high));
        h300_low = Math.min(...last5.map(c => c.low));
      }

      const sweepsH1High = phh !== 999999999 && prevCandle.high > phh && prevCandle.close <= phh;
      const sweeps300High = h300_high !== -999999999 && prevCandle.high > h300_high && prevCandle.close <= h300_high;
      const sweepsDayHigh = pdh !== 999999999 && prevCandle.high > pdh && prevCandle.close <= pdh;
      const sweepsWeekHigh = pwh !== 999999999 && prevCandle.high > pwh && prevCandle.close <= pwh;

      const sweepsH1Low = phl !== -999999999 && prevCandle.low < phl && prevCandle.close >= phl;
      const sweeps300Low = h300_low !== 999999999 && prevCandle.low < h300_low && prevCandle.close >= h300_low;
      const sweepsDayLow = pdl !== -999999999 && prevCandle.low < pdl && prevCandle.close >= pdl;
      const sweepsWeekLow = pwl !== -999999999 && prevCandle.low < pwl && prevCandle.close >= pwl;

      let scoredQuality = "LOW";

      const determineQuality = (h1: boolean, m300: boolean, day: boolean, week: boolean) => {
        if (!h1) return null;
        if (m300 && day) return "ELITE";
        if (m300 && week) return "ELITE";
        if (day && week) return "ELITE";
        if (day) return "HIGH";
        if (week) return "HIGH";
        if (m300) return "MEDIUM";
        return "LOW";
      };

      const highQual = determineQuality(sweepsH1High, sweeps300High, sweepsDayHigh, sweepsWeekHigh);
      const lowQual = determineQuality(sweepsH1Low, sweeps300Low, sweepsDayLow, sweepsWeekLow);

      if (highQual === "ELITE" || lowQual === "ELITE") {
        scoredQuality = "ELITE";
      } else if (highQual === "HIGH" || lowQual === "HIGH") {
        scoredQuality = "HIGH";
      } else if (highQual === "MEDIUM" || lowQual === "MEDIUM") {
        scoredQuality = "MEDIUM";
      } else if (highQual === "LOW" || lowQual === "LOW") {
        scoredQuality = "LOW";
      } else {
        // Fallback for seed mock data / explicit sets
        if ((data as any).previousCandleSweepQuality) {
          const q = String((data as any).previousCandleSweepQuality).toUpperCase();
          if (["ELITE", "HIGH", "MEDIUM", "LOW"].includes(q)) {
            scoredQuality = q;
          }
        } else if ((data as any).sweepQuality) {
          const q = String((data as any).sweepQuality).toUpperCase();
          if (["ELITE", "HIGH", "MEDIUM", "LOW"].includes(q)) {
            scoredQuality = q;
          }
        }
      }
      sweepQuality = scoredQuality;
    }

    // 4. Retracement Status with 0.70 Hit Threshold
    let retracementStatus = "None";
    if (hasAnySweep && prevCandle) {
      const isBearish = (data as any).previousCandleSweepType?.includes("Bearish") || sweepPWH || sweepPDH || sweepPSH || sweepPHH || sweepEQH;
      const prev_high = prevCandle.high;
      const prev_low = prevCandle.low;
      const range = prev_high - prev_low;

      let oteLevel = 0;
      if (isBearish) {
        oteLevel = prev_low + (range * 0.70);
      } else {
        oteLevel = prev_high - (range * 0.70);
      }

      const hasOteEvent = data.candle.events.some((e: any) => e.type === 'OTE') || (data.currentSetup?.mitigated);
      const isOteHit = isBearish ? (candleHigh >= oteLevel) : (candleLow <= oteLevel);

      if (hasOteEvent || isOteHit) {
        retracementStatus = "OTE Mitigated";
      } else {
        retracementStatus = "Pending";
      }
    }

    // 5. Core Violation tracking (only VALID / VIOLATED)
    let violations = "VALID";
    if (hasAnySweep && prevCandle) {
      const isBearish = (data as any).previousCandleSweepType?.includes("Bearish") || sweepPWH || sweepPDH || sweepPSH || sweepPHH || sweepEQH;
      const prev_high = prevCandle.high;
      const prev_low = prevCandle.low;

      const isViolated = isBearish ? (candleHigh > prev_high) : (candleLow < prev_low);
      const hasInvalidEvent = data.candle.events.some((e: any) => e.type === 'INVALID') || 
                              (data as any).manuallyInvalidated || 
                              (data.currentSetup?.violated);

      if (isViolated || hasInvalidEvent) {
        violations = "VIOLATED";
      } else {
        violations = "VALID";
      }
    } else {
      violations = "VALID";
    }

    return {
      sweepAudit,
      sweepQuality,
      retracementStatus,
      violations
    };
  }

  const recalculateSymbolMetrics = (symbol: string, history: any[]) => {
    const data = symbolsRef.current[symbol];
    if (!data) return;

    const len = history.length;
    if (len === 0) {
      (data as any).activePools = [];
      (data as any).atr14 = 0;
      (data as any).atr50 = 0;
      (data as any).expansionRatio = 1.0;
      (data as any).regime = 'NEUTRAL';
      (data as any).marketState = 'BALANCE';
      (data as any).nearestPoolName = 'PDH/PDL';
      (data as any).sweep_cluster_score = 0;
      (data as any).sweep_cluster_class = 'WEAK_CLUSTER';
      (data as any).sweep_confirmations = 0;
      return;
    }

    // 1. Calculate ATR 14 and ATR 50
    const atr14 = calculateATR(history, 14);
    const atr50 = calculateATR(history, 50);
    (data as any).atr14 = atr14;
    (data as any).atr50 = atr50;

    // 2. Market State Engine
    let marketState = MarketState.BALANCE;
    const last24 = history.slice(-24);
    if (last24.length > 0) {
      const rangeHigh = Math.max(...last24.map(c => c.high));
      const rangeLow = Math.min(...last24.map(c => c.low));
      const rangeSize = rangeHigh - rangeLow;

      // Acceptance Rules:
      // Persistent closes means the last N closes are above/below the balance area (top 25% zone or bottom 25% zone)
      const checkLen = Math.min(3, last24.length);
      const checkCandles = last24.slice(-checkLen);

      const allAbove = rangeSize > 0 && checkCandles.every(c => {
        const pos = (c.close - rangeLow) / rangeSize;
        return pos > 0.75;
      });

      const allBelow = rangeSize > 0 && checkCandles.every(c => {
        const pos = (c.close - rangeLow) / rangeSize;
        return pos < 0.25;
      });

      if (allAbove) {
        marketState = MarketState.IMBALANCE_UP;
      } else if (allBelow) {
        marketState = MarketState.IMBALANCE_DOWN;
      } else {
        marketState = MarketState.BALANCE;
      }
    }
    (data as any).marketState = MarketState[marketState];

    // 4. Generate & refresh active liquidity pools list
    const currentPools = getValidPools(history, len);
    (data as any).activePools = currentPools;

    // Nearest Pool Name discovery
    const lastClose = history[len - 1].close;
    if (currentPools.length > 0) {
      let bestPool = currentPools[0];
      let minDist = Math.abs(currentPools[0].price - lastClose);
      currentPools.forEach(p => {
        const dist = Math.abs(p.price - lastClose);
        if (dist < minDist) {
          minDist = dist;
          bestPool = p;
        }
      });
      (data as any).nearestPoolName = LiquidityPoolType[bestPool.type as any] || bestPool.type;
    } else {
      (data as any).nearestPoolName = 'PDH/PDL';
    }
  };

  const scanSweepHistory = (symbol: string, history: any[]) => {
    const data = symbolsRef.current[symbol];
    if (!data) return;

    const len = history.length;
    if (len === 0) return;

    const i = len - 1;
    const candleToTest = history[i];
    const atr14 = (data as any).atr14 || 10;
    const decimals = ASSET_METADATA[symbol].decimals;

    // Retrieve active liquidity pools generated PRIOR to this candle (up to index i)
    const preExistingPools = getValidPools(history, i);

    // Prepare multi-timeframe level context for the Sweep Cluster Engine on this candlelight
    const completed = history.slice(0, i);

    // 1. Weekly levels (PWH, PWL)
    let pwh = 999999999;
    let pwl = -999999999;
    const weeks = parseWeeklyCandles(completed);
    if (weeks.length >= 2) {
      const currentWeekStr = weeks[weeks.length - 1].weekStr;
      const prevWeek = weeks.slice().reverse().find(w => w.weekStr !== currentWeekStr);
      if (prevWeek) {
        pwh = prevWeek.high;
        pwl = prevWeek.low;
      }
    } else if (weeks.length === 1) {
      pwh = weeks[0].high;
      pwl = weeks[0].low;
    }

    // 2. Daily levels (PDH, PDL)
    let pdh = 999999999;
    let pdl = -999999999;
    const days = parseDailyCandles(completed);
    if (days.length >= 2) {
      const currentDayStr = days[days.length - 1].dayStr;
      const prevDay = days.slice().reverse().find(d => d.dayStr !== currentDayStr);
      if (prevDay) {
        pdh = prevDay.high;
        pdl = prevDay.low;
      }
    } else if (days.length === 1) {
      pdh = days[0].high;
      pdl = days[0].low;
    }

    // 3. H4 structure levels (PSH, PSL)
    let psh = 999999999;
    let psl = -999999999;
    const h4s = parseH4Candles(completed);
    if (h4s.length >= 1) {
      const prevH4 = h4s[h4s.length - 1];
      psh = prevH4.high;
      psl = prevH4.low;
    }

    // 4. H1/Hourly levels (PHH, PHL)
    let phh = 999999999;
    let phl = -999999999;
    if (i > 0) {
      const prevH1 = history[i - 1];
      phh = prevH1.high;
      phl = prevH1.low;
    }

    // 5. EQH / EQL Double Tops & Bottoms Micro Liquidity Detection
    let eqhSweep = false;
    let eqlSweep = false;
    const swingHighs: number[] = [];
    const swingLows: number[] = [];
    for (let j = 1; j < completed.length - 1; j++) {
      const prev = completed[j - 1];
      const curr = completed[j];
      const next = completed[j + 1];
      if (curr.high > prev.high && curr.high > next.high) {
        swingHighs.push(curr.high);
      }
      if (curr.low < prev.low && curr.low < next.low) {
        swingLows.push(curr.low);
      }
    }

    let eqhLevel: number | null = null;
    let foundEqh = false;
    for (let a = 0; a < swingHighs.length; a++) {
      for (let b = a + 1; b < swingHighs.length; b++) {
        const diff = Math.abs(swingHighs[a] - swingHighs[b]);
        const maxDiff = atr14 * 0.10;
        if (diff <= maxDiff) {
          eqhLevel = Math.max(swingHighs[a], swingHighs[b]);
          foundEqh = true;
          break;
        }
      }
      if (foundEqh) break;
    }

    let eqlLevel: number | null = null;
    let foundEql = false;
    for (let a = 0; a < swingLows.length; a++) {
      for (let b = a + 1; b < swingLows.length; b++) {
        const diff = Math.abs(swingLows[a] - swingLows[b]);
        const maxDiff = atr14 * 0.10;
        if (diff <= maxDiff) {
          eqlLevel = Math.min(swingLows[a], swingLows[b]);
          foundEql = true;
          break;
        }
      }
      if (foundEql) break;
    }

    if (eqhLevel !== null) {
      eqhSweep = candleToTest.high > eqhLevel && candleToTest.low < eqhLevel;
    }
    if (eqlLevel !== null) {
      eqlSweep = candleToTest.low < eqlLevel && candleToTest.high > eqlLevel;
    }

    let bestBearishSweep: any = null;
    let bestBullishSweep: any = null;

    preExistingPools.forEach(pool => {
      // Rule: Tier 3 (internal candle closes) never generate alerts or sweeps
      if (pool.tier === 3) return;

      // Duplicate suppression lock check
      const lockSet = (data as any).lockedPoolIds || new Set<string>();
      const poolId = `${LiquidityPoolType[pool.type as any] || pool.type}-${pool.price.toFixed(decimals)}`;
      if (lockSet.has(poolId)) return;

      const candleHigh = candleToTest.high;
      const candleLow = candleToTest.low;
      const candleClose = candleToTest.close;

      // 1. Bearish Sweep
      if (candleHigh > pool.price && candleClose <= pool.price) {
        const penetrationDist = candleHigh - pool.price;
        const minPenetration = atr14 * 0.10;
        
        const totalRange = candleHigh - candleToTest.low;
        const upperTail = candleHigh - Math.max(candleToTest.open, candleClose);
        const rejectionStrength = totalRange > 0 ? upperTail / totalRange : 0;

        if (penetrationDist >= minPenetration && rejectionStrength >= 0.50) {
          const displacementOk = Math.abs(candleClose - candleToTest.open) > 0.25 * atr14;
          if (displacementOk) {
            const rejectionStrVal = rejectionStrength >= 0.70 ? "strong" : (rejectionStrength >= 0.50 ? "medium" : "weak");

            // Build sweep properties for this candidate check
            const sweepQual = computeSweepQuality({
              sweepPWH: pwh !== 999999999 && candleHigh > pwh && candleClose < pwh,
              sweepPWL: false,
              sweepPDH: pdh !== 999999999 && candleHigh > pdh && candleClose < pdh,
              sweepPDL: false,
              sweepPSH: psh !== 999999999 && candleHigh > psh && candleClose < psh,
              sweepPSL: false,
              sweepPHH: phh !== 999999999 && candleHigh > phh && candleClose < phh,
              sweepPHL: false,
              sweepEQH: eqhSweep,
              sweepEQL: false,
              doubleTopBottom: eqhSweep,
              rejectionStrength: rejectionStrVal
            });

            const finalQuality = classifyQuality(sweepQual.score, sweepQual.layers);

            if (!bestBearishSweep || sweepQual.score > bestBearishSweep.score) {
              bestBearishSweep = {
                pool,
                poolId,
                score: sweepQual.score,
                quality: finalQuality,
                rejectionStrength,
                penetrationDist,
                isBearish: true,
                clusterScore: sweepQual.score,
                clusterClass: finalQuality,
                clusterConfirmations: sweepQual.layers
              };
            }
          }
        }
      }

      // 2. Bullish Sweep
      if (candleLow < pool.price && candleClose >= pool.price) {
        const penetrationDist = pool.price - candleLow;
        const minPenetration = atr14 * 0.10;

        const totalRange = candleToTest.high - candleLow;
        const lowerTail = Math.min(candleToTest.open, candleClose) - candleLow;
        const rejectionStrength = totalRange > 0 ? lowerTail / totalRange : 0;

        if (penetrationDist >= minPenetration && rejectionStrength >= 0.50) {
          const displacementOk = Math.abs(candleClose - candleToTest.open) > 0.25 * atr14;
          if (displacementOk) {
            const rejectionStrVal = rejectionStrength >= 0.70 ? "strong" : (rejectionStrength >= 0.50 ? "medium" : "weak");

            const sweepQual = computeSweepQuality({
              sweepPWH: false,
              sweepPWL: pwl !== -999999999 && candleLow < pwl && candleClose > pwl,
              sweepPDH: false,
              sweepPDL: pdl !== -999999999 && candleLow < pdl && candleClose > pdl,
              sweepPSH: false,
              sweepPSL: psl !== -999999999 && candleLow < psl && candleClose > psl,
              sweepPHH: false,
              sweepPHL: phl !== -999999999 && candleLow < phl && candleClose > phl,
              sweepEQH: false,
              sweepEQL: eqlSweep,
              doubleTopBottom: eqlSweep,
              rejectionStrength: rejectionStrVal
            });

            const finalQuality = classifyQuality(sweepQual.score, sweepQual.layers);

            if (!bestBullishSweep || sweepQual.score > bestBullishSweep.score) {
              bestBullishSweep = {
                pool,
                poolId,
                score: sweepQual.score,
                quality: finalQuality,
                rejectionStrength,
                penetrationDist,
                isBearish: false,
                clusterScore: sweepQual.score,
                clusterClass: finalQuality,
                clusterConfirmations: sweepQual.layers
              };
            }
          }
        }
      }
    });

    let supreme: any = null;
    if (bestBearishSweep && bestBullishSweep) {
      supreme = bestBearishSweep.score >= bestBullishSweep.score ? bestBearishSweep : bestBullishSweep;
    } else {
      supreme = bestBearishSweep || bestBullishSweep;
    }

    if (supreme) {
      const { 
        pool, 
        poolId, 
        score, 
        quality, 
        rejectionStrength, 
        penetrationDist, 
        isBearish, 
        clusterScore, 
        clusterClass, 
        clusterConfirmations 
      } = supreme;

      const lockSet = (data as any).lockedPoolIds || new Set<string>();
      lockSet.add(poolId);
      (data as any).lockedPoolIds = lockSet;

      (data as any).sweepQuality = quality;

      if (score >= 70) {
        (data as any).previousCandleWasSwept = true;
        (data as any).previousCandleSweepType = isBearish ? 'Bearish Sweep' : 'Bullish Sweep';

        // Assign telemetry output variables
        (data as any).sweep_cluster_score = clusterScore;
        (data as any).sweep_cluster_class = clusterClass;
        (data as any).sweep_confirmations = clusterConfirmations;

        const range = candleToTest.high - candleToTest.low;
        let oteLevel = 0;
        if (isBearish) {
          oteLevel = candleToTest.low + (range * 0.70);
        } else {
          oteLevel = candleToTest.high - (range * 0.70);
        }

        (data as any).currentSetup = {
          sweepType: isBearish ? 'Bearish Sweep' : 'Bullish Sweep',
          poolType: LiquidityPoolType[pool.type as any] || pool.type,
          oteLevel,
          sweepCandleIdx: i,
          sweepCandleEpoch: candleToTest.epoch,
          sweepSessionId: (data as any).sessionId,
          mitigated: false,
          violated: false,
          timestamp: Date.now()
        };

        addMarketEvent(data.candle, {
          id: `${symbol}-${data.sessionId}-sweep-${Date.now()}`,
          type: 'SWEEP',
          label: isBearish ? 'Bearish Lift' : 'Bullish Lift',
          timestamp: Date.now(),
          details: `Verified high-reliability sweep of pool ${LiquidityPoolType[pool.type as any] || pool.type} at ${pool.price.toFixed(decimals)}. Score: ${score.toFixed(1)}, Rejection: ${rejectionStrength.toFixed(2)}, Penetration: ${penetrationDist.toFixed(decimals)}, Quality: ${quality}, Cluster Score: ${clusterScore} (${clusterClass})`
        });
      } else {
        (data as any).previousCandleWasSwept = false;
        (data as any).previousCandleSweepType = null;
        (data as any).currentSetup = null;
        (data as any).sweep_cluster_score = 0;
        (data as any).sweep_cluster_class = 'WEAK_CLUSTER';
        (data as any).sweep_confirmations = 0;
      }
    } else {
      (data as any).previousCandleWasSwept = false;
      (data as any).previousCandleSweepType = null;
      (data as any).currentSetup = null;
      (data as any).sweep_cluster_score = 0;
      (data as any).sweep_cluster_class = 'WEAK_CLUSTER';
      (data as any).sweep_confirmations = 0;
    }

    // UNLOCK POLICY
    const activePoolKeys = new Set(preExistingPools.map(p => `${LiquidityPoolType[p.type as any] || p.type}-${p.price.toFixed(decimals)}`));
    const currentLockSet = (data as any).lockedPoolIds || new Set<string>();
    const nextLockSet = new Set<string>();
    currentLockSet.forEach((id: string) => {
      if (activePoolKeys.has(id)) {
        nextLockSet.add(id);
      }
    });
    (data as any).lockedPoolIds = nextLockSet;
  };

  // 1. Setup & initializes empty default models on launch to prevent flashes
  useEffect(() => {
    const initialSymbols: Record<string, SymbolData> = {};
    const currentMs = Date.now();
    const initialSessionId = Math.floor(currentMs / 3600000);

    SYMBOLS_LIST.forEach((symbol, index) => {
      let mockPrevious: any = null;
      let mockPrevWasSwept = false;
      let mockPrevSweepType: string | null = null;

      // Seed mock values to demonstrate instant sequential OTE tracking on select assets on boot
      if (symbol === "R_10") {
        mockPrevious = {
          open: 13350.0,
          high: 13390.0,
          low: 13240.0,
          close: 13345.0,
          sessionId: initialSessionId - 1
        };
        mockPrevWasSwept = true;
        mockPrevSweepType = 'Bearish Sweep';
      } else if (symbol === "R_25") {
        mockPrevious = {
          open: 4420.0,
          high: 4485.0,
          low: 4410.0,
          close: 4450.0,
          sessionId: initialSessionId - 1
        };
        mockPrevWasSwept = true;
        mockPrevSweepType = 'Bullish Sweep';
      }

      initialSymbols[symbol] = {
        symbol,
        displayName: ASSET_METADATA[symbol].displayName,
        sessionId: initialSessionId,
        candle: {
          open: 0,
          high: 0,
          low: 0,
          close: 0,
          ticks: [],
          events: []
        },
        previousCandle: mockPrevious,
        lastUpdateTime: currentMs,
        tickCount: 0
      };
      
      // Extend standard symbol model with our custom trackers
      (initialSymbols[symbol] as any).previousCandleWasSwept = mockPrevWasSwept;
      (initialSymbols[symbol] as any).previousCandleSweepType = mockPrevSweepType;
      (initialSymbols[symbol] as any).candlesHistory = [];
      (initialSymbols[symbol] as any).activePools = [];
      (initialSymbols[symbol] as any).atr14 = 0;
      (initialSymbols[symbol] as any).atr50 = 0;
      (initialSymbols[symbol] as any).expansionRatio = 1.0;
      (initialSymbols[symbol] as any).regime = 'NEUTRAL';
      (initialSymbols[symbol] as any).marketState = 'BALANCE';
      (initialSymbols[symbol] as any).lockedPoolIds = new Set<string>();
      (initialSymbols[symbol] as any).nearestPoolName = 'PDH/PDL';
      (initialSymbols[symbol] as any).sweepQuality = 'LOW';
      (initialSymbols[symbol] as any).currentSetup = null;
      (initialSymbols[symbol] as any).sweep_cluster_score = 0;
      (initialSymbols[symbol] as any).sweep_cluster_class = 'WEAK_CLUSTER';
      (initialSymbols[symbol] as any).sweep_confirmations = 0;
    });

    symbolsRef.current = initialSymbols;
    setSymbolsState(initialSymbols);
  }, []);

  // 2. Synchronize alerts mute state toggle to use inside the high speed ticker thread
  const toggleAlerts = () => {
    setAlertsEnabled((prev) => {
      const next = !prev;
      alertsEnabledRef.current = next;
      if (next) {
        setTimeout(() => playMiniAlertSound(), 50);
      }
      return next;
    });
  };

  // Manual Invalidation Handler (Removes from M5 Watchlist and forces current-hour skip)
  const handleManualInvalidation = (symbol: string) => {
    const data = symbolsRef.current[symbol];
    if (data) {
      (data as any).manuallyInvalidated = true;
      (data as any).manuallyValidated = false;
      addMarketEvent(data.candle, {
        id: `${symbol}-${data.sessionId}-manual-invalid-${Date.now()}`,
        type: 'INVALID',
        label: 'Invalid Structure',
        timestamp: Date.now(),
        details: 'Setup manually invalidated inside M5 Priority Watchlist.'
      });
      playAlert3();
      invalidateAssetPersistent(symbol, data.sessionId);
    }
    
    // Remove from M5 Watchlist ("database" reference)
    watchlistRef.current = watchlistRef.current.filter((item) => item.symbol !== symbol);
    setWatchlistState([...watchlistRef.current]);
    setSymbolsState({ ...symbolsRef.current });
    
    if (expandedSymbol === symbol) {
      setExpandedSymbol(null);
    }
  };

  // Manual Validation Handler (Affirms the setup validity, updates state)
  const handleManualValidation = (symbol: string) => {
    const data = symbolsRef.current[symbol];
    if (data) {
      (data as any).manuallyValidated = true;
      (data as any).manuallyInvalidated = false;
    }
    setSymbolsState({ ...symbolsRef.current });
  };

  // 3. Low Latency RAF (requestAnimationFrame) loop to manage throttled UI updates (10 FPS limit)
  useEffect(() => {
    let animationFrameId: number;
    let lastFlushTime = 0;
    const FLUSH_INTERVAL_MS = 100; // Cap visual rendering speed precisely to 10 FPS

    const loop = () => {
      const now = Date.now();
      if (now - lastFlushTime >= FLUSH_INTERVAL_MS) {
        const pendingTicks = [...tickBufferRef.current];
        tickBufferRef.current = [];

        let stateChanged = false;

        if (pendingTicks.length > 0) {
          stateChanged = true;

          pendingTicks.forEach((tick) => {
            const { symbol, quote, timeMs } = tick;
            const data = symbolsRef.current[symbol];
            if (!data) return;

            const decimals = ASSET_METADATA[symbol].decimals;
            const sessionId = Math.floor(timeMs / 3600000);

            if (isAssetPersistentlyInvalidated(symbol, sessionId)) {
              (data as any).manuallyInvalidated = true;
              (data as any).manuallyValidated = false;
            }

            // CASE A: Uninitialized candle (First tick arrival)
            if (data.candle.open === 0) {
              data.sessionId = sessionId;
              data.candle.open = quote;
              data.candle.high = quote;
              data.candle.low = quote;
              data.candle.close = quote;
              data.candle.ticks = [{ quote, timeMs }];
              
              addMarketEvent(data.candle, {
                id: `${symbol}-${sessionId}-open`,
                type: 'OPEN',
                label: 'Hour Open',
                timestamp: timeMs,
                details: `H1 session initialized at price ${quote.toFixed(decimals)}`
              });
              
              data.tickCount = 1;
              data.lastUpdateTime = timeMs;
            }
            // CASE B: Session Hour Boundary Reset
            else if (data.sessionId !== sessionId) {
              const h1High = data.candle.high;
              const h1Low = data.candle.low;
              const h1Open = data.candle.open;
              const h1Close = data.candle.close;

              // Store completed candle
              const completedCandle = {
                epoch: Math.floor(data.lastUpdateTime / 1000) - 3600,
                open: h1Open,
                high: h1High,
                low: h1Low,
                close: h1Close
              };

              let history = (data as any).candlesHistory || [];
              history.push(completedCandle);
              if (history.length > 2000) history.shift();

              // Compute and run our refactored high reliability Sweep engine!
              recalculateSymbolMetrics(symbol, history);
              scanSweepHistory(symbol, history);

              // Initialize fresh new candle session (resets open price)
              data.sessionId = sessionId;
              (data as any).manuallyInvalidated = false;
              (data as any).manuallyValidated = false;
              data.candle = {
                open: quote,
                high: quote,
                low: quote,
                close: quote,
                ticks: [{ quote, timeMs }],
                events: []
              };

              // Immediately set hour open event log
              addMarketEvent(data.candle, {
                id: `${symbol}-${sessionId}-open`,
                type: 'OPEN',
                label: 'Hour Open',
                timestamp: timeMs,
                details: `Session reset. H1 candle started at ${quote.toFixed(decimals)}. Previous hour swept? ${(data as any).previousCandleWasSwept ? 'YES' : 'NO'}`
              });

              data.tickCount = 1;
              data.lastUpdateTime = timeMs;

              // Clear matching old session records from watchlist to prevent clutter
              watchlistRef.current = watchlistRef.current.filter(
                (item) => item.symbol !== symbol || item.sessionId === sessionId
              );
              stateChanged = true;
            }
            // CASE C: Active ongoing tick updates
            else {
              data.tickCount += 1;
              data.lastUpdateTime = timeMs;
              data.candle.close = quote;
              data.candle.ticks.push({ quote, timeMs });

              // Buffer prune: auto remove ticks older than 60 minutes
              const oneHourAgo = timeMs - 60 * 60 * 1000;
              data.candle.ticks = data.candle.ticks.filter((t) => t.timeMs >= oneHourAgo);

              // Update candle structures
              if (quote > data.candle.high) {
                data.candle.high = quote;
              }
              if (quote < data.candle.low) {
                data.candle.low = quote;
              }

              // ICT Structure Tag Evaluator representing session milestones
              const currentSetup = (data as any).currentSetup;
              if (currentSetup && !currentSetup.mitigated && !currentSetup.violated) {
                const isBearish = currentSetup.sweepType === 'Bearish Sweep';
                const ote = currentSetup.oteLevel;
                const history = (data as any).candlesHistory || [];
                const sweepCandle = history.length > 0 ? history[currentSetup.sweepCandleIdx] : null;

                const hasOte = data.candle.events.some(e => e.type === 'OTE');
                const hasInvalid = data.candle.events.some(e => e.type === 'INVALID') || (data as any).manuallyInvalidated;

                // 1. Extreme Point violation / setup invalidation check
                if (!hasInvalid && sweepCandle) {
                  const isViolated = isBearish ? quote > sweepCandle.high : quote < sweepCandle.low;
                  if (isViolated) {
                    currentSetup.violated = true;
                    currentSetup.violationTimestamp = timeMs;
                    
                    addMarketEvent(data.candle, {
                      id: `${symbol}-${sessionId}-invalid-${timeMs}`,
                      type: 'INVALID',
                      label: 'Invalid Structure',
                      timestamp: timeMs,
                      details: `Rejected fakeout sweep. Extreme violated at price ${quote.toFixed(decimals)} (Sweeping boundary ${isBearish ? sweepCandle.high.toFixed(decimals) : sweepCandle.low.toFixed(decimals)} broken)`
                    });
                    const beforeLen = watchlistRef.current.length;
                    watchlistRef.current = watchlistRef.current.filter(item => item.symbol !== symbol);
                    if (watchlistRef.current.length !== beforeLen) {
                      stateChanged = true;
                      playAlert3();
                    } else {
                      playMiniAlertSound();
                    }
                  }
                }

                // 2. OTE Retracement Mitigation evaluation (Enforcing Sweep Candle != Mitigation Candle)
                if (!currentSetup.violated && !hasOte && !hasInvalid && data.sessionId !== currentSetup.sweepSessionId) {
                  const isMitigated = isBearish ? quote >= ote : quote <= ote;
                  if (isMitigated) {
                    currentSetup.mitigated = true;
                    currentSetup.mitigatedPrice = quote;
                    currentSetup.mitigationTimestamp = timeMs;

                    addMarketEvent(data.candle, {
                      id: `${symbol}-${sessionId}-ote-${timeMs}`,
                      type: 'OTE',
                      label: 'O.T.E Mitigated',
                      timestamp: timeMs,
                      details: `Trigger level ${ote.toFixed(decimals)} hit at price ${quote.toFixed(decimals)} (Retraced 70% of sweeping H1)`
                    });

                    // Add to Priority Watchlist if not already active in current session and not manually invalidated
                    const watchExists = watchlistRef.current.some(
                      item => item.symbol === symbol && item.sessionId === sessionId
                    );
                    if (!watchExists && !(data as any).manuallyInvalidated) {
                      watchlistRef.current.push({
                        symbol,
                        displayName: data.displayName,
                        triggeredAtMs: timeMs,
                        oteLevel: ote,
                        mitigatedPrice: quote,
                        sessionId: sessionId
                      });
                      playAlert2();
                      stateChanged = true;
                    }
                  }
                }
              }

              // Normal regular latest price telemetry logger update
              addMarketEvent(data.candle, {
                id: `${symbol}-${sessionId}-update`,
                type: 'UPDATE',
                label: 'Latest tick price',
                timestamp: timeMs,
                details: `Stream update quote: ${quote.toFixed(decimals)}`
              });
            }
          });
        }

        // Automatic hourly cleanup of old priority watchlist items upon new 60 mins/1H candlestick
        const filteredWatchlist = watchlistRef.current.filter(item => {
          const data = symbolsRef.current[item.symbol];
          if (!data) return false;
          // Disappear from Priority Watchlist if setup hour is older than asset's current live session hour
          return item.sessionId === data.sessionId;
        });
        
        if (filteredWatchlist.length !== watchlistRef.current.length) {
          watchlistRef.current = filteredWatchlist;
          stateChanged = true;
        }

        if (stateChanged) {
          // Sync state to trigger re-renders
          setSymbolsState({ ...symbolsRef.current });
          setWatchlistState([...watchlistRef.current]);
        }

        lastFlushTime = now;

        // 1st Alert check: Once every 60 minutes ONLY IF across all 13 assets, there is an asset with a Liquidity Sweep Audit = Yes. Rings only once.
        if (now - lastHourlyAlertTimeRef.current >= 60 * 60 * 1000) {
          let anyYes = false;
          Object.keys(symbolsRef.current).forEach((sym) => {
            const symData = symbolsRef.current[sym];
            if (symData) {
              const tel = computeAssetTelemetry(symData);
              if (tel.sweepAudit === "YES") {
                anyYes = true;
              }
            }
          });
          if (anyYes) {
            playAlert1();
            lastHourlyAlertTimeRef.current = now;
          }
        }
      }
      animationFrameId = requestAnimationFrame(loop);
    };

    animationFrameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationFrameId);
  }, []);

  // 4. WebSocket Manager Layer
  useEffect(() => {
    const connectWS = () => {
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      
      const serverUrl = 'wss://ws.derivws.com/websockets/v3?app_id=1089';
      const socket = new WebSocket(serverUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        setConnected(true);
        
        // Query historical H1 candles first to pre-align open price, highs, lows, and sweeps with TradingView
        SYMBOLS_LIST.forEach((sym) => {
          socket.send(JSON.stringify({
            ticks_history: sym,
            adjust_start_time: 1,
            count: 5,
            end: "latest",
            style: "candles",
            granularity: 3600
          }));
          // Subscribe to live tick stream
          socket.send(JSON.stringify({ ticks: sym }));
        });

        // Ping intervals for low latency metrics
        pingIntervalRef.current = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            pingSentTimeRef.current = Date.now();
            socket.send(JSON.stringify({ ping: 1 }));
          }
        }, 12000);
      };

      socket.onmessage = (event) => {
        try {
          const response = JSON.parse(event.data);
          
          if (response.msg_type === 'ping' && pingSentTimeRef.current > 0) {
            const delay = Date.now() - pingSentTimeRef.current;
            setLatencyMs(delay);
          }

          if (response.msg_type === 'candles' && response.candles && response.echo_req) {
            const sym = response.echo_req.ticks_history;
            if (SYMBOLS_LIST.includes(sym)) {
              const candles = response.candles;
              if (candles.length >= 2) {
                const data = symbolsRef.current[sym];
                if (data) {
                  const decimals = ASSET_METADATA[sym]?.decimals || 3;
                  const currNode = candles[candles.length - 1];
                  const prevNode = candles[candles.length - 2];
                  
                  const prevH = Number(prevNode.high);
                  const prevL = Number(prevNode.low);
                  const prevO = Number(prevNode.open);
                  const prevC = Number(prevNode.close);
                  const prevSessionId = Math.floor((prevNode.epoch * 1000) / 3600000);

                  data.previousCandle = {
                    open: prevO,
                    high: prevH,
                    low: prevL,
                    close: prevC,
                    sessionId: prevSessionId
                  };

                  let isBearishSweep = false;
                  let isBullishSweep = false;

                  if (candles.length >= 3) {
                    const prevPrevNode = candles[candles.length - 3];
                    const prevPrevH = Number(prevPrevNode.high);
                    const prevPrevL = Number(prevPrevNode.low);

                    isBearishSweep = prevH > prevPrevH && prevC <= prevPrevH && prevC >= prevPrevL;
                    isBullishSweep = prevL < prevPrevL && prevC >= prevPrevL && prevC <= prevPrevH;
                  }

                  const wasSwept = isBearishSweep || isBullishSweep;
                  const sweepType = isBearishSweep ? 'Bearish Sweep' : (isBullishSweep ? 'Bullish Sweep' : null);

                  (data as any).previousCandleWasSwept = wasSwept;
                  (data as any).previousCandleSweepType = sweepType;

                  const currO = Number(currNode.open);
                  const currH = Number(currNode.high);
                  const currL = Number(currNode.low);
                  const currC = Number(currNode.close);
                  const currentSessionId = Math.floor((currNode.epoch * 1000) / 3600000);

                  if (data.sessionId <= currentSessionId) {
                    data.sessionId = currentSessionId;
                    
                    data.candle.open = currO;
                    if (data.candle.high > 0) {
                      data.candle.high = Math.max(data.candle.high, currH);
                      data.candle.low = Math.min(data.candle.low, currL);
                    } else {
                      data.candle.high = currH;
                      data.candle.low = currL;
                    }
                    data.candle.close = currC;

                    // Rebuild and filter current session events
                    data.candle.events = [];

                    addMarketEvent(data.candle, {
                      id: `${sym}-${currentSessionId}-open`,
                      type: 'OPEN',
                      label: 'Hour Open',
                      timestamp: currNode.epoch * 1000,
                      details: `H1 session initialized at price ${currO.toFixed(decimals)}`
                    });

                    if (wasSwept && sweepType) {
                      const range = prevH - prevL;
                      if (range > 0) {
                        let oteLevel = 0;
                        if (sweepType === 'Bearish Sweep') {
                          oteLevel = prevL + (range * 0.70);
                        } else {
                          oteLevel = prevH - (range * 0.70);
                        }

                        const isMitigated = sweepType === 'Bearish Sweep' ? currH >= oteLevel : currL <= oteLevel;
                        const isViolated = sweepType === 'Bearish Sweep' ? currH > prevH : currL < prevL;

                        if (isMitigated) {
                          addMarketEvent(data.candle, {
                            id: `${sym}-${currentSessionId}-ote-hist`,
                            type: 'OTE',
                            label: 'O.T.E Mitigated',
                            timestamp: currNode.epoch * 1000 + 5000,
                            details: `Trigger level ${oteLevel.toFixed(decimals)} hit (Retraced 70% of sweeping H1)`
                          });

                          const watchExists = watchlistRef.current.some(
                            item => item.symbol === sym && item.sessionId === currentSessionId
                          );
                          if (!watchExists) {
                            watchlistRef.current.push({
                              symbol: sym,
                              displayName: data.displayName,
                              triggeredAtMs: currNode.epoch * 1000 + 5000,
                              oteLevel: oteLevel,
                              mitigatedPrice: currC,
                              sessionId: currentSessionId
                            });
                          }
                        }

                        if (isViolated) {
                          addMarketEvent(data.candle, {
                            id: `${sym}-${currentSessionId}-invalid-hist`,
                            type: 'INVALID',
                            label: 'Invalid Structure',
                            timestamp: currNode.epoch * 1000 + 10000,
                            details: `Rejected fakeout sweep. Extreme violated (Sweeping boundary ${sweepType === 'Bearish Sweep' ? prevH.toFixed(decimals) : prevL.toFixed(decimals)} broken)`
                          });
                          // Instantly remove from watchlist
                          watchlistRef.current = watchlistRef.current.filter((item) => item.symbol !== sym);
                        }
                      }
                    }
                  }
                }
              }
            }
          }
          
          if (response.msg_type === 'tick' && response.tick) {
            const sym = response.tick.symbol;
            if (SYMBOLS_LIST.includes(sym)) {
              const tickData: Tick = {
                symbol: sym,
                quote: Number(response.tick.quote),
                timeMs: response.tick.epoch ? response.tick.epoch * 1000 : Date.now()
              };
              tickBufferRef.current.push(tickData);
            }
          }
        } catch (error) {
          // safe suppress raw connection noise
        }
      };

      socket.onclose = () => {
        setConnected(false);
        setLatencyMs(0);
        clearAllIntervals();
        
        reconnectTimeoutRef.current = window.setTimeout(() => {
          connectWS();
        }, 5000);
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    const clearAllIntervals = () => {
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
    };

    connectWS();

    return () => {
      clearAllIntervals();
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, []);

  return (
    <div className="flex flex-col h-screen bg-zinc-950 text-zinc-300 font-sans overflow-hidden">
      {/* Title & Status Header bar */}
      <Header 
        connected={connected} 
        alertsEnabled={alertsEnabled} 
        onToggleAlerts={toggleAlerts}
        latencyMs={latencyMs}
      />

      {/* Mobile Tab Switcher */}
      <div className="flex md:hidden border-b border-zinc-900 bg-[#0b0c0d]/80 backdrop-blur-md px-4 py-2.5 space-x-2 select-none flex-shrink-0">
        <button
          onClick={() => setActiveMobileTab('watchlist')}
          className={`flex-1 py-2 text-[9px] uppercase font-black tracking-widest rounded-lg border transition-all duration-200 flex items-center justify-center gap-1.5 ${
            activeMobileTab === 'watchlist'
              ? 'bg-zinc-900 border-zinc-800 text-white font-extrabold shadow-inner'
              : 'bg-[#101112]/50 border-transparent text-zinc-500 hover:text-zinc-300'
          }`}
        >
          <Target className="w-3.5 h-3.5" />
          M5 Watchlist ({watchlistState.length})
        </button>
        <button
          onClick={() => setActiveMobileTab('surveillance')}
          className={`flex-1 py-2 text-[9px] uppercase font-black tracking-widest rounded-lg border transition-all duration-200 flex items-center justify-center gap-1.5 ${
            activeMobileTab === 'surveillance'
              ? 'bg-zinc-900 border-zinc-800 text-white font-extrabold shadow-inner'
              : 'bg-[#101112]/50 border-transparent text-zinc-500 hover:text-zinc-300'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          H1 Hourly Feed
        </button>
      </div>

      {/* Main Grid Viewport - Perfectly height-adjusted to prevent scrolling */}
      <main className="flex-1 flex flex-col md:flex-row p-5 gap-6 overflow-hidden md:justify-center items-stretch">
        
        {/* LEFT BUBBLE: Priority Watchlist (25% width on desktop, rounded, identical height to H1) */}
        <section className={`w-full md:w-[25%] flex-shrink-0 h-full flex-col rounded-2xl bg-[#0b0c0d] border border-zinc-900 overflow-hidden shadow-2xl ${
          activeMobileTab === 'watchlist' ? 'flex' : 'hidden md:flex'
        }`}>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-900/60 px-3 py-2.5 bg-zinc-900/40 select-none">
            <div className="flex items-center space-x-1.5 font-sans">
              <span className="w-1 h-1 rounded-full bg-crimson-500 animate-pulse"></span>
              <span className="font-extrabold tracking-widest text-[8px] text-zinc-150 uppercase">
                M5 PRIORITY WATCHLIST
              </span>
            </div>
            <div className="bg-zinc-900 border border-zinc-850 px-1.5 py-0.5 rounded text-[7px] font-extrabold text-zinc-400 font-sans tracking-wide">
              {watchlistState.length} DETECTED
            </div>
          </div>

          {/* List Area */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 select-none">
            {watchlistState.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-3 py-6">
                <Target className="w-5.5 h-5.5 text-zinc-800 mb-2" />
                <h3 className="font-black text-zinc-400 text-[7px] uppercase tracking-widest mb-1 font-sans">
                  NO ACTIVE SWEEPS
                </h3>
                <p className="text-[6.5px] text-zinc-650 max-w-[150px] leading-relaxed uppercase font-sans font-bold">
                  Waiting for H1 sweep confirmations to begin tracking.
                </p>
              </div>
            ) : (
              watchlistState.map((item) => {
                const isExpanded = expandedSymbol === item.symbol;
                const decimals = ASSET_METADATA[item.symbol]?.decimals || 3;
                const isManuallyValidated = (symbolsState[item.symbol] as any)?.manuallyValidated;
                return (
                  <div
                    key={`${item.symbol}-${item.sessionId}`}
                    onClick={() => setExpandedSymbol(isExpanded ? null : item.symbol)}
                    className={`p-2 rounded-lg border transition-all cursor-pointer ${
                      isExpanded
                        ? 'bg-zinc-900 border-zinc-805'
                        : 'bg-[#101112]/55 border-zinc-900/80 hover:bg-zinc-900/40'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-white font-black text-[9px] tracking-wider font-sans">
                        {item.symbol}
                      </span>
                      <span className={`text-[6px] font-extrabold px-1.5 py-0.5 rounded uppercase tracking-wider font-sans ${
                        isManuallyValidated
                          ? 'text-emerald-400 bg-emerald-950/60 border border-emerald-500/50'
                          : 'text-emerald-400 font-extrabold bg-emerald-950/40 border border-emerald-900/50'
                      }`}>
                        {isManuallyValidated ? 'VALIDATED OTE' : 'OTE MITIGATED'}
                      </span>
                    </div>
                    <div className="text-[6.5px] text-zinc-500 font-mono flex justify-between">
                      <span className="font-medium">OTE CEIL: <span className="text-zinc-400 font-bold">{item.oteLevel.toFixed(decimals)}</span></span>
                      <span className="text-zinc-500">HIT: <span className="text-zinc-300 font-bold">{item.mitigatedPrice.toFixed(decimals)}</span></span>
                    </div>

                    {/* Manual Setup Verification Buttons pop up underneath when clicked/expanded */}
                    {isExpanded && (
                      <div 
                        className="mt-2.5 pt-2 border-t border-zinc-800/85 flex items-center justify-between gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          onClick={() => handleManualInvalidation(item.symbol)}
                          className="w-full py-1 rounded bg-red-950/20 hover:bg-red-950/45 border border-red-500/30 hover:border-red-500/60 text-red-400 text-[8px] font-black uppercase tracking-wider transition-all duration-150 cursor-pointer text-center"
                        >
                          INVALID
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT BUBBLE: H1 Hourly Feed (65% width on desktop, rounded, identical height to Priority) */}
        <section className={`w-full md:w-[65%] flex-shrink-0 h-full flex-col rounded-2xl bg-[#0b0c0d] border border-zinc-900 overflow-hidden shadow-2xl ${
          activeMobileTab === 'surveillance' ? 'flex' : 'hidden md:flex'
        }`}>
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-900/60 px-5 py-3.5 bg-zinc-900/40 select-none">
            <div className="flex items-center space-x-2.5 font-sans">
              <Radio className="w-3.5 h-3.5 text-emerald-500" />
              <span className="font-extrabold tracking-widest text-[11px] text-zinc-150 uppercase">
                H1 HOURLY FEED
              </span>
            </div>
            <div className="flex items-center space-x-2 text-[8px] tracking-widest text-zinc-500 font-black uppercase font-sans">
              <span>13 ASSETS COVERAGE</span>
              <span className="text-zinc-800">|</span>
              <span>AUTO-RESETS AT HOUR BOUNDARY</span>
            </div>
          </div>

          {/* List Area */}
          <div className="flex-1 overflow-y-auto divide-y divide-zinc-900/70 p-1">
            {SYMBOLS_LIST.map((symbol) => {
              const data = symbolsState[symbol];
              if (!data) return null;

              const metadata = ASSET_METADATA[symbol] || { displayName: symbol, decimals: 3 };
              const isExpanded = expandedSymbol === symbol;
              
              const currentPrice = data.candle.close;
              const openPrice = data.candle.open;
              const isUp = currentPrice >= openPrice;
              
              // ICT states inside current session
              const hasOte = data.candle.events.some(e => e.type === 'OTE');
              const hasInvalid = data.candle.events.some(e => e.type === 'INVALID');
              const hasSweep = (data as any).previousCandleWasSwept && !hasOte && !hasInvalid;

              // Status string descriptor
              let statusLabel = "NOMINAL";
              let statusColorClass = "text-white bg-zinc-900 border-zinc-850";
              let dotColor = "bg-zinc-300";

              if (hasInvalid) {
                statusLabel = "VIOLATION";
                statusColorClass = "text-red-500 bg-red-950/30 border-red-500/50";
                dotColor = "bg-red-500";
              } else if (hasOte) {
                statusLabel = "O.T.E MITIGATION";
                statusColorClass = "text-emerald-500 bg-emerald-950/30 border-emerald-500/50";
                dotColor = "bg-emerald-500 animate-pulse";
              } else if (hasSweep) {
                statusLabel = "SWEEP ACTIVE";
                statusColorClass = "text-blue-400 bg-blue-950/30 border-blue-500/50 font-bold";
                dotColor = "bg-blue-400 animate-pulse";
              }

              // Bulletin colors matching Main Asset State Bullet Scheme:
              // - Nominal = white
              // - Sweep Active = blue
              // - O.T.E Mitigation = Green
              // - VIOLATED - Crimson.
              let bulletColorClass = "text-white";
              if (hasInvalid) {
                bulletColorClass = "text-crimson-500";
              } else if (hasOte) {
                bulletColorClass = "text-emerald-500";
              } else if (hasSweep) {
                bulletColorClass = "text-blue-400";
              }

              // Calculate first-principles live telemetry for active candle
              const tel = computeAssetTelemetry(data);

              return (
                <div key={symbol} className="transition-colors">
                  {/* Row Trigger */}
                  <div
                    onClick={() => setExpandedSymbol(isExpanded ? null : symbol)}
                    className={`flex items-center justify-between px-5 py-3.5 cursor-pointer select-none transition-all duration-150 border-l-[3px] ${
                      isExpanded 
                        ? 'bg-zinc-900/45 border-crimson-600 pl-[17px]' 
                        : 'border-transparent hover:bg-zinc-900/10'
                    }`}
                  >
                    {/* Left: Indicator Dot + Long Name + (Code) */}
                    <div className="flex items-center space-x-3.5">
                      <span className={`w-1.5 h-1.5 rounded-full ${dotColor} transition-all duration-300`}></span>
                      <div className="flex items-baseline space-x-2 font-sans">
                        <span className="text-zinc-200 font-extrabold text-xs tracking-wider">
                          {metadata.displayName}
                        </span>
                        <span className="text-[10px] text-zinc-500 font-bold select-all font-mono">
                          ({symbol})
                        </span>
                      </div>
                    </div>

                    {/* Right: State Label + Price + Chevron */}
                    <div className="flex items-center space-x-6">
                      <span className={`text-[8.5px] font-black border px-2 py-0.5 rounded leading-none text-center tracking-wider font-sans ${statusColorClass}`}>
                        {statusLabel}
                      </span>
                      
                      <span className="text-zinc-100 font-extrabold text-xs tracking-widest min-w-[70px] text-right tab-nums font-mono">
                        {currentPrice !== 0 ? currentPrice.toFixed(metadata.decimals) : "---"}
                      </span>

                      <div className="text-zinc-600 transition-colors hover:text-zinc-400">
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </div>
                    </div>
                  </div>

                  {/* Sleek Sequence of Events Roadmap Accordion under the selected Item */}
                  {isExpanded && (
                    <div className="px-6 py-4 bg-zinc-950/30 border-t border-b border-zinc-900/40 select-none">
                      <div className="max-w-xl mx-auto space-y-3.5 font-mono text-xs">
                        {/* Live Telemetry Title */}
                        <div className="flex items-center space-x-1.5 border-b border-zinc-900/40 pb-1.5 text-[10px] text-zinc-500 tracking-wider">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></span>
                          <span>LIVE TELEMETRY</span>
                        </div>

                        {/* Minimalist Chronological Bullet list */}
                        <ul className="space-y-2.5 text-zinc-300 font-medium font-mono">
                          <li className="flex items-center space-x-2.5">
                            <span className={`${bulletColorClass} select-none`}>•</span>
                            <span>Liquidity Sweep Audit:</span>
                            <span className="font-bold text-zinc-100 ml-1">{tel.sweepAudit}</span>
                          </li>
                          <li className="flex items-center space-x-2.5">
                            <span className={`${bulletColorClass} select-none`}>•</span>
                            <span>Sweep Quality:</span>
                            <span className={`ml-1 font-bold ${
                              tel.sweepQuality.toUpperCase().includes("ELITE") ? "text-emerald-400" :
                              tel.sweepQuality.toUpperCase().includes("HIGH") ? "text-teal-400" :
                              tel.sweepQuality.toUpperCase().includes("MEDIUM") ? "text-amber-400" :
                              "text-zinc-100"
                            }`}>{tel.sweepQuality}</span>
                          </li>
                          <li className="flex items-center space-x-2.5">
                            <span className={`${bulletColorClass} select-none`}>•</span>
                            <span>Retracement Status:</span>
                            <span className="font-bold text-zinc-100 ml-1">{tel.retracementStatus}</span>
                          </li>
                          <li className="flex items-center space-x-2.5">
                            <span className={`${bulletColorClass} select-none`}>•</span>
                            <span>Core Violation Audit:</span>
                            <span className={`font-bold ml-1 ${tel.violations === 'VALID' ? 'text-blue-400' : 'text-rose-500'}`}>
                              {tel.violations}
                            </span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

      </main>

      {/* Footer Status bar (Subtle and minimal grey theme) */}
      <footer className="bg-zinc-950 border-t border-zinc-900/80 py-2.5 px-6 flex items-center justify-between text-[9px] text-zinc-500 select-none">
        <div className="flex items-center space-x-2.5">
          <span className="flex items-center space-x-1 uppercase">
            <Radio className="w-3.5 h-3.5 text-zinc-600 mr-1" />
            <span>PORT: <span className="text-zinc-400">3000 (INGRESS)</span></span>
          </span>
          <span>|</span>
          <span className="uppercase text-zinc-655">WSS RESOURCE: <span className="text-zinc-400">api.derivws.com</span></span>
        </div>
        <div className="flex items-center space-x-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-zinc-500" />
          <span className="font-extrabold tracking-widest text-[8px] uppercase text-zinc-500">
            SECURE MATRIX INTEGRITY HUB
          </span>
        </div>
      </footer>
    </div>
  );
}
