import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Circle,
  Clipboard,
  Images,
  Keyboard,
  LayoutGrid,
  Monitor,
  MousePointer2,
  SlidersHorizontal,
  Square,
  Usb,
} from 'lucide-react';
import type {
  ConnectedDeviceInfo,
  ConnectionMode,
  ConnectionPhase,
  FloatingWindowState,
  WindowId,
} from '../types/secondex';

interface DexTaskbarProps {
  windows: Record<WindowId, FloatingWindowState>;
  focusedWindow: WindowId;
  isLauncherOpen: boolean;
  onToggleLauncher: () => void;
  onTaskbarWindowClick: (id: WindowId) => void;
  onToggleWindow: (id: WindowId) => void;
  onAndroidBack: () => void;
  onAndroidHome: () => void;
  onAndroidRecents: () => void;
  onTakeSnapshot: () => void;
  mode: ConnectionMode;
  phase: ConnectionPhase;
  deviceInfo: ConnectedDeviceInfo | null;
}

const WINDOW_ICONS: Record<WindowId, React.ComponentType<{ className?: string }>> = {
  'virtual-monitor': Monitor,
  connection: SlidersHorizontal,
  keyboard: Keyboard,
  trackpad: MousePointer2,
  clipboard: Clipboard,
  captures: Images,
};

export const DexTaskbar: React.FC<DexTaskbarProps> = ({
  windows,
  focusedWindow,
  isLauncherOpen,
  onToggleLauncher,
  onTaskbarWindowClick,
  onToggleWindow,
  onAndroidBack,
  onAndroidHome,
  onAndroidRecents,
  onTakeSnapshot,
  mode,
  phase,
  deviceInfo,
}) => {
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  const openWindows = (Object.values(windows) as FloatingWindowState[]).filter((w) => w.isOpen);

  const connectionLabel =
    mode === 'usb' && phase === 'streaming'
      ? deviceInfo?.model || 'USB Activo'
      : mode === 'demo'
      ? 'Simulador DeX'
      : 'Conectar USB';

  return (
    <footer className="dex-taskbar fixed inset-x-0 bottom-0 z-50 flex h-14 items-center justify-between gap-4 px-4 select-none">
      {/* Left Zone: Launcher + Open Windows */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onToggleLauncher}
          aria-label="Abrir lanzador de aplicaciones"
          aria-expanded={isLauncherOpen}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
            isLauncherOpen
              ? 'bg-blue-600 text-white'
              : 'bg-white/[0.06] text-slate-200 hover:bg-white/15'
          }`}
        >
          <LayoutGrid className="h-4.5 w-4.5" />
        </button>

        <div className="h-5 w-px shrink-0 bg-white/10" />

        <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto">
          {openWindows.map((win) => {
            const Icon = WINDOW_ICONS[win.id];
            const isActive = !win.isMinimized && focusedWindow === win.id;
            return (
              <button
                key={win.id}
                type="button"
                onClick={() => onTaskbarWindowClick(win.id)}
                className={`relative flex h-9 max-w-[190px] items-center gap-2 rounded-xl px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white/15 text-white'
                    : 'bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                <span className="truncate">{win.title}</span>
                {isActive && (
                  <span className="absolute inset-x-3 bottom-0.5 h-0.5 rounded-full bg-blue-400" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Center Zone: Android Display Navigation Controls */}
      <div className="hidden md:flex shrink-0 items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] px-1.5 py-1">
        <button
          type="button"
          onClick={onAndroidBack}
          title="Atrás"
          aria-label="Atrás en pantalla virtual"
          className="flex h-7 w-9 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onAndroidHome}
          title="Inicio"
          aria-label="Inicio en pantalla virtual"
          className="flex h-7 w-9 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Circle className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onAndroidRecents}
          title="Recientes"
          aria-label="Aplicaciones recientes en pantalla virtual"
          className="flex h-7 w-9 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Square className="h-3 w-3" />
        </button>
        <div className="mx-0.5 h-4 w-px bg-white/10" />
        <button
          type="button"
          onClick={onTakeSnapshot}
          title="Capturar pantalla virtual"
          aria-label="Capturar pantalla virtual"
          className="flex h-7 w-9 items-center justify-center rounded-lg text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
        >
          <Camera className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Right Zone: System Tray */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => onToggleWindow('keyboard')}
          title="Teclado Virtual"
          aria-label="Teclado Virtual"
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
            windows.keyboard.isOpen && !windows.keyboard.isMinimized
              ? 'bg-blue-500/25 text-blue-300'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Keyboard className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onToggleWindow('trackpad')}
          title="Trackpad y Gestos"
          aria-label="Trackpad y Gestos"
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
            windows.trackpad.isOpen && !windows.trackpad.isMinimized
              ? 'bg-blue-500/25 text-blue-300'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <MousePointer2 className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onToggleWindow('clipboard')}
          title="Portapapeles"
          aria-label="Portapapeles"
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
            windows.clipboard.isOpen && !windows.clipboard.isMinimized
              ? 'bg-blue-500/25 text-blue-300'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Clipboard className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => onToggleWindow('captures')}
          title="Capturas"
          aria-label="Capturas"
          className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
            windows.captures.isOpen && !windows.captures.isMinimized
              ? 'bg-blue-500/25 text-blue-300'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Images className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => onToggleWindow('connection')}
          className="ml-1 flex h-9 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
        >
          <Usb
            className={`h-3.5 w-3.5 ${
              mode === 'usb' && phase === 'streaming'
                ? 'text-emerald-400'
                : mode === 'demo'
                ? 'text-blue-400'
                : 'text-slate-400'
            }`}
          />
          <span>{connectionLabel}</span>
        </button>

        <div className="pl-2 pr-1 font-mono text-xs font-medium text-slate-200 whitespace-nowrap">
          {clock}
        </div>
      </div>
    </footer>
  );
};
