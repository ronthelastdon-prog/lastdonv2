/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { formatToEST } from '../types';
import { Wifi, WifiOff, Bell, BellOff, Volume2, VolumeX, ShieldCheck } from 'lucide-react';

interface HeaderProps {
  connected: boolean;
  alertsEnabled: boolean;
  onToggleAlerts: () => void;
  latencyMs: number;
}

export default function Header({ connected, alertsEnabled, onToggleAlerts, latencyMs }: HeaderProps) {
  const [currentTime, setCurrentTime] = useState<number>(Date.now());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <header className="border-b border-zinc-900 bg-zinc-950 px-6 py-3 flex items-center justify-between font-sans text-xs select-none">
      {/* Left Title: Only Name of Web App */}
      <div className="flex items-baseline space-x-3">
        <span className="font-display font-bold text-lg tracking-[0.14em] text-white animate-pulse">
          LASTDON
        </span>
      </div>

      {/* Right controls: Time, Notifications (Alerts toggle), Status */}
      <div className="flex items-center space-x-3.5">
        
        {/* Real-time EST Clock */}
        <div className="flex items-center bg-zinc-900 border border-zinc-800/80 rounded px-2.5 py-1 text-zinc-300 space-x-2">
          <span className="text-zinc-500 font-bold text-[9px] uppercase tracking-wide">EST:</span>
          <span className="font-extrabold text-[11px] tracking-widest tab-nums">
            {formatToEST(currentTime, 'HH:mm:ss')}
          </span>
        </div>

        {/* Alerts Toggle Button (Notifications status) */}
        <button
          onClick={onToggleAlerts}
          className={`flex items-center space-x-1.5 px-3 py-1 rounded border transition-colors cursor-pointer text-[10px] font-bold ${
            alertsEnabled
              ? 'bg-zinc-900 border-zinc-800 text-emerald-400 hover:bg-zinc-850'
              : 'bg-zinc-950 border-zinc-900 text-zinc-500 hover:bg-zinc-900'
          }`}
          title={alertsEnabled ? 'Mute System Alerts' : 'Unmute System Alerts'}
        >
          {alertsEnabled ? (
            <>
              <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>ENABLE ALERTS</span>
            </>
          ) : (
            <>
              <VolumeX className="w-3.5 h-3.5 text-zinc-600" />
              <span>ALERTS DISABLED</span>
            </>
          )}
        </button>

        {/* Connection status dot/badge */}
        <div className="flex items-center space-x-1.5 bg-zinc-900 border border-zinc-800 rounded px-2.5 py-1">
          {connected ? (
            <>
              <span className="relative flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500"></span>
              </span>
              <span className="text-[10px] text-emerald-400 font-black uppercase tracking-widest">ONLINE</span>
            </>
          ) : (
            <>
              <span className="block h-1.5 w-1.5 rounded-full bg-rose-500"></span>
              <span className="text-[10px] text-rose-500 font-black uppercase tracking-widest animate-pulse">OFFLINE</span>
            </>
          )}
        </div>

        {/* Small Active Security Shield Badge icon on far top right */}
        <div className="flex items-center justify-center p-1 bg-zinc-900 border border-zinc-805 rounded" title="Surveillance Mode Guaranteed & Secure">
          <ShieldCheck className="w-4 h-4 text-crimson-500 animate-pulse" />
        </div>
      </div>
    </header>
  );
}
