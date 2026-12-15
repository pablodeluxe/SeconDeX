import React, { useRef } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Maximize,
  Monitor,
  Play,
  PowerOff,
  SlidersHorizontal,
  Usb,
} from 'lucide-react';
import type {
  ConnectedDeviceInfo,
  ConnectionMode,
  ConnectionPhase,
  DemoVirtualAppState,
  PointerAction,
  StreamMetrics,
  TouchRipple,
  VirtualDisplayProfile,
} from '../types/secondex';
import { DemoVirtualDesktop } from './DemoVirtualDesktop';

interface VirtualMonitorViewportProps {
  mode: ConnectionMode;
  phase: ConnectionPhase;
  phaseDetail: string;
  errorMessage: string | null;
  profile: VirtualDisplayProfile;
  profiles: VirtualDisplayProfile[];
  onSelectProfile: (profile: VirtualDisplayProfile) => void;
  deviceInfo: ConnectedDeviceInfo | null;
  metrics: StreamMetrics | null;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  ripples: TouchRipple[];
  isEmbeddedIframe: boolean;
  webUsbSupported: boolean;
  copiedUrl: boolean;
  onCopyStandaloneUrl: () => void;
  onConnectUsb: () => void;
  onStartDemo: () => void;
  onDisconnect: () => void;
  onOpenSettings: () => void;
  onTakeSnapshot: () => void;
  onToggleFullscreen: () => void;
  onPointerAction: (action: PointerAction, normX: number, normY: number) => void;
  onWheelScroll: (normX: number, normY: number, deltaX: number, deltaY: number) => void;
  onKeyInput: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onBackShortcut: () => void;
  demoState: DemoVirtualAppState;
  onDemoUpdate: (updater: (prev: DemoVirtualAppState) => DemoVirtualAppState) => void;
  onOpenDemoApp: (packageName: string) => void;
}

