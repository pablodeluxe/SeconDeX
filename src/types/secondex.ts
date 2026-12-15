export type ConnectionMode = 'usb' | 'demo';

export type ConnectionPhase =
  | 'disconnected'
  | 'requesting_usb'
  | 'authenticating_adb'
  | 'pushing_server'
  | 'creating_virtual_display'
  | 'streaming'
  | 'error';

export type WindowId =
  | 'virtual-monitor'
  | 'connection'
  | 'keyboard'
  | 'trackpad'
  | 'clipboard'
  | 'captures';

export interface FloatingWindowState {
  id: WindowId;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  isOpen: boolean;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
}

export interface VirtualDisplayProfile {
  id: string;
  label: string;
  width: number;
  height: number;
  dpi: number;
  bitRateMbps: number;
  maxFps: number;
  vdSystemDecorations: boolean;
}

export interface AndroidAppEntry {
  packageName: string;
  label: string;
  category: 'system' | 'productivity' | 'browser' | 'media' | 'utility';
  isPinned?: boolean;
}

export interface ConnectedDeviceInfo {
  model: string;
  manufacturer: string;
  androidVersion: string;
  sdkVersion: string;
  serial: string;
  batteryLevel: number | null;
}

export interface StreamMetrics {
  width: number;
  height: number;
  fps: number;
  framesRendered: number;
  framesSkipped: number;
  codec: string;
}

export interface CaptureEntry {
  id: string;
  dataUrl: string;
  width: number;
  height: number;
  timestamp: number;
  sourceLabel: string;
}

export interface TouchRipple {
  id: number;
  xPct: number;
  yPct: number;
  kind: 'tap' | 'right-click';
}

export interface DemoVirtualAppState {
  activeAppPackage: string;
  openWindows: string[];
  notesText: string;
  browserUrl: string;
  terminalLines: string[];
  calculatorExpr: string;
  calculatorResult: string;
  filesFilter: string;
}
