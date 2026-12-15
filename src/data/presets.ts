import type { AndroidAppEntry, FloatingWindowState, VirtualDisplayProfile, WindowId } from '../types/secondex';

export const WALLPAPER_URL = '/src/assets/images/secondex_wallpaper_1797342116543.jpg';

export const VIRTUAL_DISPLAY_PROFILES: VirtualDisplayProfile[] = [
  {
    id: 'fhd-desktop',
    label: '1920 × 1080 · Full HD DeX',
    width: 1920,
    height: 1080,
    dpi: 240,
    bitRateMbps: 8,
    maxFps: 60,
    vdSystemDecorations: true,
  },
  {
    id: 'hd-compact',
    label: '1600 × 900 · HD+ Fluido',
    width: 1600,
    height: 900,
    dpi: 200,
    bitRateMbps: 6,
    maxFps: 60,
    vdSystemDecorations: true,
  },
  {
    id: 'qhd-studio',
    label: '2560 × 1440 · QHD Alta Densidad',
    width: 2560,
    height: 1440,
    dpi: 280,
    bitRateMbps: 12,
    maxFps: 60,
    vdSystemDecorations: true,
  },
  {
    id: 'ultrawide-dex',
    label: '2560 × 1080 · Ultrawide 21:9',
    width: 2560,
    height: 1080,
    dpi: 220,
    bitRateMbps: 10,
    maxFps: 60,
    vdSystemDecorations: true,
  },
];

export const DEFAULT_DEMO_APPS: AndroidAppEntry[] = [
  {
    packageName: 'com.android.chrome',
    label: 'Navegador Web',
    category: 'browser',
    isPinned: true,
  },
  {
    packageName: 'com.google.android.apps.docs',
    label: 'Notas y Docs',
    category: 'productivity',
    isPinned: true,
  },
  {
    packageName: 'com.termux',
    label: 'Terminal ADB',
    category: 'utility',
    isPinned: true,
  },
  {
    packageName: 'com.sec.android.app.myfiles',
    label: 'Archivos',
    category: 'system',
    isPinned: true,
  },
  {
    packageName: 'com.google.android.calculator',
    label: 'Calculadora',
    category: 'utility',
    isPinned: true,
  },
  {
    packageName: 'com.android.settings',
    label: 'Ajustes del Display',
    category: 'system',
    isPinned: false,
  },
];

export function createInitialWindows(viewportW: number, viewportH: number): Record<WindowId, FloatingWindowState> {
  const monitorW = Math.min(1040, Math.max(720, Math.round(viewportW * 0.72)));
  const monitorH = Math.min(640, Math.max(440, Math.round((monitorW * 9) / 16) + 44));
  const monitorX = Math.max(24, Math.round((viewportW - monitorW) / 2));
  const monitorY = Math.max(20, Math.round((viewportH - 56 - monitorH) / 2));

  return {
    'virtual-monitor': {
      id: 'virtual-monitor',
      title: 'Monitor Virtual Secundario',
      x: monitorX,
      y: monitorY,
      width: monitorW,
      height: monitorH,
      minWidth: 560,
      minHeight: 360,
      isOpen: true,
      isMinimized: false,
      isMaximized: false,
      zIndex: 10,
    },
    connection: {
      id: 'connection',
      title: 'Conexión USB y Perfil Virtual',
      x: Math.max(24, Math.round((viewportW - 480) / 2)),
      y: Math.max(32, Math.round((viewportH - 56 - 440) / 2)),
      width: 480,
      height: 450,
      minWidth: 400,
      minHeight: 380,
      isOpen: false,
      isMinimized: false,
      isMaximized: false,
      zIndex: 25,
    },
    keyboard: {
      id: 'keyboard',
      title: 'Teclado Virtual Android',
      x: Math.max(24, Math.round((viewportW - 680) / 2)),
      y: Math.max(40, viewportH - 340),
      width: 680,
      height: 270,
      minWidth: 540,
      minHeight: 240,
      isOpen: false,
      isMinimized: false,
      isMaximized: false,
      zIndex: 20,
    },
    trackpad: {
      id: 'trackpad',
      title: 'Trackpad y Gestos Táctiles',
      x: Math.max(24, viewportW - 390),
      y: Math.max(32, viewportH - 420),
      width: 360,
      height: 340,
      minWidth: 300,
      minHeight: 290,
      isOpen: false,
      isMinimized: false,
      isMaximized: false,
      zIndex: 21,
    },
    clipboard: {
      id: 'clipboard',
      title: 'Portapapeles Sincronizado',
      x: 42,
      y: 64,
      width: 380,
      height: 320,
      minWidth: 320,
      minHeight: 260,
      isOpen: false,
      isMinimized: false,
      isMaximized: false,
      zIndex: 18,
    },
    captures: {
      id: 'captures',
      title: 'Capturas del Display Virtual',
      x: Math.max(48, viewportW - 440),
      y: 52,
      width: 400,
      height: 380,
      minWidth: 340,
      minHeight: 300,
      isOpen: false,
      isMinimized: false,
      isMaximized: false,
      zIndex: 19,
    },
  };
}
