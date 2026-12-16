import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  Camera,
  Check,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Layers,
  Loader2,
  Maximize,
  Maximize2,
  Minimize2,
  Minus,
  Monitor,
  Move,
  Play,
  PowerOff,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Usb,
  X,
} from 'lucide-react';
import type {
  CompanionApkAvailability,
  ConnectedDeviceInfo,
  ConnectionMode,
  ConnectionPhase,
  DemoVirtualAppState,
  DisplayTaskBounds,
  PointerAction,
  RemoteDisplayTask,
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
  remoteTasks: RemoteDisplayTask[];
  companionAvailability: CompanionApkAvailability;
  installProgress: number | null;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  containerRef: React.RefObject<HTMLDivElement | null>;
  ripples: TouchRipple[];
  isEmbeddedIframe: boolean;
  webUsbSupported: boolean;
  copiedUrl: boolean;
  onCopyStandaloneUrl: () => void;
  onConnectUsb: () => void;
  onInstallHostedCompanion: () => void;
  onInstallCompanionFile: (file: File) => void;
  onRecheckCompanion: () => void;
  onContinueWithoutCompanion: () => void;
  onReauthorizeProjection: () => void;
  onStartDemo: () => void;
  onDisconnect: () => void;
  onOpenSettings: () => void;
  onTakeSnapshot: () => void;
  onToggleFullscreen: () => void;
  onRefreshTasks: () => void;
  onResizeTask: (taskId: number, bounds: DisplayTaskBounds, forceFreeform?: boolean) => void;
  onMinimizeTask: (taskId: number) => void;
  onRestoreTask: (taskId: number) => void;
  onCloseTask: (taskId: number, packageName: string) => void;
  onPointerAction: (action: PointerAction, normX: number, normY: number) => void;
  onWheelScroll: (normX: number, normY: number, deltaX: number, deltaY: number) => void;
  onKeyInput: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  onBackShortcut: () => void;
  demoState: DemoVirtualAppState;
  onDemoUpdate: (updater: (prev: DemoVirtualAppState) => DemoVirtualAppState) => void;
  onOpenDemoApp: (packageName: string) => void;
}

