import { Adb, AdbDaemonTransport, type AdbSocket } from '@yume-chan/adb';
import AdbWebCredentialStore from '@yume-chan/adb-credential-web';
import { AdbDaemonWebUsbDeviceManager } from '@yume-chan/adb-daemon-webusb';
import { ReadableStream as AdbReadableStream, type MaybeConsumable } from '@yume-chan/stream-extra';
import {
  AndroidKey,
  type AndroidAppEntry,
  type AndroidKeyCodeValue,
  type CompanionApkAvailability,
  type ConnectedDeviceInfo,
  type ConnectionPhase,
  type PointerAction,
  type StreamMetrics,
  type VirtualDisplayProfile,
} from '../types/secondex';

export const COMPANION_PACKAGE_ID = 'com.secondex.companion';
export const REQUIRED_COMPANION_VERSION_CODE = 2;
export const COMPANION_SERVICE_COMPONENT = `${COMPANION_PACKAGE_ID}/.VirtualDisplayService`;
export const COMPANION_ACTIVITY_COMPONENT = `${COMPANION_PACKAGE_ID}/.MainActivity`;
export const COMPANION_LOCAL_SOCKET = 'localabstract:secondex_companion';
export const COMPANION_HOSTED_APK_URL = '/secondex-companion.apk';

const SDXF_MAGIC = 0x53445846; // 'SDXF'
const SDXF_HEADER_BYTES = 24;
const SDXF_FORMAT_ANNOUNCE = 0;
const SDXF_FORMAT_JPEG = 1;
const SDXF_FORMAT_RGBA = 2;

export interface UsbSessionCallbacks {
  onPhaseChange: (phase: ConnectionPhase, detail?: string) => void;
  onDeviceInfo: (info: ConnectedDeviceInfo) => void;
  onAppsDiscovered: (apps: AndroidAppEntry[]) => void;
  onMetrics: (metrics: StreamMetrics) => void;
  onClipboardFromDevice: (text: string) => void;
  onError: (message: string) => void;
}

export function isWebUsbEnvironmentSupported(): {
  supported: boolean;
  isEmbeddedIframe: boolean;
  reason?: string;
} {
  const isEmbeddedIframe = typeof window !== 'undefined' && window.self !== window.top;
  if (typeof navigator === 'undefined' || !('usb' in navigator)) {
    return {
      supported: false,
      isEmbeddedIframe,
      reason:
        'Tu navegador actual no soporta WebUSB. Abrí SeconDex en Google Chrome, Microsoft Edge o Opera.',
    };
  }
  return { supported: true, isEmbeddedIframe };
}

export async function checkHostedCompanionApk(): Promise<CompanionApkAvailability> {
  try {
    const apiRes = await fetch('/api/companion-status', { cache: 'no-store' });
    const apiType = apiRes.headers.get('content-type') || '';
    if (apiRes.ok && apiType.includes('application/json')) {
      const data = (await apiRes.json()) as {
        available?: boolean;
        downloadUrl?: string;
        sizeBytes?: number | null;
      };
      return {
        hostedAvailable: Boolean(data.available),
        hostedUrl: data.downloadUrl || COMPANION_HOSTED_APK_URL,
        sizeBytes: data.sizeBytes ?? null,
      };
    }
  } catch {
    // Fallback to static asset probe (e.g., static Vercel deployment)
  }

  try {
    const headRes = await fetch(COMPANION_HOSTED_APK_URL, {
      method: 'HEAD',
      cache: 'no-store',
    });
    const contentType = (headRes.headers.get('content-type') || '').toLowerCase();
    if (!headRes.ok || contentType.includes('text/html')) {
      return { hostedAvailable: false, hostedUrl: COMPANION_HOSTED_APK_URL, sizeBytes: null };
    }
    const lenHeader = headRes.headers.get('content-length');
    const sizeBytes = lenHeader ? Number(lenHeader) : null;
    if (sizeBytes !== null && sizeBytes > 100) {
      return { hostedAvailable: true, hostedUrl: COMPANION_HOSTED_APK_URL, sizeBytes };
    }
  } catch {
    // ignore
  }

  return { hostedAvailable: false, hostedUrl: COMPANION_HOSTED_APK_URL, sizeBytes: null };
}

function isValidApkBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength > 100 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function formatPackageToLabel(pkg: string): string {
  const known: Record<string, string> = {
    'com.android.chrome': 'Chrome',
    'com.android.settings': 'Ajustes',
    'com.android.vending': 'Play Store',
    'com.google.android.youtube': 'YouTube',
    'com.google.android.apps.docs': 'Google Docs',
    'com.google.android.gm': 'Gmail',
    'com.google.android.apps.maps': 'Maps',
    'com.whatsapp': 'WhatsApp',
    'com.spotify.music': 'Spotify',
    'org.telegram.messenger': 'Telegram',
    'com.termux': 'Termux',
    'com.sec.android.app.myfiles': 'Mis Archivos',
    'com.sec.android.app.sbrowser': 'Samsung Internet',
    'com.google.android.deskclock': 'Reloj',
    'com.google.android.calculator': 'Calculadora',
  };
  if (known[pkg]) return known[pkg];
  const last = pkg.split('.').pop() || pkg;
  return last.charAt(0).toUpperCase() + last.slice(1);
}

function inferCategory(pkg: string): AndroidAppEntry['category'] {
  if (pkg.includes('chrome') || pkg.includes('browser')) return 'browser';
  if (pkg.includes('youtube') || pkg.includes('spotify') || pkg.includes('music') || pkg.includes('video')) {
    return 'media';
  }
  if (pkg.includes('settings') || pkg.includes('vending')) return 'system';
  if (pkg.includes('docs') || pkg.includes('gm') || pkg.includes('mail') || pkg.includes('notes')) {
    return 'productivity';
  }
  return 'utility';
}

