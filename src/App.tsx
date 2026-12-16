import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Keyboard,
  Monitor,
  MousePointer2,
  SlidersHorizontal,
} from 'lucide-react';
import {
  AndroidKey,
  type AndroidAppEntry,
  type AndroidKeyCodeValue,
  type CaptureEntry,
  type CompanionApkAvailability,
  type ConnectedDeviceInfo,
  type ConnectionMode,
  type ConnectionPhase,
  type DemoVirtualAppState,
  type DisplayTaskBounds,
  type FloatingWindowState,
  type PointerAction,
  type RemoteDisplayTask,
  type StreamMetrics,
  type TouchRipple,
  type VirtualDisplayProfile,
  type WindowId,
} from './types/secondex';
import { ConnectionSettingsContent } from './components/ConnectionSettingsContent';
import { DexAppLauncher } from './components/DexAppLauncher';
import { DexTaskbar } from './components/DexTaskbar';
import { FloatingWindow } from './components/FloatingWindow';
import { TrackpadPanel } from './components/TrackpadPanel';
import { CapturesPanel, ClipboardPanel } from './components/UtilityPanels';
import { VirtualKeyboardPanel } from './components/VirtualKeyboardPanel';
import { VirtualMonitorViewport } from './components/VirtualMonitorViewport';
import {
  createInitialWindows,
  DEFAULT_DEMO_APPS,
  VIRTUAL_DISPLAY_PROFILES,
  WALLPAPER_URL,
} from './data/presets';
import {
  checkHostedCompanionApk,
  COMPANION_HOSTED_APK_URL,
  isWebUsbEnvironmentSupported,
  mapBrowserKeyToAndroid,
  UsbVirtualDisplaySession,
} from './services/usbVirtualDisplay';

const PROFILE_STORAGE_KEY = 'secondex.virtualDisplayProfile.v1';