const PHASE_TITLES: Partial<Record<ConnectionPhase, string>> = {
  requesting_usb: 'Seleccionando dispositivo USB',
  authenticating_adb: 'Autenticando conexión ADB',
  checking_companion: 'Detectando SeconDex Companion APK',
  installing_companion: 'Instalando SeconDex Companion por USB',
  starting_companion: 'Iniciando servicio Companion oculto',
  creating_virtual_display: 'Creando pantalla virtual ADB',
};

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
  remoteTasks,
  companionAvailability,
  installProgress,
  canvasRef,
  containerRef,
  ripples,
  isEmbeddedIframe,
  webUsbSupported,
  copiedUrl,
  onCopyStandaloneUrl,
  onConnectUsb,
  onInstallHostedCompanion,
  onInstallCompanionFile,
  onRecheckCompanion,
  onContinueWithoutCompanion,
  onReauthorizeProjection,
  onStartDemo,
  onDisconnect,
  onOpenSettings,
  onTakeSnapshot,
  onToggleFullscreen,
  onRefreshTasks,
  onResizeTask,
  onMinimizeTask,
  onRestoreTask,
  onCloseTask,
  onPointerAction,
  onWheelScroll,
  onKeyInput,
  onBackShortcut,
  demoState,
  onDemoUpdate,
  onOpenDemoApp,
}) => {
  const isPointerDownRef = useRef(false);
  const apkInputRef = useRef<HTMLInputElement | null>(null);
  const stageWrapperRef = useRef<HTMLDivElement | null>(null);

  const [selectedTaskId, setSelectedTaskId] = useState<number | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [draftBounds, setDraftBounds] = useState<DisplayTaskBounds | null>(null);

  const dispW = metrics?.width || profile.width;
  const dispH = metrics?.height || profile.height;

  const selectedTask =
    remoteTasks.find((t) => t.taskId === selectedTaskId) ??
    remoteTasks.find((t) => !t.isMinimized) ??
    remoteTasks[0] ??
    null;

  useEffect(() => {
    if (editingTaskId !== null && !remoteTasks.some((t) => t.taskId === editingTaskId)) {
      setEditingTaskId(null);
      setDraftBounds(null);
    }
  }, [editingTaskId, remoteTasks]);

  const applyPreset = (
    task: RemoteDisplayTask,
    preset: 'floating' | 'phone' | 'left' | 'right' | 'maximize'
  ) => {
    setSelectedTaskId(task.taskId);
    setEditingTaskId(null);
    setDraftBounds(null);
    if (preset === 'maximize') {
      onResizeTask(task.taskId, { left: 0, top: 0, right: dispW, bottom: dispH }, false);
      return;
    }
    if (preset === 'left') {
      onResizeTask(
        task.taskId,
        { left: 8, top: 8, right: Math.round(dispW / 2) - 4, bottom: dispH - 8 },
        true
      );
      return;
    }
    if (preset === 'right') {
      onResizeTask(
        task.taskId,
        { left: Math.round(dispW / 2) + 4, top: 8, right: dispW - 8, bottom: dispH - 8 },
        true
      );
      return;
    }
    if (preset === 'phone') {
      const w = Math.min(440, Math.round(dispW * 0.45));
      const h = Math.min(680, Math.round(dispH * 0.88));
      const left = Math.round((dispW - w) / 2);
      const top = Math.round((dispH - h) / 2);
      onResizeTask(task.taskId, { left, top, right: left + w, bottom: top + h }, true);
      return;
    }
    const w = Math.max(380, Math.round(dispW * 0.62));
    const h = Math.max(340, Math.round(dispH * 0.78));
    const left = Math.round((dispW - w) / 2);
    const top = Math.round((dispH - h) / 2);
    onResizeTask(task.taskId, { left, top, right: left + w, bottom: top + h }, true);
  };

  const toggleVisualResizeEditor = (task: RemoteDisplayTask) => {
    if (editingTaskId === task.taskId) {
      setEditingTaskId(null);
      setDraftBounds(null);
      return;
    }
    const isFull =
      task.bounds.left <= 6 &&
      task.bounds.top <= 6 &&
      task.bounds.right >= dispW - 6 &&
      task.bounds.bottom >= dispH - 6;
    const initial: DisplayTaskBounds = isFull
      ? {
          left: Math.round(dispW * 0.14),
          top: Math.round(dispH * 0.1),
          right: Math.round(dispW * 0.86),
          bottom: Math.round(dispH * 0.9),
        }
      : { ...task.bounds };
    setSelectedTaskId(task.taskId);
    setEditingTaskId(task.taskId);
    setDraftBounds(initial);
  };

  const startVisualFrameDrag = (
    e: React.PointerEvent<HTMLDivElement>,
    modeDrag: 'move' | 'se' | 'e' | 's' | 'nw'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (!draftBounds || !stageWrapperRef.current || editingTaskId === null) return;
    const stageRect = stageWrapperRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const initial = { ...draftBounds };
    const activeId = editingTaskId;
    let latestBounds = initial;

    const handleMove = (ev: PointerEvent) => {
      const dx = ((ev.clientX - startX) / Math.max(1, stageRect.width)) * dispW;
      const dy = ((ev.clientY - startY) / Math.max(1, stageRect.height)) * dispH;
      const minW = 280;
      const minH = 220;
      let next = { ...initial };

      if (modeDrag === 'move') {
        const w = initial.right - initial.left;
        const h = initial.bottom - initial.top;
        const l = Math.max(0, Math.min(dispW - w, Math.round(initial.left + dx)));
        const t = Math.max(0, Math.min(dispH - h, Math.round(initial.top + dy)));
        next = { left: l, top: t, right: l + w, bottom: t + h };
      } else {
        if (modeDrag === 'se' || modeDrag === 'e') {
          next.right = Math.max(initial.left + minW, Math.min(dispW, Math.round(initial.right + dx)));
        }
        if (modeDrag === 'se' || modeDrag === 's') {
          next.bottom = Math.max(initial.top + minH, Math.min(dispH, Math.round(initial.bottom + dy)));
        }
        if (modeDrag === 'nw') {
          next.left = Math.max(0, Math.min(initial.right - minW, Math.round(initial.left + dx)));
          next.top = Math.max(0, Math.min(initial.bottom - minH, Math.round(initial.top + dy)));
        }
      }
      latestBounds = next;
      setDraftBounds(next);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      onResizeTask(activeId, latestBounds, true);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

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

  const handleApkSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) {
      onInstallCompanionFile(file);
    }
  };

  const isStreamingUsb = mode === 'usb' && phase === 'streaming';
  const isCompanionPrompt = mode === 'usb' && phase === 'companion_missing';
  const isBusyConnecting =
    mode === 'usb' &&
    (phase === 'requesting_usb' ||
      phase === 'authenticating_adb' ||
      phase === 'checking_companion' ||
      phase === 'installing_companion' ||
      phase === 'starting_companion' ||
      phase === 'creating_virtual_display');

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={onKeyInput}
      className="relative flex h-full w-full flex-col bg-[#060911]/95 outline-none"
    >
      <input
        ref={apkInputRef}
        type="file"
        accept=".apk,application/vnd.android.package-archive"
        onChange={handleApkSelected}
        className="hidden"
      />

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
          ) : isCompanionPrompt && deviceInfo ? (
            <span className="truncate font-medium text-amber-200">
              {deviceInfo.manufacturer ? `${deviceInfo.manufacturer} ` : ''}
              {deviceInfo.model} · Companion no detectado
            </span>
          ) : mode === 'demo' ? (
            <span className="truncate font-medium text-slate-100">
              Simulador DeX Multiventana
            </span>
          ) : (
            <span className="truncate text-slate-400">
              Display Virtual ADB Nativo · Companion APK / Sin scrcpy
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
          {isStreamingUsb && deviceInfo?.displayMode === 'companion-hidden' && deviceInfo.companionPublicDisplay !== false && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-300 whitespace-nowrap">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Sin overlay</span>
            </span>
          )}
          {isStreamingUsb && deviceInfo?.displayMode === 'companion-hidden' && deviceInfo.companionPublicDisplay === false && (
            <>
              <button
                type="button"
                onClick={onReauthorizeProjection}
                className="flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/30 whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Autorizar pantalla pública</span>
              </button>
              <button
                type="button"
                onClick={onContinueWithoutCompanion}
                className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                <Layers className="h-3.5 w-3.5 text-amber-300" />
                <span>Overlay ADB</span>
              </button>
            </>
          )}
          {isStreamingUsb && !deviceInfo?.companionInstalled && (
            <button
              type="button"
              onClick={() =>
                companionAvailability.hostedAvailable
                  ? onInstallHostedCompanion()
                  : apkInputRef.current?.click()
              }
              className="flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/30 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Instalar Companion</span>
            </button>
          )}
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

      {/* Android App Windows Bar (Streaming USB only) */}
      {isStreamingUsb && (
        <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-slate-900/75 px-3 text-[11px] text-slate-300">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
            <span className="shrink-0 font-medium text-slate-400">Ventanas:</span>
            {remoteTasks.length === 0 ? (
              <span className="truncate text-slate-500">
                Ninguna app abierta (abrí una desde el Lanzador)
              </span>
            ) : (
              remoteTasks.map((task) => {
                const isSelected = selectedTask?.taskId === task.taskId;
                const w = Math.max(0, task.bounds.right - task.bounds.left);
                const h = Math.max(0, task.bounds.bottom - task.bounds.top);
                return (
                  <button
                    key={task.taskId}
                    type="button"
                    onClick={() => {
                      setSelectedTaskId(task.taskId);
                      if (task.isMinimized) {
                        onRestoreTask(task.taskId);
                      }
                    }}
                    className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-0.5 transition-colors whitespace-nowrap ${
                      task.isMinimized
                        ? 'border-white/10 bg-white/[0.03] text-slate-400 opacity-75 hover:bg-white/10'
                        : isSelected
                        ? 'border-blue-400/50 bg-blue-500/20 text-blue-100'
                        : 'border-white/10 bg-white/[0.06] text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    <AppWindow className="h-3 w-3 shrink-0 text-blue-400" />
                    <span>{task.label}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {task.isMinimized ? 'min' : `${w}×${h}`}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {selectedTask && (
              <>
                <button
                  type="button"
                  title={selectedTask.isMinimized ? 'Restaurar ventana' : 'Minimizar ventana'}
                  onClick={() =>
                    selectedTask.isMinimized
                      ? onRestoreTask(selectedTask.taskId)
                      : onMinimizeTask(selectedTask.taskId)
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-1 text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  {selectedTask.isMinimized ? (
                    <Maximize2 className="h-3 w-3 text-emerald-300" />
                  ) : (
                    <Minus className="h-3 w-3 text-amber-300" />
                  )}
                  <span className="hidden lg:inline">
                    {selectedTask.isMinimized ? 'Restaurar' : 'Minimizar'}
                  </span>
                </button>

                <button
                  type="button"
                  title="Modo Ventana Flotante (62%)"
                  onClick={() => applyPreset(selectedTask, 'floating')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-1 text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <Minimize2 className="h-3 w-3 text-blue-300" />
                  <span className="hidden xl:inline">Ventana</span>
                </button>

                <button
                  type="button"
                  title="Ventana Vertical Móvil"
                  onClick={() => applyPreset(selectedTask, 'phone')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-1 text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <Smartphone className="h-3 w-3 text-slate-300" />
                </button>

                <button
                  type="button"
                  title="Mitad Izquierda"
                  onClick={() => applyPreset(selectedTask, 'left')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-1 text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <Columns2 className="h-3 w-3 text-slate-300" />
                  <span className="text-[10px]">I</span>
                </button>

                <button
                  type="button"
                  title="Mitad Derecha"
                  onClick={() => applyPreset(selectedTask, 'right')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-1 text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <Columns2 className="h-3 w-3 text-slate-300" />
                  <span className="text-[10px]">D</span>
                </button>

                <button
                  type="button"
                  title="Maximizar ventana"
                  onClick={() => applyPreset(selectedTask, 'maximize')}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-1.5 py-1 text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <Maximize className="h-3 w-3 text-slate-300" />
                </button>

                <button
                  type="button"
                  title="Mover o redimensionar manualmente sobre la pantalla"
                  onClick={() => toggleVisualResizeEditor(selectedTask)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 transition-colors whitespace-nowrap ${
                    editingTaskId === selectedTask.taskId
                      ? 'border-blue-400 bg-blue-500/30 text-white'
                      : 'border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/10'
                  }`}
                >
                  <Move className="h-3 w-3 text-blue-300" />
                  <span className="hidden md:inline">
                    {editingTaskId === selectedTask.taskId ? 'Listo' : 'Redimensionar'}
                  </span>
                </button>

                <button
                  type="button"
                  title="Cerrar aplicación"
                  onClick={() => onCloseTask(selectedTask.taskId, selectedTask.packageName)}
                  className="inline-flex items-center justify-center rounded-md border border-red-500/20 bg-red-500/10 p-1 text-red-300 transition-colors hover:bg-red-500/25"
                >
                  <X className="h-3 w-3" />
                </button>
              </>
            )}

            <button
              type="button"
              title="Actualizar lista de ventanas activas"
              onClick={onRefreshTasks}
              className="inline-flex items-center justify-center rounded-md border border-white/10 bg-white/[0.04] p-1 text-slate-300 transition-colors hover:bg-white/10"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* Main viewport canvas area */}
      <div className="relative flex flex-1 min-h-0 items-center justify-center overflow-hidden">
        {/* Real WebUSB Canvas + Visual Resize Frame */}
        <div
          ref={stageWrapperRef}
          className={`relative max-h-full max-w-full items-center justify-center ${
            isStreamingUsb ? 'inline-flex' : 'hidden'
          }`}
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onWheel={handleWheel}
            onContextMenu={(e) => e.preventDefault()}
            className="block max-h-full max-w-full cursor-crosshair select-none outline-none"
          />

          {/* Interactive Window Move / Resize Frame */}
          {editingTaskId !== null && draftBounds && (
            <div className="absolute inset-0 z-20 bg-slate-950/35">
              <div
                style={{
                  left: `${(draftBounds.left / dispW) * 100}%`,
                  top: `${(draftBounds.top / dispH) * 100}%`,
                  width: `${((draftBounds.right - draftBounds.left) / dispW) * 100}%`,
                  height: `${((draftBounds.bottom - draftBounds.top) / dispH) * 100}%`,
                }}
                className="absolute flex flex-col rounded-lg border-2 border-blue-400 bg-blue-500/15 shadow-[0_0_0_1px_rgba(15,23,42,0.8)]"
              >
                <div
                  onPointerDown={(e) => startVisualFrameDrag(e, 'move')}
                  className="flex h-7 shrink-0 cursor-move items-center justify-between gap-2 rounded-t-md bg-blue-600/85 px-2.5 text-[11px] font-medium text-white select-none"
                >
                  <span className="truncate">
                    Arrastrar · {draftBounds.right - draftBounds.left}×
                    {draftBounds.bottom - draftBounds.top}
                  </span>
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => {
                      setEditingTaskId(null);
                      setDraftBounds(null);
                    }}
                    className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] hover:bg-white/30"
                  >
                    Listo
                  </button>
                </div>

                {/* Top-left resize handle */}
                <div
                  onPointerDown={(e) => startVisualFrameDrag(e, 'nw')}
                  className="absolute -left-1.5 -top-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full border border-white bg-blue-500"
                />
                {/* Right edge resize handle */}
                <div
                  onPointerDown={(e) => startVisualFrameDrag(e, 'e')}
                  className="absolute inset-y-3 -right-1 w-2 cursor-ew-resize"
                />
                {/* Bottom edge resize handle */}
                <div
                  onPointerDown={(e) => startVisualFrameDrag(e, 's')}
                  className="absolute inset-x-3 -bottom-1 h-2 cursor-ns-resize"
                />
                {/* Bottom-right corner resize handle */}
                <div
                  onPointerDown={(e) => startVisualFrameDrag(e, 'se')}
                  className="absolute -bottom-1.5 -right-1.5 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-blue-500 shadow"
                />
              </div>
            </div>
          )}
        </div>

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
        {mode === 'usb' && !isStreamingUsb && !isBusyConnecting && !isCompanionPrompt && (
          <div className="dex-scrollbar flex h-full w-full items-center justify-center overflow-y-auto p-6">
            <div className="w-full max-w-xl space-y-5">
              <div className="space-y-2">
                <h3 className="font-display text-2xl font-semibold tracking-tight text-white [text-wrap:balance]">
                  Pantalla Virtual Secundaria por USB (ADB Nativo)
                </h3>
                <p className="text-sm leading-relaxed text-slate-300">
                  Al conectar por USB, SeconDex verifica si <span className="font-mono text-slate-100">com.secondex.companion</span> está instalado para iniciar una pantalla virtual oculta sin miniatura en el teléfono, u ofrece instalarlo directamente.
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

        {/* Companion Missing — Interactive Offer to Install */}
        {isCompanionPrompt && (
          <div className="dex-scrollbar flex h-full w-full items-center justify-center overflow-y-auto p-6">
            <div className="w-full max-w-xl space-y-5 rounded-2xl border border-amber-400/25 bg-slate-900/80 p-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    {deviceInfo
                      ? `${deviceInfo.manufacturer ? `${deviceInfo.manufacturer} ` : ''}${deviceInfo.model} · Android ${deviceInfo.androidVersion}`
                      : 'Dispositivo conectado por ADB'}
                  </span>
                </div>
                <h3 className="font-display text-xl font-semibold text-white">
                  {deviceInfo?.companionUpdateRequired
                    ? `Actualización requerida para SeconDex Companion (v1.6.0)`
                    : 'SeconDex Companion APK no está instalado'}
                </h3>
                <p className="text-sm leading-relaxed text-slate-300">
                  {deviceInfo?.companionUpdateRequired ? (
                    <>
                      Tenés instalada la versión <span className="font-mono text-slate-100">v{deviceInfo.companionVersion || '1.5.0'}</span>. Actualizá a <span className="font-mono text-slate-100">v1.6.0</span> para abrir aplicaciones directamente en ventanas flotantes, minimizarlas y cambiarles el tamaño desde SeconDex.
                    </>
                  ) : (
                    <>
                      No se detectó <span className="font-mono text-slate-100">com.secondex.companion</span> en el teléfono. Instalar el servicio permite crear una pantalla virtual oculta sin que Android dibuje una ventana miniatura sobre la pantalla física del dispositivo.
                    </>
                  )}
                </p>
              </div>

              {errorMessage && (
                <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-950/40 p-3 text-xs text-red-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {!companionAvailability.hostedAvailable && (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-relaxed text-slate-300">
                  El servidor actual no incluye un APK precompilado en <span className="font-mono text-slate-100">public/secondex-companion.apk</span>. Podés compilar <span className="font-mono text-slate-100">android-companion/</span> con Gradle o Android Studio y seleccionar el archivo <span className="font-mono text-slate-100">.apk</span> aquí para instalarlo directo por USB.
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                {companionAvailability.hostedAvailable && (
                  <button
                    type="button"
                    onClick={onInstallHostedCompanion}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {deviceInfo?.companionUpdateRequired
                        ? 'Actualizar SeconDex Companion por USB (v1.6.0)'
                        : 'Instalar SeconDex Companion por USB'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => apkInputRef.current?.click()}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap ${
                    companionAvailability.hostedAvailable
                      ? 'border border-white/15 bg-white/[0.06] text-slate-100 hover:bg-white/10'
                      : 'bg-blue-600 text-white hover:bg-blue-500'
                  }`}
                >
                  <FolderOpen className="h-4 w-4" />
                  <span>Seleccionar e Instalar APK por USB</span>
                </button>

                <button
                  type="button"
                  onClick={onRecheckCompanion}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>Verificar de nuevo</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                <button
                  type="button"
                  onClick={onContinueWithoutCompanion}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <Layers className="h-3.5 w-3.5 text-amber-300" />
                  <span>Continuar sin Companion (Modo Overlay ADB)</span>
                </button>

                <button
                  type="button"
                  onClick={onDisconnect}
                  className="rounded-lg px-3 py-2 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/15"
                >
                  Cancelar y desconectar
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Connecting / Checking / Installing / Starting State */}
        {isBusyConnecting && (
          <div className="flex flex-col items-center justify-center gap-4 p-8 text-center">
            <Loader2 className="h-9 w-9 animate-spin text-blue-400" />
            <div className="max-w-md space-y-2">
              <p className="font-display text-base font-semibold text-white">
                {PHASE_TITLES[phase] || 'Inicializando Pantalla Virtual USB'}
              </p>
              <p className="text-sm text-slate-300">{phaseDetail}</p>
              {phase === 'installing_companion' && installProgress !== null && (
                <div className="mx-auto mt-2 w-64 space-y-1">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-200"
                      style={{ width: `${Math.min(100, Math.max(0, installProgress))}%` }}
                    />
                  </div>
                  <p className="font-mono text-[11px] text-slate-400">{installProgress}%</p>
                </div>
              )}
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