function escapeAdbInputText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/'/g, "\\'")
    .replace(/([()<>|;&*$?`~!#])/g, '\\$1')
    .replace(/ /g, '%s');
}

export class UsbVirtualDisplaySession {
  private adb: Adb | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private metricsTimer: number | null = null;
  private framesRendered = 0;
  private lastFramesRendered = 0;
  private framesSkipped = 0;
  private currentWidth = 1280;
  private currentHeight = 720;
  private logicalDisplayId: number | null = null;
  private surfaceFlingerId: string | null = null;
  private dragStart: { x: number; y: number; time: number } | null = null;
  private usePngFallback = false;
  private streamCodecLabel = 'ADB RGBA';
  private isClosed = false;
  private isLoopActive = false;
  private loopGeneration = 0;
  private createdOverlayDisplay = false;
  private startedCompanionService = false;
  private companionSocket: AdbSocket | null = null;

  private activeProfile: VirtualDisplayProfile | null = null;
  private activeCallbacks: UsbSessionCallbacks | null = null;
  private activeInitialApp: string | undefined;
  private deviceInfo: ConnectedDeviceInfo | null = null;

  private async configureAndroidFreeformMode(adb: Adb): Promise<boolean> {
    try {
      await Promise.all([
        adb.subprocess.noneProtocol.spawnWaitText('settings put global enable_freeform_support 1'),
        adb.subprocess.noneProtocol.spawnWaitText('settings put global force_resizable_activities 1'),
        adb.subprocess.noneProtocol.spawnWaitText('settings put global enable_non_resizable_multi_window 1'),
        adb.subprocess.noneProtocol.spawnWaitText('settings put global force_desktop_mode_on_external_displays 1'),
      ]);
      const check = await adb.subprocess.noneProtocol
        .spawnWaitText('settings get global enable_freeform_support')
        .catch(() => '0');
      return check.trim() === '1';
    } catch {
      return false;
    }
  }

  private async snapshotLogicalDisplayIds(adb: Adb): Promise<Set<number>> {
    try {
      const output = await adb.subprocess.noneProtocol.spawnWaitText(
        'dumpsys display | grep -E "Display [0-9]+:|mDisplayId="'
      );
      const ids = Array.from(output.matchAll(/(?:Display\s+|mDisplayId=)(\d+)/g)).map((m) =>
        Number(m[1])
      );
      return new Set(ids);
    } catch {
      return new Set([0]);
    }
  }

  private async snapshotSurfaceFlingerIds(adb: Adb): Promise<Set<string>> {
    try {
      const output = await adb.subprocess.noneProtocol.spawnWaitText(
        'dumpsys SurfaceFlinger --display-id'
      );
      const ids = Array.from(output.matchAll(/Display\s+(\d+)/g)).map((m) => m[1]);
      return new Set(ids);
    } catch {
      return new Set();
    }
  }

  private async inspectCompanionPackage(
    adb: Adb
  ): Promise<{ installed: boolean; version: string | null; versionCode: number | null }> {
    const pmPath = await adb.subprocess.noneProtocol
      .spawnWaitText(`pm path ${COMPANION_PACKAGE_ID}`)
      .catch(() => '');

    let installed = pmPath
      .split('\n')
      .some((line) => line.trim().startsWith('package:'));

    if (!installed) {
      const pmList = await adb.subprocess.noneProtocol
        .spawnWaitText(`pm list packages ${COMPANION_PACKAGE_ID}`)
        .catch(() => '');
      installed = pmList
        .split('\n')
        .some((line) => line.trim() === `package:${COMPANION_PACKAGE_ID}`);
    }

    if (!installed) {
      return { installed: false, version: null, versionCode: null };
    }

    const pkgDump = await adb.subprocess.noneProtocol
      .spawnWaitText(`dumpsys package ${COMPANION_PACKAGE_ID} | grep -E "versionCode|versionName"`)
      .catch(() => '');
    const versionMatch = pkgDump.match(/versionName=([^\s]+)/);
    const codeMatch = pkgDump.match(/versionCode=(\d+)/);
    return {
      installed: true,
      version: versionMatch ? versionMatch[1] : null,
      versionCode: codeMatch ? Number(codeMatch[1]) : null,
    };
  }

  private async refreshDeviceMetadataAndApps(adb: Adb): Promise<ConnectedDeviceInfo> {
    const [model, manufacturer, androidVersion, sdkVersion, batteryOut, thirdPartyOut, companion] =
      await Promise.all([
        adb.getProp('ro.product.model').catch(() => 'Android'),
        adb.getProp('ro.product.manufacturer').catch(() => ''),
        adb.getProp('ro.build.version.release').catch(() => '14'),
        adb.subprocess.noneProtocol.spawnWaitText('getprop ro.build.version.sdk').catch(() => '34'),
        adb.subprocess.noneProtocol.spawnWaitText('dumpsys battery | grep level').catch(() => ''),
        adb.subprocess.noneProtocol.spawnWaitText('pm list packages -3').catch(() => ''),
        this.inspectCompanionPackage(adb),
      ]);

    const levelMatch = batteryOut.match(/level:\s*(\d+)/);
    const updateRequired =
      companion.installed &&
      (companion.versionCode === null || companion.versionCode < REQUIRED_COMPANION_VERSION_CODE);

    const info: ConnectedDeviceInfo = {
      model: model.trim() || 'Dispositivo Android',
      manufacturer: manufacturer.trim(),
      androidVersion: androidVersion.trim(),
      sdkVersion: sdkVersion.trim(),
      serial: adb.serial,
      batteryLevel: levelMatch ? Number(levelMatch[1]) : null,
      virtualDisplayId: this.logicalDisplayId,
      surfaceFlingerId: this.surfaceFlingerId,
      freeformConfigured: this.deviceInfo?.freeformConfigured ?? false,
      companionInstalled: companion.installed,
      companionVersion: companion.version,
      companionVersionCode: companion.versionCode,
      companionUpdateRequired: updateRequired,
      companionPublicDisplay: this.deviceInfo?.companionPublicDisplay ?? null,
      displayMode: this.deviceInfo?.displayMode ?? null,
    };
    this.deviceInfo = info;

    const discoveredPackages = thirdPartyOut
      .split('\n')
      .map((line) => line.replace(/^package:/, '').trim())
      .filter((pkg) => Boolean(pkg) && pkg !== COMPANION_PACKAGE_ID);

    const coreSystemApps = ['com.android.chrome', 'com.android.settings', 'com.android.vending'];
    const uniquePackages = Array.from(new Set([...coreSystemApps, ...discoveredPackages])).slice(0, 48);
    this.activeCallbacks?.onAppsDiscovered(
      uniquePackages.map((pkg, idx) => ({
        packageName: pkg,
        label: formatPackageToLabel(pkg),
        category: inferCategory(pkg),
        isPinned: idx < 6,
      }))
    );

    return info;
  }

  async connectAndStartVirtualDisplay(
    canvas: HTMLCanvasElement,
    profile: VirtualDisplayProfile,
    callbacks: UsbSessionCallbacks,
    initialApp?: string
  ): Promise<void> {
    this.isClosed = false;
    this.isLoopActive = false;
    this.loopGeneration += 1;
    this.usePngFallback = false;
    this.createdOverlayDisplay = false;
    this.startedCompanionService = false;
    this.framesRendered = 0;
    this.lastFramesRendered = 0;
    this.framesSkipped = 0;
    this.currentWidth = profile.width;
    this.currentHeight = profile.height;
    this.logicalDisplayId = null;
    this.surfaceFlingerId = null;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.activeProfile = profile;
    this.activeCallbacks = callbacks;
    this.activeInitialApp = initialApp;

    const env = isWebUsbEnvironmentSupported();
    if (!env.supported) {
      throw new Error(env.reason || 'WebUSB no disponible.');
    }

    const manager = AdbDaemonWebUsbDeviceManager.BROWSER;
    if (!manager) {
      throw new Error('WebUSB no está habilitado en este contexto.');
    }

    callbacks.onPhaseChange('requesting_usb', 'Seleccioná tu teléfono Android en el diálogo del navegador...');

    let usbDevice;
    try {
      usbDevice = await manager.requestDevice();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permissions policy') || msg.toLowerCase().includes('disallowed')) {
        throw new Error(
          'El acceso USB está bloqueado dentro de esta vista embebida. Abrí SeconDex en una pestaña independiente para conectar el cable USB.'
        );
      }
      throw new Error(`No se pudo solicitar el dispositivo USB: ${msg}`);
    }

    if (!usbDevice) {
      callbacks.onPhaseChange('disconnected');
      return;
    }

    callbacks.onPhaseChange(
      'authenticating_adb',
      'Autenticando ADB directo por USB. Aceptá la depuración USB en tu teléfono si aparece el aviso...'
    );

    let connection;
    try {
      connection = await usbDevice.connect();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.toLowerCase().includes('claim') ||
        msg.toLowerCase().includes('busy') ||
        msg.toLowerCase().includes('in use')
      ) {
        throw new Error(
          'El puerto USB está ocupado por otro proceso ADB en tu PC. Ejecutá "adb kill-server" en tu terminal e intentá nuevamente.'
        );
      }
      throw new Error(`No se pudo abrir la conexión USB: ${msg}`);
    }

    const credentialStore = new AdbWebCredentialStore('SeconDex@Browser');
    const transport = await AdbDaemonTransport.authenticate({
      serial: usbDevice.serial,
      connection,
      credentialStore,
    });

    const adb = new Adb(transport);
    this.adb = adb;

    callbacks.onPhaseChange(
      'checking_companion',
      `Verificando si ${COMPANION_PACKAGE_ID} está instalado en el dispositivo...`
    );

    const info = await this.refreshDeviceMetadataAndApps(adb);
    callbacks.onDeviceInfo(info);

    if (info.companionInstalled && !info.companionUpdateRequired) {
      await this.startCompanionAndStream();
      return;
    }

    if (info.companionUpdateRequired) {
      callbacks.onPhaseChange(
        'companion_missing',
        `Se detectó SeconDex Companion v${info.companionVersion || '1.3.0'} (versión anterior). Actualizá a la v1.4.0 para habilitar proyección pública y escritorio visible.`
      );
      return;
    }

    callbacks.onPhaseChange(
      'companion_missing',
      `No se detectó SeconDex Companion (${COMPANION_PACKAGE_ID}) en ${info.model}. Instalalo por USB para virtualizar la pantalla sin miniatura en el teléfono, o continuá con el modo Overlay ADB.`
    );
  }

  private async startCompanionAndStream(): Promise<void> {
    if (!this.adb || !this.canvas || !this.activeProfile || !this.activeCallbacks) {
      throw new Error('No hay una sesión USB activa.');
    }

    const adb = this.adb;
    const profile = this.activeProfile;
    const callbacks = this.activeCallbacks;
    const initialApp = this.activeInitialApp;

    this.stopCurrentLoop();

    if (this.createdOverlayDisplay) {
      await adb.subprocess.noneProtocol
        .spawnWaitText('settings delete global overlay_display_devices')
        .catch(() => undefined);
      this.createdOverlayDisplay = false;
    }

    callbacks.onPhaseChange(
      'starting_companion',
      `Iniciando SeconDex Companion (${profile.width}×${profile.height} @ ${profile.dpi} DPI). Si el teléfono pide permiso de proyección, tocá "Iniciar ahora"...`
    );

    const [beforeLogical, beforeSf] = await Promise.all([
      this.snapshotLogicalDisplayIds(adb),
      this.snapshotSurfaceFlingerIds(adb),
    ]);

    let freeformConfigured = this.deviceInfo?.freeformConfigured ?? false;
    if (profile.forceFreeform) {
      freeformConfigured = await this.configureAndroidFreeformMode(adb);
    }

    await Promise.all([
      adb.subprocess.noneProtocol
        .spawnWaitText(`appops set ${COMPANION_PACKAGE_ID} PROJECT_MEDIA allow`)
        .catch(() => ''),
      adb.subprocess.noneProtocol
        .spawnWaitText(`appops set ${COMPANION_PACKAGE_ID} POST_NOTIFICATION allow`)
        .catch(() => ''),
    ]);

    const extras = `--ei width ${profile.width} --ei height ${profile.height} --ei dpi ${profile.dpi} --ez auto_project true`;
    await adb.subprocess.noneProtocol
      .spawnWaitText(`am start -n ${COMPANION_ACTIVITY_COMPONENT} ${extras}`)
      .catch(() => '');

    this.startedCompanionService = true;

    // Wait for Companion socket and display_info.txt (allowing user a few seconds if MediaProjection prompt appears)
    let socket: AdbSocket | null = null;
    let displayFileOut = '';
    for (let attempt = 0; attempt < 16; attempt += 1) {
      if (this.isClosed) return;
      if (!socket) {
        try {
          socket = await adb.createSocket(COMPANION_LOCAL_SOCKET);
        } catch {
          socket = null;
        }
      }
      if (socket) {
        displayFileOut = await adb.subprocess.noneProtocol
          .spawnWaitText(`run-as ${COMPANION_PACKAGE_ID} cat files/display_info.txt`)
          .catch(() => '');
        if (displayFileOut.includes('displayId=')) {
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 450));
    }

    const [afterLogical, afterSf] = await Promise.all([
      this.snapshotLogicalDisplayIds(adb),
      this.snapshotSurfaceFlingerIds(adb),
    ]);

    const fileDisplayMatch = displayFileOut.match(/displayId=(-?\d+)/);
    const fileIsPublicMatch = displayFileOut.match(/isPublic=(true|false)/);
    const fileDisplayId = fileDisplayMatch ? Number(fileDisplayMatch[1]) : null;
    const isPublicDisplay = fileIsPublicMatch ? fileIsPublicMatch[1] === 'true' : null;
    const newLogicalIds = Array.from(afterLogical).filter((id) => id > 0 && !beforeLogical.has(id));
    const fallbackLogicalIds = Array.from(afterLogical).filter((id) => id > 0);

    this.logicalDisplayId =
      fileDisplayId !== null && fileDisplayId > 0
        ? fileDisplayId
        : newLogicalIds.length > 0
        ? newLogicalIds[newLogicalIds.length - 1]
        : fallbackLogicalIds.length > 0
        ? fallbackLogicalIds[fallbackLogicalIds.length - 1]
        : null;

    const newSfIds = Array.from(afterSf).filter((id) => !beforeSf.has(id));
    this.surfaceFlingerId =
      newSfIds.length > 0
        ? newSfIds[newSfIds.length - 1]
        : this.logicalDisplayId !== null
        ? String(this.logicalDisplayId)
        : null;

    if (!socket && this.logicalDisplayId === null) {
      throw new Error(
        'SeconDex Companion está instalado pero no pudo iniciar el VirtualDisplay oculto. Verificá los permisos en el teléfono o usá el modo Overlay ADB.'
      );
    }

    this.canvas.width = profile.width;
    this.canvas.height = profile.height;
    this.currentWidth = profile.width;
    this.currentHeight = profile.height;
    this.framesRendered = 0;
    this.lastFramesRendered = 0;
    this.framesSkipped = 0;
    this.streamCodecLabel = socket ? 'Companion Socket' : 'Companion ADB';

    if (this.deviceInfo) {
      this.deviceInfo = {
        ...this.deviceInfo,
        freeformConfigured,
        companionInstalled: true,
        companionUpdateRequired: false,
        companionPublicDisplay: isPublicDisplay,
        virtualDisplayId: this.logicalDisplayId,
        surfaceFlingerId: this.surfaceFlingerId,
        displayMode: 'companion-hidden',
      };
      callbacks.onDeviceInfo(this.deviceInfo);
    }

    this.startMetricsTimer(callbacks);
    this.drawStandbyDesktopCanvas(
      `SeconDex Companion activo · Display oculto ${
        this.logicalDisplayId !== null ? `#${this.logicalDisplayId}` : ''
      }`,
      `${profile.width}×${profile.height} @ ${profile.dpi} DPI · Esperando primer cuadro...`
    );

    callbacks.onPhaseChange('streaming');

    if (initialApp && isPublicDisplay !== false) {
      await this.startApp(initialApp, profile.forceFreeform);
    }

    if (socket) {
      this.companionSocket = socket;
      const gen = ++this.loopGeneration;
      this.isLoopActive = true;
      void this.runCompanionSocketLoop(socket, callbacks, gen);
    } else {
      const gen = ++this.loopGeneration;
      this.isLoopActive = true;
      void this.runAdbFrameLoop(callbacks, gen);
    }
  }

  async reauthorizeCompanionProjection(): Promise<void> {
    if (!this.adb) return;
    await this.startCompanionAndStream();
  }

  async continueWithOverlayDisplay(): Promise<void> {
    if (!this.adb || !this.canvas || !this.activeProfile || !this.activeCallbacks) {
      throw new Error('No hay una sesión USB conectada.');
    }

    const adb = this.adb;
    const profile = this.activeProfile;
    const callbacks = this.activeCallbacks;
    const initialApp = this.activeInitialApp;

    this.stopCurrentLoop();

    callbacks.onPhaseChange(
      'creating_virtual_display',
      `Creando pantalla virtual nativa por ADB (${profile.width}×${profile.height} @ ${profile.dpi} DPI)...`
    );

    const [beforeLogical, beforeSf] = await Promise.all([
      this.snapshotLogicalDisplayIds(adb),
      this.snapshotSurfaceFlingerIds(adb),
    ]);

    let freeformConfigured = this.deviceInfo?.freeformConfigured ?? false;
    if (profile.forceFreeform) {
      freeformConfigured = await this.configureAndroidFreeformMode(adb);
    }

    await adb.subprocess.noneProtocol
      .spawnWaitText(
        `settings put global overlay_display_devices "${profile.width}x${profile.height}/${profile.dpi}"`
      )
      .catch(() => '');
    this.createdOverlayDisplay = true;

    await new Promise((r) => setTimeout(r, 850));

    const [afterLogical, afterSf] = await Promise.all([
      this.snapshotLogicalDisplayIds(adb),
      this.snapshotSurfaceFlingerIds(adb),
    ]);

    const newLogicalIds = Array.from(afterLogical).filter((id) => id > 0 && !beforeLogical.has(id));
    const fallbackLogicalIds = Array.from(afterLogical).filter((id) => id > 0);
    this.logicalDisplayId =
      newLogicalIds.length > 0
        ? newLogicalIds[newLogicalIds.length - 1]
        : fallbackLogicalIds.length > 0
        ? fallbackLogicalIds[fallbackLogicalIds.length - 1]
        : null;

    const newSfIds = Array.from(afterSf).filter((id) => !beforeSf.has(id));
    const fallbackSfIds = Array.from(afterSf);
    this.surfaceFlingerId =
      newSfIds.length > 0
        ? newSfIds[newSfIds.length - 1]
        : fallbackSfIds.length > 1
        ? fallbackSfIds[fallbackSfIds.length - 1]
        : this.logicalDisplayId !== null
        ? String(this.logicalDisplayId)
        : null;

    if (this.deviceInfo) {
      this.deviceInfo = {
        ...this.deviceInfo,
        virtualDisplayId: this.logicalDisplayId,
        surfaceFlingerId: this.surfaceFlingerId,
        freeformConfigured,
        displayMode: 'adb-overlay',
      };
      callbacks.onDeviceInfo(this.deviceInfo);
    }

    if (this.logicalDisplayId === null && this.surfaceFlingerId === null) {
      throw new Error(
        'No se detectó un ID de pantalla secundaria en el dispositivo. Verificá que "Depuración USB (Ajustes de seguridad)" esté habilitada si tu fabricante restringe cambios por ADB.'
      );
    }

    this.canvas.width = profile.width;
    this.canvas.height = profile.height;
    this.currentWidth = profile.width;
    this.currentHeight = profile.height;
    this.framesRendered = 0;
    this.lastFramesRendered = 0;
    this.framesSkipped = 0;
    this.usePngFallback = false;
    this.streamCodecLabel = 'ADB RGBA';

    if (initialApp) {
      await this.startApp(initialApp, profile.forceFreeform);
    }

    this.startMetricsTimer(callbacks);
    callbacks.onPhaseChange('streaming');

    const gen = ++this.loopGeneration;
    this.isLoopActive = true;
    void this.runAdbFrameLoop(callbacks, gen);
  }

  async recheckCompanionAndStart(): Promise<boolean> {
    if (!this.adb || !this.activeCallbacks) {
      throw new Error('Conectá el dispositivo por USB primero.');
    }
    this.activeCallbacks.onPhaseChange(
      'checking_companion',
      `Verificando nuevamente ${COMPANION_PACKAGE_ID}...`
    );
    const info = await this.refreshDeviceMetadataAndApps(this.adb);
    this.activeCallbacks.onDeviceInfo(info);

    if (info.companionInstalled) {
      await this.startCompanionAndStream();
      return true;
    }

    this.activeCallbacks.onPhaseChange(
      'companion_missing',
      `Todavía no se detecta ${COMPANION_PACKAGE_ID} en ${info.model}. Seleccioná el archivo .apk o continuá en modo Overlay ADB.`
    );
    return false;
  }

  async installCompanionFromHostedUrl(onProgress?: (pct: number) => void): Promise<boolean> {
    if (!this.adb || !this.activeCallbacks) {
      throw new Error('Conectá el dispositivo por USB antes de instalar el Companion.');
    }
    const availability = await checkHostedCompanionApk();
    if (!availability.hostedAvailable) {
      throw new Error(
        'El binario precompilado no está publicado en el servidor todavía. Seleccioná el archivo secondex-companion.apk compilado desde android-companion/.'
      );
    }

    this.activeCallbacks.onPhaseChange(
      'installing_companion',
      'Descargando SeconDex Companion APK...'
    );
    onProgress?.(10);

    const res = await fetch(availability.hostedUrl, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`No se pudo descargar el APK (${res.status}).`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    return this.installCompanionFromBytes(bytes, onProgress);
  }

  async installCompanionFromFile(file: File, onProgress?: (pct: number) => void): Promise<boolean> {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    return this.installCompanionFromBytes(bytes, onProgress);
  }

  async installCompanionFromBytes(
    apkBytes: Uint8Array,
    onProgress?: (pct: number) => void
  ): Promise<boolean> {
    if (!this.adb || !this.activeCallbacks) {
      throw new Error('Conectá el dispositivo por USB antes de instalar el Companion.');
    }

    if (!isValidApkBytes(apkBytes)) {
      throw new Error(
        'El archivo proporcionado no tiene formato APK válido (cabecera ZIP/APK incorrecta).'
      );
    }

    const adb = this.adb;
    const callbacks = this.activeCallbacks;
    const remotePath = '/data/local/tmp/secondex-companion.apk';

    callbacks.onPhaseChange(
      'installing_companion',
      `Enviando SeconDex Companion (${Math.round(apkBytes.byteLength / 1024)} KB) al teléfono por USB...`
    );
    onProgress?.(15);

    const chunkSize = 64 * 1024;
    let offset = 0;

    const apkStream = new AdbReadableStream<MaybeConsumable<Uint8Array>>({
      pull(controller) {
        if (offset >= apkBytes.byteLength) {
          controller.close();
          return;
        }
        const end = Math.min(apkBytes.byteLength, offset + chunkSize);
        controller.enqueue(apkBytes.subarray(offset, end));
        offset = end;
        const pct = 15 + Math.round((offset / apkBytes.byteLength) * 60);
        onProgress?.(pct);
      },
    });

    const sync = await adb.sync();
    try {
      await sync.write({
        filename: remotePath,
        file: apkStream,
      });
    } finally {
      await sync.dispose().catch(() => undefined);
    }

    callbacks.onPhaseChange(
      'installing_companion',
      'Instalando paquete com.secondex.companion en Android (pm install)...'
    );
    onProgress?.(82);

    let installOutput = await adb.subprocess.noneProtocol
      .spawnWaitText(`pm install -r -t -g ${remotePath}`)
      .catch(() => '');

    if (!installOutput.includes('Success')) {
      installOutput = await adb.subprocess.noneProtocol
        .spawnWaitText(`pm install -r -t ${remotePath}`)
        .catch(() => installOutput);
    }

    await adb.rm(remotePath, { force: true }).catch(() => undefined);

    const refreshed = await this.refreshDeviceMetadataAndApps(adb);
    callbacks.onDeviceInfo(refreshed);

    if (!refreshed.companionInstalled) {
      const cleanErr = installOutput.trim() || 'La instalación por ADB fue rechazada por el sistema.';
      throw new Error(
        `No se pudo instalar SeconDex Companion (${cleanErr}). Verificá que "Instalar vía USB" esté habilitado en Opciones de desarrollador.`
      );
    }

    onProgress?.(100);
    await this.startCompanionAndStream();
    return true;
  }

  private startMetricsTimer(callbacks: UsbSessionCallbacks): void {
    if (this.metricsTimer !== null) {
      window.clearInterval(this.metricsTimer);
    }
    this.metricsTimer = window.setInterval(() => {
      if (this.isClosed || !this.isLoopActive) return;
      const fps = Math.max(0, this.framesRendered - this.lastFramesRendered);
      this.lastFramesRendered = this.framesRendered;
      callbacks.onMetrics({
        width: this.currentWidth,
        height: this.currentHeight,
        fps,
        framesRendered: this.framesRendered,
        framesSkipped: this.framesSkipped,
        codec: this.streamCodecLabel,
      });
    }, 1000);
  }

  private stopCurrentLoop(): void {
    this.isLoopActive = false;
    this.loopGeneration += 1;
    if (this.metricsTimer !== null) {
      window.clearInterval(this.metricsTimer);
      this.metricsTimer = null;
    }
    if (this.companionSocket) {
      void Promise.resolve(this.companionSocket.close()).catch(() => undefined);
      this.companionSocket = null;
    }
  }

  private drawStandbyDesktopCanvas(title: string, subtitle: string): void {
    if (!this.canvas || !this.ctx) return;
    const { width, height } = this.canvas;
    const grad = this.ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#070C16');
    grad.addColorStop(1, '#101C33');
    this.ctx.fillStyle = grad;
    this.ctx.fillRect(0, 0, width, height);

    this.ctx.fillStyle = '#E2E8F0';
    this.ctx.font = '600 24px "Outfit", sans-serif';
    this.ctx.textAlign = 'center';
    this.ctx.fillText(title, width / 2, height / 2 - 12);

    this.ctx.fillStyle = '#94A3B8';
    this.ctx.font = '15px "JetBrains Mono", monospace';
    this.ctx.fillText(subtitle, width / 2, height / 2 + 22);
    this.ctx.textAlign = 'start';
  }

  private async runCompanionSocketLoop(
    socket: AdbSocket,
    callbacks: UsbSessionCallbacks,
    generation: number
  ): Promise<void> {
    const reader = socket.readable.getReader();
    let buffer: Uint8Array = new Uint8Array(0);
    let fellBackToAdbCapture = false;

    const appendBytes = (incoming: Uint8Array) => {
      if (buffer.byteLength === 0) {
        buffer = new Uint8Array(incoming);
        return;
      }
      const merged = new Uint8Array(buffer.byteLength + incoming.byteLength);
      merged.set(buffer, 0);
      merged.set(incoming, buffer.byteLength);
      buffer = merged;
    };

    try {
      while (!this.isClosed && this.isLoopActive && this.loopGeneration === generation) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          appendBytes(value);
        }

        while (buffer.byteLength >= SDXF_HEADER_BYTES) {
          const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
          const magic = view.getUint32(0, false);
          if (magic !== SDXF_MAGIC) {
            // Re-sync stream if misaligned
            buffer = buffer.subarray(1);
            continue;
          }

          const displayId = view.getInt32(4, false);
          const w = view.getInt32(8, false);
          const h = view.getInt32(12, false);
          const format = view.getInt32(16, false);
          const payloadLength = view.getInt32(20, false);

          if (payloadLength < 0 || payloadLength > 32 * 1024 * 1024) {
            buffer = buffer.subarray(4);
            continue;
          }

          if (buffer.byteLength < SDXF_HEADER_BYTES + payloadLength) {
            break;
          }

          const payload = buffer.subarray(SDXF_HEADER_BYTES, SDXF_HEADER_BYTES + payloadLength);
          buffer = buffer.subarray(SDXF_HEADER_BYTES + payloadLength);

          if (displayId > 0 && this.logicalDisplayId !== displayId) {
            this.logicalDisplayId = displayId;
            this.surfaceFlingerId = String(displayId);
            if (this.deviceInfo) {
              this.deviceInfo = {
                ...this.deviceInfo,
                virtualDisplayId: displayId,
                surfaceFlingerId: String(displayId),
              };
              callbacks.onDeviceInfo(this.deviceInfo);
            }
          }

          if (format === SDXF_FORMAT_ANNOUNCE) {
            if (payload.byteLength > 0) {
              try {
                const announce = JSON.parse(new TextDecoder().decode(payload)) as {
                  displayId?: number;
                  isPublic?: boolean;
                };
                if (this.deviceInfo) {
                  this.deviceInfo = {
                    ...this.deviceInfo,
                    virtualDisplayId:
                      announce.displayId && announce.displayId > 0
                        ? announce.displayId
                        : this.deviceInfo.virtualDisplayId,
                    companionPublicDisplay:
                      typeof announce.isPublic === 'boolean'
                        ? announce.isPublic
                        : this.deviceInfo.companionPublicDisplay,
                  };
                  callbacks.onDeviceInfo(this.deviceInfo);
                }
              } catch {
                // ignore malformed announce payload
              }
            }
            continue;
          }

          if (format === SDXF_FORMAT_JPEG && payload.byteLength > 0) {
            const copy = new Uint8Array(payload.byteLength);
            copy.set(payload);
            const blob = new Blob([copy], { type: 'image/jpeg' });
            const bitmap = await createImageBitmap(blob);
            if (this.canvas && this.ctx) {
              if (this.canvas.width !== bitmap.width || this.canvas.height !== bitmap.height) {
                this.canvas.width = bitmap.width;
                this.canvas.height = bitmap.height;
                this.currentWidth = bitmap.width;
                this.currentHeight = bitmap.height;
              }
              this.ctx.drawImage(bitmap, 0, 0);
              this.framesRendered += 1;
              this.streamCodecLabel = 'Companion JPEG';
            }
            bitmap.close();
          } else if (format === SDXF_FORMAT_RGBA && w > 0 && h > 0 && payload.byteLength >= w * h * 4) {
            this.drawRgbaFrame(payload.subarray(0, w * h * 4), w, h, false);
            this.streamCodecLabel = 'Companion RGBA';
          }
        }
      }
    } catch {
      // Socket closed or errored; fallback below if hidden displayId still exists
    } finally {
      reader.releaseLock();
    }

    if (
      !this.isClosed &&
      this.isLoopActive &&
      this.loopGeneration === generation &&
      this.adb &&
      this.logicalDisplayId !== null
    ) {
      fellBackToAdbCapture = true;
      this.streamCodecLabel = 'ADB RGBA';
      void this.runAdbFrameLoop(callbacks, generation);
    }

    if (!fellBackToAdbCapture && !this.isClosed && this.loopGeneration === generation && this.framesRendered === 0) {
      callbacks.onError('El socket de SeconDex Companion cerró antes de emitir cuadros.');
    }
  }

  private async runAdbFrameLoop(callbacks: UsbSessionCallbacks, generation: number): Promise<void> {
    const captureId =
      this.surfaceFlingerId || (this.logicalDisplayId !== null ? String(this.logicalDisplayId) : '0');

    while (!this.isClosed && this.isLoopActive && this.loopGeneration === generation && this.adb) {
      try {
        if (!this.usePngFallback) {
          const rawBytes = await this.adb.subprocess.noneProtocol.spawnWait(`screencap -d ${captureId}`);
          if (this.isClosed || !this.isLoopActive || this.loopGeneration !== generation) break;

          if (rawBytes.byteLength >= 16) {
            const view = new DataView(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
            const w = view.getUint32(0, true);
            const h = view.getUint32(4, true);
            const fmt = view.getUint32(8, true);
            const expectedPixelBytes = w * h * 4;

            let headerSize = -1;
            if (rawBytes.byteLength === 16 + expectedPixelBytes) {
              headerSize = 16;
            } else if (rawBytes.byteLength === 12 + expectedPixelBytes) {
              headerSize = 12;
            }

            if (headerSize !== -1 && w > 0 && h > 0 && (fmt === 1 || fmt === 5)) {
              this.streamCodecLabel = 'ADB RGBA';
              this.drawRgbaFrame(
                rawBytes.subarray(headerSize, headerSize + expectedPixelBytes),
                w,
                h,
                fmt === 5
              );
              continue;
            }
          }
          this.usePngFallback = true;
          this.streamCodecLabel = 'ADB PNG';
        }

        const pngBytes = await this.adb.subprocess.noneProtocol.spawnWait(`screencap -d ${captureId} -p`);
        if (this.isClosed || !this.isLoopActive || this.loopGeneration !== generation) break;
        if (pngBytes.byteLength > 8) {
          const copy = new Uint8Array(pngBytes.byteLength);
          copy.set(pngBytes);
          const blob = new Blob([copy], { type: 'image/png' });
          const bitmap = await createImageBitmap(blob);
          if (this.canvas && this.ctx) {
            if (this.canvas.width !== bitmap.width || this.canvas.height !== bitmap.height) {
              this.canvas.width = bitmap.width;
              this.canvas.height = bitmap.height;
              this.currentWidth = bitmap.width;
              this.currentHeight = bitmap.height;
            }
            this.ctx.drawImage(bitmap, 0, 0);
            this.framesRendered += 1;
          }
          bitmap.close();
        } else {
          this.framesSkipped += 1;
          await new Promise((r) => setTimeout(r, 120));
        }
      } catch (err) {
        if (this.isClosed || !this.isLoopActive || this.loopGeneration !== generation) break;
        this.framesSkipped += 1;
        if (this.framesRendered === 0 && this.framesSkipped > 5) {
          callbacks.onError(
            `No se pudo capturar la pantalla virtual #${captureId} vía ADB: ${
              err instanceof Error ? err.message : String(err)
            }`
          );
          break;
        }
        await new Promise((r) => setTimeout(r, 100));
      }
    }
  }

  private drawRgbaFrame(pixels: Uint8Array, width: number, height: number, forceOpaque: boolean): void {
    if (!this.canvas || !this.ctx) return;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      this.currentWidth = width;
      this.currentHeight = height;
    }
    const clamped = new Uint8ClampedArray(pixels.byteLength);
    clamped.set(pixels);
    if (forceOpaque) {
      for (let i = 3; i < clamped.length; i += 4) {
        clamped[i] = 255;
      }
    }
    const imageData = new ImageData(clamped, width, height);
    this.ctx.putImageData(imageData, 0, 0);
    this.framesRendered += 1;
  }

  private getTargetDisplayFlag(): string {
    return this.logicalDisplayId !== null ? `-d ${this.logicalDisplayId}` : '';
  }

  async injectPointer(action: PointerAction, normX: number, normY: number): Promise<void> {
    if (!this.adb) return;
    const x = Math.max(0, Math.min(this.currentWidth - 1, Math.round(normX * this.currentWidth)));
    const y = Math.max(0, Math.min(this.currentHeight - 1, Math.round(normY * this.currentHeight)));

    if (action === 'down') {
      this.dragStart = { x, y, time: Date.now() };
      return;
    }

    if (action === 'move') {
      return;
    }

    if (action === 'up') {
      const start = this.dragStart;
      this.dragStart = null;
      const targetFlag = this.getTargetDisplayFlag();
      if (!start) {
        await this.adb.subprocess.noneProtocol
          .spawnWaitText(`input ${targetFlag} tap ${x} ${y}`)
          .catch(() => undefined);
        return;
      }

      const dist = Math.hypot(x - start.x, y - start.y);
      if (dist < 10) {
        await this.adb.subprocess.noneProtocol
          .spawnWaitText(`input ${targetFlag} tap ${x} ${y}`)
          .catch(() => undefined);
      } else {
        const duration = Math.max(80, Math.min(600, Date.now() - start.time));
        await this.adb.subprocess.noneProtocol
          .spawnWaitText(`input ${targetFlag} swipe ${start.x} ${start.y} ${x} ${y} ${duration}`)
          .catch(() => undefined);
      }
    }
  }

  async injectGestureSwipe(
    fromNormX: number,
    fromNormY: number,
    toNormX: number,
    toNormY: number
  ): Promise<void> {
    if (!this.adb) return;
    const x1 = Math.round(fromNormX * this.currentWidth);
    const y1 = Math.round(fromNormY * this.currentHeight);
    const x2 = Math.round(toNormX * this.currentWidth);
    const y2 = Math.round(toNormY * this.currentHeight);
    const targetFlag = this.getTargetDisplayFlag();
    await this.adb.subprocess.noneProtocol
      .spawnWaitText(`input ${targetFlag} swipe ${x1} ${y1} ${x2} ${y2} 220`)
      .catch(() => undefined);
  }

  async injectScroll(normX: number, normY: number, scrollX: number, scrollY: number): Promise<void> {
    if (!this.adb) return;
    const x = Math.round(normX * this.currentWidth);
    const y = Math.round(normY * this.currentHeight);
    const dx = Math.round(scrollX * 180);
    const dy = Math.round(scrollY * 220);
    const x2 = Math.max(0, Math.min(this.currentWidth - 1, x + dx));
    const y2 = Math.max(0, Math.min(this.currentHeight - 1, y + dy));
    const targetFlag = this.getTargetDisplayFlag();
    await this.adb.subprocess.noneProtocol
      .spawnWaitText(`input ${targetFlag} swipe ${x} ${y} ${x2} ${y2} 140`)
      .catch(() => undefined);
  }

  async injectText(text: string): Promise<void> {
    if (!this.adb || !text) return;
    const targetFlag = this.getTargetDisplayFlag();
    const escaped = escapeAdbInputText(text);
    await this.adb.subprocess.noneProtocol
      .spawnWaitText(`input ${targetFlag} text "${escaped}"`)
      .catch(() => undefined);
  }

  async injectKeyCode(keyCode: AndroidKeyCodeValue): Promise<void> {
    if (!this.adb) return;
    const targetFlag = this.getTargetDisplayFlag();
    await this.adb.subprocess.noneProtocol
      .spawnWaitText(`input ${targetFlag} keyevent ${keyCode}`)
      .catch(() => undefined);
  }

  async startApp(packageName: string, preferFreeformWindow: boolean = true): Promise<void> {
    if (!this.adb) return;
    const displayArg = this.logicalDisplayId !== null ? `--display ${this.logicalDisplayId}` : '';
    const windowModeArg = preferFreeformWindow ? '--windowingMode 5' : '';
    try {
      const resolved = await this.adb.subprocess.noneProtocol.spawnWaitText(
        `cmd package resolve-activity --brief ${packageName}`
      );
      const component = resolved
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.includes('/'))
        .pop();
      if (component) {
        await this.adb.subprocess.noneProtocol.spawnWaitText(
          `am start ${displayArg} ${windowModeArg} -n ${component}`.trim()
        );
        return;
      }
    } catch {
      // Fallback via monkey
    }
    await this.adb.subprocess.noneProtocol
      .spawnWaitText(`monkey -p ${packageName} -c android.intent.category.LAUNCHER 1`)
      .catch(() => undefined);
  }

  async setDeviceClipboard(text: string): Promise<void> {
    if (!this.adb) return;
    const escaped = text.replace(/"/g, '\\"');
    await this.adb.subprocess.noneProtocol
      .spawnWaitText(`cmd clipboard set text "${escaped}"`)
      .catch(() => undefined);
  }

  async captureSnapshot(): Promise<Blob | undefined> {
    if (!this.canvas) return undefined;
    return new Promise((resolve) => {
      this.canvas?.toBlob((blob) => resolve(blob || undefined), 'image/png');
    });
  }

  async disconnect(): Promise<void> {
    this.isClosed = true;
    this.stopCurrentLoop();

    if (this.adb && this.startedCompanionService) {
      await this.adb.subprocess.noneProtocol
        .spawnWaitText(
          `am startservice -n ${COMPANION_SERVICE_COMPONENT} -a ${COMPANION_PACKAGE_ID}.STOP || am force-stop ${COMPANION_PACKAGE_ID}`
        )
        .catch(() => undefined);
    }

    if (this.adb && this.createdOverlayDisplay) {
      await this.adb.subprocess.noneProtocol
        .spawnWaitText('settings delete global overlay_display_devices')
        .catch(() => undefined);
    }

    try {
      await this.adb?.close();
    } catch {
      // ignore
    }
    this.adb = null;
    this.canvas = null;
    this.ctx = null;
    this.logicalDisplayId = null;
    this.surfaceFlingerId = null;
    this.createdOverlayDisplay = false;
    this.startedCompanionService = false;
    this.deviceInfo = null;
  }
}

export function mapBrowserKeyToAndroid(key: string): AndroidKeyCodeValue | null {
  const map: Record<string, AndroidKeyCodeValue> = {
    Enter: AndroidKey.Enter,
    Backspace: AndroidKey.Backspace,
    Tab: AndroidKey.Tab,
    Escape: AndroidKey.Escape,
    Delete: AndroidKey.Delete,
    ArrowUp: AndroidKey.ArrowUp,
    ArrowDown: AndroidKey.ArrowDown,
    ArrowLeft: AndroidKey.ArrowLeft,
    ArrowRight: AndroidKey.ArrowRight,
    Home: AndroidKey.HomeKey,
    End: AndroidKey.EndKey,
    PageUp: AndroidKey.PageUp,
    PageDown: AndroidKey.PageDown,
    ' ': AndroidKey.Space,
  };
  return map[key] ?? null;
}
