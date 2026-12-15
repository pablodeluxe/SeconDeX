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
  Terminal,
  Usb,
} from 'lucide-react';
import { AndroidMotionEventAction, AndroidMotionEventButton } from '@yume-chan/scrcpy';
import type {
  ConnectedDeviceInfo,
  ConnectionMode,
  ConnectionPhase,
  DemoVirtualAppState,
  StreamMetrics,
  TouchRipple,
  VirtualDisplayProfile,
} from '../types/secondex';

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
  onPointerAction: (
    action: AndroidMotionEventAction,
    normX: number,
    normY: number,
    button: number
  ) => void;
  onWheelScroll: (normX: number, normY: number, deltaX: number, deltaY: number) => void;
  onKeyInput: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onBackShortcut: () => void;
  demoState: DemoVirtualAppState;
  onDemoUpdate: (updater: (prev: DemoVirtualAppState) => DemoVirtualAppState) => void;
  onOpenLauncher: () => void;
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
  onOpenLauncher,
}) => {
  const isPointerDownRef = useRef(false);

  const computeNormalizedCoords = (e: React.PointerEvent<HTMLElement> | React.WheelEvent<HTMLElement>) => {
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
    onPointerAction(AndroidMotionEventAction.Down, normX, normY, AndroidMotionEventButton.Primary);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current) return;
    const { normX, normY } = computeNormalizedCoords(e);
    onPointerAction(AndroidMotionEventAction.Move, normX, normY, AndroidMotionEventButton.Primary);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    const { normX, normY } = computeNormalizedCoords(e);
    onPointerAction(AndroidMotionEventAction.Up, normX, normY, AndroidMotionEventButton.Primary);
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
      phase === 'pushing_server' ||
      phase === 'creating_virtual_display');

  const evaluateCalc = (expr: string) => {
    try {
      const sanitized = expr.replace(/[^0-9+\-*/(). ]/g, '');
      if (!sanitized.trim()) return '0';
      const fn = new Function(`"use strict"; return (${sanitized});`);
      const res = fn();
      return typeof res === 'number' && Number.isFinite(res) ? String(res) : 'Error';
    } catch {
      return 'Error';
    }
  };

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
            </span>
          ) : mode === 'demo' ? (
            <span className="truncate font-medium text-slate-100">
              Simulador de Pantalla Virtual Secundaria DeX
            </span>
          ) : (
            <span className="truncate text-slate-400">
              Display Virtual Independiente · Sin espejo físico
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
                {metrics.fps} FPS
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
        {/* Real WebUSB / WebCodecs Canvas (kept mounted when USB is active or streaming) */}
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
                  Pantalla Virtual Secundaria por USB
                </h3>
                <p className="text-sm leading-relaxed text-slate-300">
                  Creá un monitor virtual panorámico independiente en tu teléfono Android mediante USB. La pantalla física de tu teléfono permanecerá libre y sin reflejo.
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
                      Estás viendo SeconDex dentro de una vista embebida. Los navegadores bloquean el puerto USB dentro de iframes: abrí la aplicación en una pestaña independiente para conectar tu cable USB real, o probá el simulador ahora.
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
                          {p.dpi} DPI · {p.bitRateMbps} Mbps
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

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

        {/* Interactive Virtual Secondary Display Simulator (Non-mirroring DeX canvas) */}
        {mode === 'demo' && (
          <div className="relative flex h-full w-full flex-col justify-between bg-gradient-to-br from-[#0B1221] via-[#0F1B33] to-[#09101D] p-5">
            {/* Simulated Android Virtual Display Workspace */}
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Display Virtual #2 · {profile.width}×{profile.height} ({profile.dpi} DPI)</span>
              <button
                type="button"
                onClick={onOpenLauncher}
                className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-slate-200 transition-colors hover:bg-white/10"
              >
                Cambiar app en el display
              </button>
            </div>

            <div className="my-3 flex-1 min-h-0 rounded-xl border border-white/15 bg-slate-950/75 shadow-2xl backdrop-blur-xl flex flex-col overflow-hidden">
              {/* App Header inside virtual display */}
              <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/10 bg-white/[0.04] px-4">
                <span className="text-xs font-semibold text-slate-100">
                  {demoState.activeAppPackage === 'com.android.chrome' && 'Navegador Web — Display Virtual'}
                  {demoState.activeAppPackage === 'com.google.android.apps.docs' && 'Notas y Docs — Display Virtual'}
                  {demoState.activeAppPackage === 'com.termux' && 'Terminal ADB — Display Virtual'}
                  {demoState.activeAppPackage === 'com.google.android.calculator' && 'Calculadora — Display Virtual'}
                  {demoState.activeAppPackage === 'com.sec.android.app.myfiles' && 'Archivos del Dispositivo'}
                  {demoState.activeAppPackage === 'com.android.settings' && 'Ajustes de Pantalla Secundaria'}
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {demoState.activeAppPackage}
                </span>
              </div>

              {/* Interactive App Content */}
              <div className="flex-1 min-h-0 overflow-auto p-4">
                {demoState.activeAppPackage === 'com.google.android.apps.docs' && (
                  <textarea
                    value={demoState.notesText}
                    onChange={(e) =>
                      onDemoUpdate((prev) => ({ ...prev, notesText: e.target.value }))
                    }
                    placeholder="Escribí con tu teclado físico o el Teclado Virtual..."
                    className="h-full w-full resize-none rounded-lg border border-white/10 bg-white/[0.03] p-3 text-sm leading-relaxed text-slate-100 outline-none focus:border-blue-400/60"
                  />
                )}

                {demoState.activeAppPackage === 'com.android.chrome' && (
                  <div className="flex h-full flex-col gap-3">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={demoState.browserUrl}
                        onChange={(e) =>
                          onDemoUpdate((prev) => ({ ...prev, browserUrl: e.target.value }))
                        }
                        className="flex-1 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-400"
                      />
                    </div>
                    <div className="flex-1 rounded-lg border border-white/10 bg-white/[0.02] p-5">
                      <h4 className="font-display text-lg font-semibold text-white">
                        Espacio Web Independiente
                      </h4>
                      <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-300">
                        Esta ventana representa una aplicación Android ejecutándose directamente en el display virtual secundario ({profile.width}×{profile.height}) mientras la pantalla física del teléfono sigue apagada o ejecutando otra tarea.
                      </p>
                    </div>
                  </div>
                )}

                {demoState.activeAppPackage === 'com.termux' && (
                  <div className="flex h-full flex-col justify-between rounded-lg border border-white/10 bg-black/50 p-3 font-mono text-xs text-emerald-300">
                    <div className="space-y-1 overflow-y-auto">
                      {demoState.terminalLines.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center gap-2 border-t border-white/10 pt-2">
                      <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                      <input
                        type="text"
                        placeholder="Escribí un comando (help, displays, clear) y presioná Enter..."
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const val = e.currentTarget.value.trim();
                            e.currentTarget.value = '';
                            if (!val) return;
                            onDemoUpdate((prev) => {
                              if (val === 'clear') {
                                return { ...prev, terminalLines: ['$ ready'] };
                              }
                              const reply =
                                val === 'displays'
                                  ? `Display #2: ${profile.width}x${profile.height} @ ${profile.dpi}dpi (Virtual)`
                                  : val === 'help'
                                  ? 'Comandos: displays, uname, clear'
                                  : val === 'uname'
                                  ? 'Linux localhost Android-Virtual-Display aarch64'
                                  : `Comando ejecutado en display #2: ${val}`;
                              return {
                                ...prev,
                                terminalLines: [...prev.terminalLines, `$ ${val}`, reply],
                              };
                            });
                          }
                        }}
                        className="flex-1 bg-transparent text-xs text-slate-100 outline-none placeholder:text-slate-500"
                      />
                    </div>
                  </div>
                )}

                {demoState.activeAppPackage === 'com.google.android.calculator' && (
                  <div className="mx-auto flex h-full max-w-xs flex-col justify-between gap-3">
                    <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-right">
                      <div className="font-mono text-xs text-slate-400">
                        {demoState.calculatorExpr || '0'}
                      </div>
                      <div className="mt-1 font-mono text-2xl font-semibold text-white">
                        {demoState.calculatorResult}
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', 'C', '0', '=', '+'].map(
                        (btn) => (
                          <button
                            key={btn}
                            type="button"
                            onClick={() =>
                              onDemoUpdate((prev) => {
                                if (btn === 'C') {
                                  return { ...prev, calculatorExpr: '', calculatorResult: '0' };
                                }
                                if (btn === '=') {
                                  return {
                                    ...prev,
                                    calculatorResult: evaluateCalc(prev.calculatorExpr),
                                  };
                                }
                                return {
                                  ...prev,
                                  calculatorExpr: prev.calculatorExpr + btn,
                                };
                              })
                            }
                            className={`rounded-lg py-2.5 font-mono text-sm font-semibold transition-colors ${
                              btn === '='
                                ? 'bg-blue-600 text-white hover:bg-blue-500'
                                : 'border border-white/10 bg-white/[0.05] text-slate-100 hover:bg-white/10'
                            }`}
                          >
                            {btn}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}

                {demoState.activeAppPackage === 'com.sec.android.app.myfiles' && (
                  <div className="space-y-3">
                    <input
                      type="text"
                      value={demoState.filesFilter}
                      onChange={(e) =>
                        onDemoUpdate((prev) => ({ ...prev, filesFilter: e.target.value }))
                      }
                      placeholder="Filtrar archivos del dispositivo..."
                      className="w-full rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-slate-100 outline-none focus:border-blue-400"
                    />
                    <div className="divide-y divide-white/10 rounded-lg border border-white/10">
                      {[
                        { name: 'Presentacion_Proyecto.pdf', size: '4.2 MB', folder: 'Documentos' },
                        { name: 'Captura_Display_Virtual.png', size: '1.8 MB', folder: 'Imágenes' },
                        { name: 'Notas_Reunion.md', size: '28 KB', folder: 'Documentos' },
                        { name: 'scrcpy-config.json', size: '2 KB', folder: 'Descargas' },
                      ]
                        .filter((f) =>
                          f.name.toLowerCase().includes(demoState.filesFilter.toLowerCase())
                        )
                        .map((file) => (
                          <div
                            key={file.name}
                            className="flex items-center justify-between px-3 py-2 text-xs"
                          >
                            <span className="font-medium text-slate-200">{file.name}</span>
                            <span className="font-mono text-slate-400">
                              {file.folder} · {file.size}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {demoState.activeAppPackage === 'com.android.settings' && (
                  <div className="space-y-3 text-xs text-slate-300">
                    <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                      <span>Resolución del Display Secundario</span>
                      <span className="font-mono text-white">
                        {profile.width} × {profile.height}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                      <span>Densidad de Pantalla Virtual</span>
                      <span className="font-mono text-white">{profile.dpi} DPI</span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.03] px-3.5 py-2.5">
                      <span>Pantalla Física del Teléfono</span>
                      <span className="text-emerald-400">Independiente (sin reflejo)</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Modo Simulador Activo · Conectá tu Android por USB para transmitir en vivo</span>
              <span className="font-mono">{profile.maxFps} Hz</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