export const VirtualMonitorViewport: React.FC<VirtualMonitorViewportProps> = ({
  mode,
  phase,
  phaseDetail,
  errorMessage,
  profile,
  profiles,
  onSelectProfile,
  deviceInfo,
  metrics,
  canvasRef,
  containerRef,
  ripples,
  isEmbeddedIframe,
  webUsbSupported,
  copiedUrl,
  onCopyStandaloneUrl,
  onConnectUsb,
  onStartDemo,
  onDisconnect,
  onOpenSettings,
  onTakeSnapshot,
  onToggleFullscreen,
  onPointerAction,
  onWheelScroll,
  onKeyInput,
  onBackShortcut,
  demoState,
  onDemoUpdate,
  onOpenDemoApp,
}) => {
  const isPointerDownRef = useRef(false);

  const computeNormalizedCoords = (
    e: React.PointerEvent<HTMLElement> | React.WheelEvent<HTMLElement>
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    return { normX, normY };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.focus();
    if (e.button === 2) {
      e.preventDefault();
      onBackShortcut();
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    isPointerDownRef.current = true;
    const { normX, normY } = computeNormalizedCoords(e);
    onPointerAction('down', normX, normY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current) return;
    const { normX, normY } = computeNormalizedCoords(e);
    onPointerAction('move', normX, normY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    const { normX, normY } = computeNormalizedCoords(e);
    onPointerAction('up', normX, normY);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const { normX, normY } = computeNormalizedCoords(e);
    onWheelScroll(normX, normY, e.deltaX, e.deltaY);
  };

  const isStreamingUsb = mode === 'usb' && phase === 'streaming';
  const isBusyConnecting =
    mode === 'usb' &&
    (phase === 'requesting_usb' ||
      phase === 'authenticating_adb' ||
      phase === 'creating_virtual_display');

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={onKeyInput}
      className="relative flex h-full w-full flex-col bg-[#060911]/95 outline-none"
    >
      {/* Top control strip inside virtual monitor */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-slate-950/60 px-4 text-xs text-slate-300">
        <div className="flex min-w-0 items-center gap-2.5 truncate">
          <Monitor className="h-3.5 w-3.5 shrink-0 text-blue-400" />
          {isStreamingUsb && deviceInfo ? (
            <span className="truncate font-medium text-slate-100">
              {deviceInfo.manufacturer ? `${deviceInfo.manufacturer} ` : ''}
              {deviceInfo.model} · Android {deviceInfo.androidVersion}
              {deviceInfo.virtualDisplayId !== null
                ? ` · Display #${deviceInfo.virtualDisplayId}`
                : ''}
            </span>
          ) : mode === 'demo' ? (
            <span className="truncate font-medium text-slate-100">
              Simulador DeX Multiventana
            </span>
          ) : (
            <span className="truncate text-slate-400">
              Display Virtual ADB Nativo · Sin scrcpy
            </span>
          )}
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="font-mono text-slate-400 whitespace-nowrap">
            {metrics ? `${metrics.width}×${metrics.height}` : `${profile.width}×${profile.height}`}
          </span>
          {metrics && isStreamingUsb && (
            <>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono text-emerald-400 whitespace-nowrap">
                {metrics.fps} FPS ({metrics.codec})
              </span>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {(isStreamingUsb || mode === 'demo') && (
            <>
              <button
                type="button"
                onClick={onTakeSnapshot}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Captura</span>
              </button>
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Maximize className="h-3.5 w-3.5" />
                <span>Pantalla completa</span>
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/15 whitespace-nowrap shrink-0"
              >
                <PowerOff className="h-3.5 w-3.5" />
                <span>Finalizar</span>
              </button>
            </>
          )}
          {!isStreamingUsb && mode !== 'demo' && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Ajustes</span>
            </button>
          )}
        </div>
      </div>

      {/* Main viewport canvas area */}
      <div className="relative flex flex-1 min-h-0 items-center justify-center overflow-hidden">
        {/* Real WebUSB Pure-ADB Canvas */}
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheel={handleWheel}
          onContextMenu={(e) => e.preventDefault()}
          className={`max-h-full max-w-full cursor-crosshair select-none object-contain outline-none ${
            isStreamingUsb ? 'block' : 'hidden'
          }`}
        />

        {/* Ephemeral touch ripples */}
        {ripples.map((r) => (
          <span
            key={r.id}
            style={{ left: `${r.xPct}%`, top: `${r.yPct}%` }}
            className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 h-8 w-8 rounded-full border-2 animate-ping ${
              r.kind === 'right-click' ? 'border-amber-400/80' : 'border-blue-400/80'
            }`}
          />
        ))}

        {/* Setup / Disconnected State */}
        {mode === 'usb' && !isStreamingUsb && !isBusyConnecting && (
          <div className="dex-scrollbar flex h-full w-full items-center justify-center overflow-y-auto p-6">
            <div className="w-full max-w-xl space-y-5">
              <div className="space-y-2">
                <h3 className="font-display text-2xl font-semibold tracking-tight text-white [text-wrap:balance]">
                  Pantalla Virtual Secundaria por USB (ADB Nativo)
                </h3>
                <p className="text-sm leading-relaxed text-slate-300">
                  Creá una pantalla virtual secundaria directamente mediante ADB nativo de Android sin depender de scrcpy ni binarios externos en el servidor.
                </p>
              </div>

              {errorMessage && (
                <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-950/40 p-3.5 text-xs leading-relaxed text-red-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {isEmbeddedIframe && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-amber-400/25 bg-amber-950/30 p-3.5 text-xs text-amber-100">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <p className="leading-relaxed">
                      Estás viendo SeconDex dentro de una vista embebida. Los navegadores bloquean el puerto USB dentro de iframes: abrí la aplicación en una pestaña independiente para conectar tu cable USB real, o probá el simulador multiventana.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pl-6">
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-3 py-1.5 font-medium text-amber-200 transition-colors hover:bg-amber-500/30 whitespace-nowrap"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Abrir en pestaña independiente</span>
                    </a>
                    <button
                      type="button"
                      onClick={onCopyStandaloneUrl}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 font-medium text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                    >
                      {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedUrl ? 'Enlace copiado' : 'Copiar enlace'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <label className="block text-xs font-medium text-slate-300">
                  Perfil del Display Virtual
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {profiles.map((p) => {
                    const selected = p.id === profile.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onSelectProfile(p)}
                        className={`flex flex-col items-start rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                          selected
                            ? 'border-blue-400/70 bg-blue-500/15 text-white'
                            : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/20 hover:bg-white/[0.06]'
                        }`}
                      >
                        <span className="font-mono text-xs font-semibold">
                          {p.width}×{p.height}
                        </span>
                        <span className="mt-0.5 text-xs text-slate-400">
                          {p.dpi} DPI · ADB Directo
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={profile.forceFreeform}
                  onChange={(e) =>
                    onSelectProfile({ ...profile, forceFreeform: e.target.checked })
                  }
                  className="h-4 w-4 rounded border-white/20 bg-white/10 accent-blue-500"
                />
                <span>
                  Activar ventanas libres (Freeform / Modo Desktop) automáticamente vía ADB
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onConnectUsb}
                  disabled={!webUsbSupported}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Usb className="h-4 w-4" />
                  <span>Crear Pantalla Virtual por USB</span>
                </button>
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-sm font-medium text-slate-100 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  <Play className="h-4 w-4 text-blue-400" />
                  <span>Probar Simulador DeX Virtual</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Connecting / Handshake State */}
        {isBusyConnecting && (
          <div className="flex flex-col items-center justify-center gap-4 p-8 text-center">
            <Loader2 className="h-9 w-9 animate-spin text-blue-400" />
            <div className="max-w-md space-y-1.5">
              <p className="font-display text-base font-semibold text-white">
                Inicializando Pantalla Virtual USB
              </p>
              <p className="text-sm text-slate-300">{phaseDetail}</p>
            </div>
            <button
              type="button"
              onClick={onDisconnect}
              className="rounded-lg border border-white/15 px-3.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/10"
            >
              Cancelar conexión
            </button>
          </div>
        )}

        {/* Interactive Multi-Window Virtual DeX Simulator */}
        {mode === 'demo' && (
          <DemoVirtualDesktop
            profile={profile}
            demoState={demoState}
            onDemoUpdate={onDemoUpdate}
            onOpenApp={onOpenDemoApp}
          />
        )}
      </div>
    </div>
  );
};
