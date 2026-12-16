export type ConnectionMode = 'usb' | 'demo';

export type ConnectionPhase =
  | 'disconnected'
  | 'requesting_usb'
  | 'authenticating_adb'
  | 'checking_companion'
  | 'companion_missing'
  | 'installing_companion'
  | 'starting_companion'
  | 'creating_virtual_display'
  | 'streaming'
  | 'error';

export type PointerAction = 'down' | 'move' | 'up';

export const AndroidKey = {
  Home: 3,
  Back: 4,
  Tab: 61,
  Space: 62,
  Enter: 66,
  Backspace: 67,
  Escape: 111,
  Delete: 112,
  ArrowUp: 19,
  ArrowDown: 20,
  ArrowLeft: 21,
  ArrowRight: 22,
  VolumeUp: 24,
  VolumeDown: 25,
  PageUp: 92,
  PageDown: 93,
  HomeKey: 122,
  EndKey: 123,
  AppSwitch: 187,
} as const;

export type AndroidKeyCodeValue = (typeof AndroidKey)[keyof typeof AndroidKey];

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
  forceFreeform: boolean;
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
  virtualDisplayId: number | null;
  surfaceFlingerId: string | null;
  freeformConfigured: boolean;
  companionInstalled: boolean;
  companionVersion: string | null;
  companionVersionCode: number | null;
  companionUpdateRequired: boolean;
  companionPublicDisplay: boolean | null;
  displayMode: 'companion-hidden' | 'adb-overlay' | null;
}

export interface CompanionApkAvailability {
  hostedAvailable: boolean;
  hostedUrl: string;
  sizeBytes: number | null;
}

export interface StreamMetrics {
  width: number;
  height: number;
  fps: number;
  framesRendered: number;
  framesSkipped: number;
  codec: string;
}

export interface DisplayTaskBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface RemoteDisplayTask {
  taskId: number;
  packageName: string;
  label: string;
  component: string;
  bounds: DisplayTaskBounds;
  windowingMode: number;
  visible: boolean;
  isMinimized: boolean;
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

export interface DemoDesktopWindow {
  id: string;
  packageName: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
  isMinimized: boolean;
  isMaximized: boolean;
  zIndex: number;
}

export interface DemoVirtualAppState {
  windows: DemoDesktopWindow[];
  focusedWindowId: string | null;
  isDrawerOpen: boolean;
  notesText: string;
  browserUrl: string;
  terminalLines: string[];
  calculatorExpr: string;
  calculatorResult: string;
  filesFilter: string;
}