export default function App() {
  const [windows, setWindows] = useState<Record<WindowId, FloatingWindowState>>(() =>
    createInitialWindows(
      typeof window !== 'undefined' ? window.innerWidth : 1440,
      typeof window !== 'undefined' ? window.innerHeight : 900
    )
  );
  const [focusedWindow, setFocusedWindow] = useState<WindowId>('virtual-monitor');
  const zCounterRef = useRef(30);

  const [profile, setProfile] = useState<VirtualDisplayProfile>(() => {
    try {
      const saved = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<VirtualDisplayProfile>;
        return {
          ...VIRTUAL_DISPLAY_PROFILES[0],
          ...parsed,
          forceFreeform: parsed.forceFreeform ?? true,
        };
      }
    } catch {
      // ignore storage errors
    }
    return VIRTUAL_DISPLAY_PROFILES[0];
  });

  const [mode, setMode] = useState<ConnectionMode>('usb');
  const [phase, setPhase] = useState<ConnectionPhase>('disconnected');
  const [phaseDetail, setPhaseDetail] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deviceInfo, setDeviceInfo] = useState<ConnectedDeviceInfo | null>(null);
  const [metrics, setMetrics] = useState<StreamMetrics | null>(null);
  const [remoteTasks, setRemoteTasks] = useState<RemoteDisplayTask[]>([]);
  const [apps, setApps] = useState<AndroidAppEntry[]>(DEFAULT_DEMO_APPS);
  const [isLauncherOpen, setIsLauncherOpen] = useState(false);
  const [deviceClipboard, setDeviceClipboard] = useState('');
  const [captures, setCaptures] = useState<CaptureEntry[]>([]);
  const [ripples, setRipples] = useState<TouchRipple[]>([]);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [wallpaperFailed, setWallpaperFailed] = useState(false);
  const [installProgress, setInstallProgress] = useState<number | null>(null);
  const [companionAvailability, setCompanionAvailability] = useState<CompanionApkAvailability>({
    hostedAvailable: false,
    hostedUrl: COMPANION_HOSTED_APK_URL,
    sizeBytes: null,
  });

  const [demoState, setDemoState] = useState<DemoVirtualAppState>({
    windows: [
      {
        id: 'demo-browser',
        packageName: 'com.android.chrome',
        title: 'Navegador Web',
        x: 120,
        y: 28,
        width: 440,
        height: 310,
        isMinimized: false,
        isMaximized: false,
        zIndex: 11,
      },
      {
        id: 'demo-notes',
        packageName: 'com.google.android.apps.docs',
        title: 'Notas y Docs',
        x: 420,
        y: 80,
        width: 390,
        height: 290,
        isMinimized: false,
        isMaximized: false,
        zIndex: 12,
      },
    ],
    focusedWindowId: 'demo-notes',
    isDrawerOpen: false,
    notesText:
      'Notas rápidas en la pantalla virtual secundaria.\nPodés mover, redimensionar, minimizar, maximizar o cerrar cualquier ventana.',
    browserUrl: 'https://secondex.local/virtual-display',
    terminalLines: [
      'SeconDex Virtual Display Shell',
      'Display #2 asignado · 1920x1080 @ 160 DPI (Freeform)',
    ],
    calculatorExpr: '',
    calculatorResult: '0',
    filesFilter: '',
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const monitorContainerRef = useRef<HTMLDivElement | null>(null);
  const usbSessionRef = useRef<UsbVirtualDisplaySession | null>(null);
  const rippleIdRef = useRef(1);

  const envCheck = useMemo(() => isWebUsbEnvironmentSupported(), []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore
    }
  }, [profile]);

  useEffect(() => {
    void checkHostedCompanionApk().then(setCompanionAvailability);
    return () => {
      void usbSessionRef.current?.disconnect();
    };
  }, []);

  const focusWindow = useCallback((id: WindowId) => {
    zCounterRef.current += 1;
    const nextZ = zCounterRef.current;
    setFocusedWindow(id);
    setWindows((prev) => ({
      ...prev,
      [id]: { ...prev[id], zIndex: nextZ, isMinimized: false },
    }));
  }, []);

  const openWindow = useCallback((id: WindowId) => {
    zCounterRef.current += 1;
    const nextZ = zCounterRef.current;
    setFocusedWindow(id);
    setWindows((prev) => ({
      ...prev,
      [id]: { ...prev[id], isOpen: true, isMinimized: false, zIndex: nextZ },
    }));
  }, []);

  const toggleWindow = useCallback(
    (id: WindowId) => {
      setWindows((prev) => {
        const win = prev[id];
        if (!win.isOpen || win.isMinimized) {
          zCounterRef.current += 1;
          setFocusedWindow(id);
          return {
            ...prev,
            [id]: { ...win, isOpen: true, isMinimized: false, zIndex: zCounterRef.current },
          };
        }
        return {
          ...prev,
          [id]: { ...win, isMinimized: true },
        };
      });
    },
    []
  );

  const handleTaskbarWindowClick = useCallback(
    (id: WindowId) => {
      setWindows((prev) => {
        const win = prev[id];
        if (win.isMinimized || focusedWindow !== id) {
          zCounterRef.current += 1;
          setFocusedWindow(id);
          return {
            ...prev,
            [id]: { ...win, isOpen: true, isMinimized: false, zIndex: zCounterRef.current },
          };
        }
        return {
          ...prev,
          [id]: { ...win, isMinimized: true },
        };
      });
    },
    [focusedWindow]
  );

  const moveWindow = useCallback((id: WindowId, x: number, y: number) => {
    setWindows((prev) => ({
      ...prev,
      [id]: { ...prev[id], x, y },
    }));
  }, []);

  const resizeWindow = useCallback(
    (id: WindowId, x: number, y: number, width: number, height: number) => {
      setWindows((prev) => ({
        ...prev,
        [id]: { ...prev[id], x, y, width, height },
      }));
    },
    []
  );

  const minimizeWindow = useCallback((id: WindowId) => {
    setWindows((prev) => ({
      ...prev,
      [id]: { ...prev[id], isMinimized: true },
    }));
  }, []);

  const toggleMaximizeWindow = useCallback((id: WindowId) => {
    setWindows((prev) => ({
      ...prev,
      [id]: { ...prev[id], isMaximized: !prev[id].isMaximized },
    }));
  }, []);

  const closeWindow = useCallback((id: WindowId) => {
    setWindows((prev) => ({
      ...prev,
      [id]: { ...prev[id], isOpen: false, isMaximized: false },
    }));
  }, []);

  const spawnRipple = useCallback((normX: number, normY: number, kind: 'tap' | 'right-click') => {
    const id = rippleIdRef.current++;
    setRipples((prev) => [...prev, { id, xPct: normX * 100, yPct: normY * 100, kind }]);
    window.setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 550);
  }, []);

  const handleDisconnect = useCallback(async () => {
    await usbSessionRef.current?.disconnect();
    usbSessionRef.current = null;
    setMode('usb');
    setPhase('disconnected');
    setPhaseDetail('');
    setErrorMessage(null);
    setInstallProgress(null);
    setDeviceInfo(null);
    setMetrics(null);
    setRemoteTasks([]);
    setApps(DEFAULT_DEMO_APPS);
  }, []);

  const handleConnectUsb = useCallback(async () => {
    if (!canvasRef.current) return;
    await usbSessionRef.current?.disconnect();
    setMode('usb');
    setErrorMessage(null);
    setInstallProgress(null);
    setMetrics(null);
    setRemoteTasks([]);
    openWindow('virtual-monitor');

    const session = new UsbVirtualDisplaySession();
    usbSessionRef.current = session;

    try {
      await session.connectAndStartVirtualDisplay(canvasRef.current, profile, {
        onPhaseChange: (nextPhase, detail) => {
          setPhase(nextPhase);
          if (detail !== undefined) setPhaseDetail(detail);
        },
        onDeviceInfo: (info) => setDeviceInfo(info),
        onAppsDiscovered: (discovered) => {
          if (discovered.length > 0) setApps(discovered);
        },
        onTasksChanged: (tasks) => setRemoteTasks(tasks),
        onMetrics: (m) => setMetrics(m),
        onClipboardFromDevice: (text) => {
          setDeviceClipboard(text);
          showToast('Portapapeles actualizado desde el dispositivo');
        },
        onError: (msg) => {
          setErrorMessage(msg);
          setPhase('error');
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setPhase('disconnected');
      setPhaseDetail('');
    }
  }, [openWindow, profile, showToast]);

  const handleInstallHostedCompanion = useCallback(async () => {
    if (!usbSessionRef.current) return;
    setErrorMessage(null);
    setInstallProgress(0);
    try {
      const success = await usbSessionRef.current.installCompanionFromHostedUrl((pct) =>
        setInstallProgress(pct)
      );
      if (success) {
        showToast('SeconDex Companion instalado y pantalla oculta iniciada');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setPhase((prev) => (prev === 'installing_companion' ? 'companion_missing' : prev));
      showToast('No se pudo instalar el Companion APK');
    } finally {
      setInstallProgress(null);
    }
  }, [showToast]);

  const handleInstallCompanionFile = useCallback(
    async (file: File) => {
      if (!usbSessionRef.current) return;
      setErrorMessage(null);
      setInstallProgress(0);
      try {
        const success = await usbSessionRef.current.installCompanionFromFile(file, (pct) =>
          setInstallProgress(pct)
        );
        if (success) {
          showToast('SeconDex Companion instalado e iniciado automáticamente');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMessage(msg);
        setPhase((prev) => (prev === 'installing_companion' ? 'companion_missing' : prev));
        showToast('Error al instalar el archivo APK por USB');
      } finally {
        setInstallProgress(null);
      }
    },
    [showToast]
  );

  const handleRecheckCompanion = useCallback(async () => {
    if (!usbSessionRef.current) return;
    setErrorMessage(null);
    try {
      const found = await usbSessionRef.current.recheckCompanionAndStart();
      if (found) {
        showToast('Companion detectado e iniciado automáticamente');
      } else {
        showToast('com.secondex.companion aún no está instalado');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setPhase('companion_missing');
    }
  }, [showToast]);

  const handleContinueWithoutCompanion = useCallback(async () => {
    if (!usbSessionRef.current) return;
    setErrorMessage(null);
    try {
      await usbSessionRef.current.continueWithOverlayDisplay();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setPhase('disconnected');
      setPhaseDetail('');
    }
  }, []);

  const handleReauthorizeProjection = useCallback(async () => {
    if (!usbSessionRef.current) return;
    setErrorMessage(null);
    try {
      await usbSessionRef.current.reauthorizeCompanionProjection();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      showToast('No se pudo reautorizar la proyección pública');
    }
  }, [showToast]);

  const handleStartDemo = useCallback(() => {
    void usbSessionRef.current?.disconnect();
    usbSessionRef.current = null;
    setErrorMessage(null);
    setMode('demo');
    setPhase('disconnected');
    setRemoteTasks([]);
    setApps(DEFAULT_DEMO_APPS);
    openWindow('virtual-monitor');
    showToast('Simulador de pantalla virtual DeX iniciado');
  }, [openWindow, showToast]);

  const handleRefreshRemoteTasks = useCallback(() => {
    void usbSessionRef.current?.refreshDisplayTasks();
  }, []);

  const handleResizeRemoteTask = useCallback(
    (taskId: number, bounds: DisplayTaskBounds, forceFreeform: boolean = true) => {
      void usbSessionRef.current?.resizeTask(taskId, bounds, forceFreeform);
    },
    []
  );

  const handleMinimizeRemoteTask = useCallback(
    (taskId: number) => {
      void usbSessionRef.current?.minimizeTask(taskId);
      showToast('Ventana minimizada en la pantalla virtual');
    },
    [showToast]
  );

  const handleRestoreRemoteTask = useCallback(
    (taskId: number) => {
      void usbSessionRef.current?.restoreTask(taskId);
    },
    []
  );

  const handleCloseRemoteTask = useCallback(
    (taskId: number, packageName: string) => {
      void usbSessionRef.current?.closeTask(taskId, packageName);
      showToast('Aplicación cerrada en el display virtual');
    },
    [showToast]
  );

  const handlePointerAction = useCallback(
    (action: PointerAction, normX: number, normY: number) => {
      if (action === 'down') {
        spawnRipple(normX, normY, 'tap');
      }
      if (mode === 'usb' && phase === 'streaming') {
        void usbSessionRef.current?.injectPointer(action, normX, normY);
      }
    },
    [mode, phase, spawnRipple]
  );

  const handleWheelScroll = useCallback(
    (normX: number, normY: number, deltaX: number, deltaY: number) => {
      if (mode === 'usb' && phase === 'streaming') {
        const sx = Math.max(-1, Math.min(1, -deltaX / 120));
        const sy = Math.max(-1, Math.min(1, -deltaY / 120));
        void usbSessionRef.current?.injectScroll(normX, normY, sx, sy);
      }
    },
    [mode, phase]
  );

  const handleGestureSwipe = useCallback(
    (fromX: number, fromY: number, toX: number, toY: number) => {
      spawnRipple(fromX, fromY, 'tap');
      if (mode === 'usb' && phase === 'streaming') {
        void usbSessionRef.current?.injectGestureSwipe(fromX, fromY, toX, toY);
      } else if (mode === 'demo') {
        showToast('Gesto táctil enviado al display virtual');
      }
    },
    [mode, phase, showToast, spawnRipple]
  );

  const openDemoApp = useCallback((packageName: string) => {
    const labels: Record<string, string> = {
      'com.android.chrome': 'Navegador Web',
      'com.google.android.apps.docs': 'Notas y Docs',
      'com.termux': 'Terminal ADB',
      'com.sec.android.app.myfiles': 'Archivos',
      'com.google.android.calculator': 'Calculadora',
      'com.android.settings': 'Ajustes del Display',
    };
    setDemoState((prev) => {
      const existing = prev.windows.find((w) => w.packageName === packageName);
      const maxZ = prev.windows.reduce((acc, w) => Math.max(acc, w.zIndex), 10);
      if (existing) {
        return {
          ...prev,
          focusedWindowId: existing.id,
          windows: prev.windows.map((w) =>
            w.id === existing.id ? { ...w, isMinimized: false, zIndex: maxZ + 1 } : w
          ),
        };
      }
      const offset = (prev.windows.length % 5) * 32;
      const nextId = `demo-${Date.now()}`;
      return {
        ...prev,
        focusedWindowId: nextId,
        windows: [
          ...prev.windows,
          {
            id: nextId,
            packageName,
            title: labels[packageName] || packageName.split('.').pop() || 'App',
            x: 130 + offset,
            y: 34 + offset,
            width: 420,
            height: 300,
            isMinimized: false,
            isMaximized: false,
            zIndex: maxZ + 1,
          },
        ],
      };
    });
  }, []);

  const handleTypeText = useCallback(
    (text: string) => {
      if (mode === 'usb' && phase === 'streaming') {
        void usbSessionRef.current?.injectText(text);
        return;
      }
      if (mode === 'demo') {
        setDemoState((prev) => {
          const focused = prev.windows.find((w) => w.id === prev.focusedWindowId);
          const pkg = focused?.packageName;
          if (pkg === 'com.google.android.apps.docs') {
            return { ...prev, notesText: prev.notesText + text };
          }
          if (pkg === 'com.android.chrome') {
            return { ...prev, browserUrl: prev.browserUrl + text };
          }
          return prev;
        });
      }
    },
    [mode, phase]
  );

  const handleSendKeyCode = useCallback(
    (keyCode: AndroidKeyCodeValue) => {
      if (mode === 'usb' && phase === 'streaming') {
        void usbSessionRef.current?.injectKeyCode(keyCode);
        return;
      }
      if (mode === 'demo') {
        if (keyCode === AndroidKey.Backspace) {
          setDemoState((prev) => {
            const focused = prev.windows.find((w) => w.id === prev.focusedWindowId);
            const pkg = focused?.packageName;
            if (pkg === 'com.google.android.apps.docs') {
              return { ...prev, notesText: prev.notesText.slice(0, -1) };
            }
            if (pkg === 'com.android.chrome') {
              return { ...prev, browserUrl: prev.browserUrl.slice(0, -1) };
            }
            return prev;
          });
        } else if (keyCode === AndroidKey.Enter) {
          setDemoState((prev) => {
            const focused = prev.windows.find((w) => w.id === prev.focusedWindowId);
            return focused?.packageName === 'com.google.android.apps.docs'
              ? { ...prev, notesText: prev.notesText + '\n' }
              : prev;
          });
        } else if (keyCode === AndroidKey.Back) {
          setDemoState((prev) => ({
            ...prev,
            windows: prev.windows.map((w) =>
              w.id === prev.focusedWindowId ? { ...w, isMinimized: true } : w
            ),
          }));
        } else if (keyCode === AndroidKey.Home) {
          setDemoState((prev) => ({
            ...prev,
            isDrawerOpen: !prev.isDrawerOpen,
          }));
        }
      }
    },
    [mode, phase]
  );

  const handleMonitorKeyInput = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (mode !== 'usb' || phase !== 'streaming') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const mapped = mapBrowserKeyToAndroid(e.key);
      if (mapped !== null) {
        e.preventDefault();
        void usbSessionRef.current?.injectKeyCode(mapped);
      } else if (e.key.length === 1) {
        e.preventDefault();
        void usbSessionRef.current?.injectText(e.key);
      }
    },
    [mode, phase]
  );

  const handleLaunchAndroidApp = useCallback(
    (packageName: string) => {
      openWindow('virtual-monitor');
      if (mode === 'usb' && phase === 'streaming') {
        void usbSessionRef.current?.startApp(packageName, profile.forceFreeform);
        showToast(`Abriendo ${packageName} en pantalla virtual`);
      } else {
        if (mode !== 'demo') {
          setMode('demo');
        }
        openDemoApp(packageName);
        showToast(`Ventana abierta en pantalla virtual simulada`);
      }
    },
    [mode, openDemoApp, openWindow, phase, profile.forceFreeform, showToast]
  );

  const handleTakeSnapshot = useCallback(async () => {
    if (mode === 'usb' && phase === 'streaming') {
      const blob = await usbSessionRef.current?.captureSnapshot();
      const targetCanvas = canvasRef.current;
      let dataUrl = '';
      if (blob) {
        dataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(blob);
        });
      } else if (targetCanvas) {
        dataUrl = targetCanvas.toDataURL('image/png');
      }
      if (dataUrl) {
        const entry: CaptureEntry = {
          id: `${Date.now()}`,
          dataUrl,
          width: metrics?.width || profile.width,
          height: metrics?.height || profile.height,
          timestamp: Date.now(),
          sourceLabel: deviceInfo?.model || 'Display Virtual USB',
        };
        setCaptures((prev) => [entry, ...prev].slice(0, 16));
        openWindow('captures');
        showToast('Captura guardada');
      }
      return;
    }

    if (mode === 'demo') {
      const offscreen = document.createElement('canvas');
      offscreen.width = 960;
      offscreen.height = 540;
      const ctx = offscreen.getContext('2d');
      if (ctx) {
        const grad = ctx.createLinearGradient(0, 0, 960, 540);
        grad.addColorStop(0, '#0B1221');
        grad.addColorStop(1, '#152544');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 960, 540);
        ctx.fillStyle = '#F8FAFC';
        ctx.font = '600 28px Outfit, sans-serif';
        ctx.fillText('SeconDex · Pantalla Virtual Secundaria', 48, 86);
        ctx.fillStyle = '#94A3B8';
        ctx.font = '18px JetBrains Mono, monospace';
        ctx.fillText(
          `Display #2 · ${profile.width}x${profile.height} @ ${profile.dpi} DPI · ${demoState.windows.length} ventanas`,
          48,
          128
        );
        const entry: CaptureEntry = {
          id: `${Date.now()}`,
          dataUrl: offscreen.toDataURL('image/png'),
          width: profile.width,
          height: profile.height,
          timestamp: Date.now(),
          sourceLabel: 'Simulador DeX',
        };
        setCaptures((prev) => [entry, ...prev].slice(0, 16));
        openWindow('captures');
        showToast('Captura del simulador guardada');
      }
    }
  }, [demoState.windows.length, deviceInfo?.model, metrics?.height, metrics?.width, mode, openWindow, phase, profile.dpi, profile.height, profile.width, showToast]);

  const handleToggleFullscreen = useCallback(() => {
    const el = monitorContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen().catch(() => undefined);
    }
  }, []);

  const handleCopyUrl = useCallback(async () => {
    await navigator.clipboard.writeText(window.location.href).catch(() => undefined);
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 2000);
  }, []);

  const desktopShortcuts: {
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    action: () => void;
  }[] = [
    {
      id: 'shortcut-monitor',
      label: 'Monitor Virtual',
      icon: Monitor,
      action: () => openWindow('virtual-monitor'),
    },
    {
      id: 'shortcut-launcher',
      label: 'Apps del Teléfono',
      icon: AppWindow,
      action: () => setIsLauncherOpen(true),
    },
    {
      id: 'shortcut-keyboard',
      label: 'Teclado Virtual',
      icon: Keyboard,
      action: () => openWindow('keyboard'),
    },
    {
      id: 'shortcut-trackpad',
      label: 'Trackpad Táctil',
      icon: MousePointer2,
      action: () => openWindow('trackpad'),
    },
    {
      id: 'shortcut-usb',
      label: 'Perfil y USB',
      icon: SlidersHorizontal,
      action: () => openWindow('connection'),
    },
  ];

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#080C14] text-slate-100">
      {/* Translucent DeX Atmospheric Wallpaper */}
      {!wallpaperFailed ? (
        <img
          src={WALLPAPER_URL}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setWallpaperFailed(true)}
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover opacity-85"
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(59,130,246,0.22),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(30,58,138,0.25),_transparent_55%)]"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050810]/70 via-transparent to-[#050810]/30"
      />

      {/* Brand Wordmark Top-Left & Desktop Shortcuts */}
      <div className="relative z-10 flex h-[calc(100vh-56px)] w-full flex-col justify-between p-5 pointer-events-none">
        <div className="flex items-center justify-between">
          <span className="font-display text-lg font-semibold tracking-tight text-white/90 select-none">
            SeconDex
          </span>
        </div>

        <nav
          aria-label="Accesos directos del escritorio"
          className="my-auto flex w-24 flex-col gap-3 pointer-events-auto"
        >
          {desktopShortcuts.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.action}
                className="group flex flex-col items-center gap-1.5 rounded-xl p-2 text-center transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <div className="dex-glass flex h-11 w-11 items-center justify-center rounded-2xl text-slate-100 transition-transform duration-150 group-hover:scale-105">
                  <Icon className="h-5 w-5 text-blue-300" />
                </div>
                <span className="text-[11px] font-medium leading-tight text-slate-200 drop-shadow">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        <div />
      </div>

      {/* Floating Windows Layer */}
      <FloatingWindow
        win={windows['virtual-monitor']}
        isFocused={focusedWindow === 'virtual-monitor'}
        onFocus={focusWindow}
        onMove={moveWindow}
        onResize={resizeWindow}
        onMinimize={minimizeWindow}
        onToggleMaximize={toggleMaximizeWindow}
        onClose={closeWindow}
      >
        <VirtualMonitorViewport
          mode={mode}
          phase={phase}
          phaseDetail={phaseDetail}
          errorMessage={errorMessage}
          profile={profile}
          profiles={VIRTUAL_DISPLAY_PROFILES}
          onSelectProfile={setProfile}
          deviceInfo={deviceInfo}
          metrics={metrics}
          remoteTasks={remoteTasks}
          companionAvailability={companionAvailability}
          installProgress={installProgress}
          canvasRef={canvasRef}
          containerRef={monitorContainerRef}
          ripples={ripples}
          isEmbeddedIframe={envCheck.isEmbeddedIframe}
          webUsbSupported={envCheck.supported}
          copiedUrl={copiedUrl}
          onCopyStandaloneUrl={handleCopyUrl}
          onConnectUsb={() => void handleConnectUsb()}
          onInstallHostedCompanion={() => void handleInstallHostedCompanion()}
          onInstallCompanionFile={(file) => void handleInstallCompanionFile(file)}
          onRecheckCompanion={() => void handleRecheckCompanion()}
          onContinueWithoutCompanion={() => void handleContinueWithoutCompanion()}
          onReauthorizeProjection={() => void handleReauthorizeProjection()}
          onStartDemo={handleStartDemo}
          onDisconnect={() => void handleDisconnect()}
          onOpenSettings={() => openWindow('connection')}
          onTakeSnapshot={() => void handleTakeSnapshot()}
          onToggleFullscreen={handleToggleFullscreen}
          onRefreshTasks={handleRefreshRemoteTasks}
          onResizeTask={handleResizeRemoteTask}
          onMinimizeTask={handleMinimizeRemoteTask}
          onRestoreTask={handleRestoreRemoteTask}
          onCloseTask={handleCloseRemoteTask}
          onPointerAction={handlePointerAction}
          onWheelScroll={handleWheelScroll}
          onKeyInput={handleMonitorKeyInput}
          onBackShortcut={() => handleSendKeyCode(AndroidKey.Back)}
          demoState={demoState}
          onDemoUpdate={setDemoState}
          onOpenDemoApp={openDemoApp}
        />
      </FloatingWindow>

      <FloatingWindow
        win={windows.connection}
        isFocused={focusedWindow === 'connection'}
        onFocus={focusWindow}
        onMove={moveWindow}
        onResize={resizeWindow}
        onMinimize={minimizeWindow}
        onToggleMaximize={toggleMaximizeWindow}
        onClose={closeWindow}
      >
        <ConnectionSettingsContent
          mode={mode}
          phase={phase}
          profile={profile}
          profiles={VIRTUAL_DISPLAY_PROFILES}
          deviceInfo={deviceInfo}
          companionAvailability={companionAvailability}
          onUpdateProfile={setProfile}
          onConnectUsb={() => void handleConnectUsb()}
          onStartDemo={handleStartDemo}
          onDisconnect={() => void handleDisconnect()}
          onInstallHostedCompanion={() => void handleInstallHostedCompanion()}
          onInstallCompanionFile={(file) => void handleInstallCompanionFile(file)}
          onRecheckCompanion={() => void handleRecheckCompanion()}
        />
      </FloatingWindow>

      <FloatingWindow
        win={windows.keyboard}
        isFocused={focusedWindow === 'keyboard'}
        onFocus={focusWindow}
        onMove={moveWindow}
        onResize={resizeWindow}
        onMinimize={minimizeWindow}
        onToggleMaximize={toggleMaximizeWindow}
        onClose={closeWindow}
      >
        <VirtualKeyboardPanel
          onTypeText={handleTypeText}
          onSendKeyCode={handleSendKeyCode}
        />
      </FloatingWindow>

      <FloatingWindow
        win={windows.trackpad}
        isFocused={focusedWindow === 'trackpad'}
        onFocus={focusWindow}
        onMove={moveWindow}
        onResize={resizeWindow}
        onMinimize={minimizeWindow}
        onToggleMaximize={toggleMaximizeWindow}
        onClose={closeWindow}
      >
        <TrackpadPanel
          onPointerAction={handlePointerAction}
          onScroll={handleWheelScroll}
          onGestureSwipe={handleGestureSwipe}
          onNavAction={(nav) => {
            if (nav === 'back') handleSendKeyCode(AndroidKey.Back);
            if (nav === 'home') handleSendKeyCode(AndroidKey.Home);
            if (nav === 'recents') handleSendKeyCode(AndroidKey.AppSwitch);
          }}
        />
      </FloatingWindow>

      <FloatingWindow
        win={windows.clipboard}
        isFocused={focusedWindow === 'clipboard'}
        onFocus={focusWindow}
        onMove={moveWindow}
        onResize={resizeWindow}
        onMinimize={minimizeWindow}
        onToggleMaximize={toggleMaximizeWindow}
        onClose={closeWindow}
      >
        <ClipboardPanel
          deviceClipboard={deviceClipboard}
          onSendClipboardToDevice={(text) => {
            if (mode === 'usb' && phase === 'streaming') {
              void usbSessionRef.current?.setDeviceClipboard(text);
              showToast('Texto enviado al portapapeles del teléfono');
            } else {
              setDeviceClipboard(text);
              showToast('Texto copiado en el portapapeles virtual');
            }
          }}
        />
      </FloatingWindow>

      <FloatingWindow
        win={windows.captures}
        isFocused={focusedWindow === 'captures'}
        onFocus={focusWindow}
        onMove={moveWindow}
        onResize={resizeWindow}
        onMinimize={minimizeWindow}
        onToggleMaximize={toggleMaximizeWindow}
        onClose={closeWindow}
      >
        <CapturesPanel
          captures={captures}
          onDeleteCapture={(id) =>
            setCaptures((prev) => prev.filter((item) => item.id !== id))
          }
          onTakeSnapshot={() => void handleTakeSnapshot()}
        />
      </FloatingWindow>

      {/* DeX App Launcher Drawer */}
      <DexAppLauncher
        isOpen={isLauncherOpen}
        apps={apps}
        onClose={() => setIsLauncherOpen(false)}
        onLaunchAndroidApp={handleLaunchAndroidApp}
        onOpenWindow={openWindow}
      />

      {/* Transient Feedback Toast */}
      {toast && (
        <div
          role="status"
          className="dex-glass-elevated fixed bottom-16 right-4 z-50 rounded-xl px-4 py-2.5 text-xs font-medium text-slate-100"
        >
          {toast}
        </div>
      )}

      {/* DeX Bottom Taskbar */}
      <DexTaskbar
        windows={windows}
        focusedWindow={focusedWindow}
        isLauncherOpen={isLauncherOpen}
        onToggleLauncher={() => setIsLauncherOpen((o) => !o)}
        onTaskbarWindowClick={handleTaskbarWindowClick}
        onToggleWindow={toggleWindow}
        onAndroidBack={() => handleSendKeyCode(AndroidKey.Back)}
        onAndroidHome={() => handleSendKeyCode(AndroidKey.Home)}
        onAndroidRecents={() => handleSendKeyCode(AndroidKey.AppSwitch)}
        onTakeSnapshot={() => void handleTakeSnapshot()}
        mode={mode}
        phase={phase}
        deviceInfo={deviceInfo}
      />
    </main>
  );
}
