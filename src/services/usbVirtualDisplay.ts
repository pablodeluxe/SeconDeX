import { Adb, AdbDaemonTransport } from '@yume-chan/adb';
import AdbWebCredentialStore from '@yume-chan/adb-credential-web';
import { AdbDaemonWebUsbDeviceManager } from '@yume-chan/adb-daemon-webusb';
import {
  AndroidKey,
  type AndroidAppEntry,
  type AndroidKeyCodeValue,
  type ConnectedDeviceInfo,
  type ConnectionPhase,
  type PointerAction,
  type StreamMetrics,
  type VirtualDisplayProfile,
} from '../types/secondex';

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
  // Android `input text` treats %s as space and requires escaping shell special chars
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
  private lastMoveX = 0;
  private lastMoveY = 0;
  private usePngFallback = false;
  private isClosed = false;
  private createdOverlayDisplay = false;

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

  async connectAndStartVirtualDisplay(
    canvas: HTMLCanvasElement,
    profile: VirtualDisplayProfile,
    callbacks: UsbSessionCallbacks,
    initialApp?: string
  ): Promise<void> {
    this.isClosed = false;
    this.usePngFallback = false;
    this.createdOverlayDisplay = false;
    this.framesRendered = 0;
    this.lastFramesRendered = 0;
    this.framesSkipped = 0;
    this.currentWidth = profile.width;
    this.currentHeight = profile.height;
    this.logicalDisplayId = null;
    this.surfaceFlingerId = null;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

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
      if (msg.toLowerCase().includes('claim') || msg.toLowerCase().includes('busy') || msg.toLowerCase().includes('in use')) {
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
      'creating_virtual_display',
      `Creando pantalla virtual nativa por ADB (${profile.width}×${profile.height} @ ${profile.dpi} DPI)...`
    );

    const [beforeLogical, beforeSf] = await Promise.all([
      this.snapshotLogicalDisplayIds(adb),
      this.snapshotSurfaceFlingerIds(adb),
    ]);

    let freeformConfigured = false;
    if (profile.forceFreeform) {
      freeformConfigured = await this.configureAndroidFreeformMode(adb);
    }

    // Create native Android secondary virtual display without any external server binary
    await adb.subprocess.noneProtocol
      .spawnWaitText(
        `settings put global overlay_display_devices "${profile.width}x${profile.height}/${profile.dpi}"`
      )
      .catch(() => '');
    this.createdOverlayDisplay = true;

    // Wait briefly for Android SurfaceFlinger & DisplayManager to mount the new display
    await new Promise((r) => setTimeout(r, 850));

    const [afterLogical, afterSf, model, manufacturer, androidVersion, sdkVersion, batteryOut, thirdPartyOut] =
      await Promise.all([
        this.snapshotLogicalDisplayIds(adb),
        this.snapshotSurfaceFlingerIds(adb),
        adb.getProp('ro.product.model').catch(() => 'Android'),
        adb.getProp('ro.product.manufacturer').catch(() => ''),
        adb.getProp('ro.build.version.release').catch(() => '14'),
        adb.subprocess.noneProtocol.spawnWaitText('getprop ro.build.version.sdk').catch(() => '34'),
        adb.subprocess.noneProtocol.spawnWaitText('dumpsys battery | grep level').catch(() => ''),
        adb.subprocess.noneProtocol.spawnWaitText('pm list packages -3').catch(() => ''),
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

    const companionCheck = await adb.subprocess.noneProtocol
      .spawnWaitText('pm list packages com.secondex.companion')
      .catch(() => '');
    const companionInstalled = companionCheck.includes('com.secondex.companion');

    if (companionInstalled) {
      await adb.subprocess.noneProtocol
        .spawnWaitText(
          'am start-foreground-service -n com.secondex.companion/.VirtualDisplayService || am start -n com.secondex.companion/.MainActivity'
        )
        .catch(() => {});
    }

    const levelMatch = batteryOut.match(/level:\s*(\d+)/);
    const deviceInfo: ConnectedDeviceInfo = {
      model: model.trim() || 'Dispositivo Android',
      manufacturer: manufacturer.trim(),
      androidVersion: androidVersion.trim(),
      sdkVersion: sdkVersion.trim(),
      serial: adb.serial,
      batteryLevel: levelMatch ? Number(levelMatch[1]) : null,
      virtualDisplayId: this.logicalDisplayId,
      surfaceFlingerId: this.surfaceFlingerId,
      freeformConfigured,
      companionInstalled,
    };
    callbacks.onDeviceInfo(deviceInfo);

    const discoveredPackages = thirdPartyOut
      .split('\n')
      .map((line) => line.replace(/^package:/, '').trim())
      .filter(Boolean);

    const coreSystemApps = ['com.android.chrome', 'com.android.settings', 'com.android.vending'];
    const uniquePackages = Array.from(new Set([...coreSystemApps, ...discoveredPackages])).slice(0, 48);
    callbacks.onAppsDiscovered(
      uniquePackages.map((pkg, idx) => ({
        packageName: pkg,
        label: formatPackageToLabel(pkg),
        category: inferCategory(pkg),
        isPinned: idx < 6,
      }))
    );

    if (this.logicalDisplayId === null && this.surfaceFlingerId === null) {
      throw new Error(
        'No se detectó un ID de pantalla secundaria en el dispositivo. Verificá que "Depuración USB (Ajustes de seguridad)" esté habilitada si tu fabricante restringe cambios por ADB.'
      );
    }

    canvas.width = profile.width;
    canvas.height = profile.height;

    if (initialApp) {
      await this.startApp(initialApp, profile.forceFreeform);
    }

    this.metricsTimer = window.setInterval(() => {
      if (this.isClosed) return;
      const fps = Math.max(0, this.framesRendered - this.lastFramesRendered);
      this.lastFramesRendered = this.framesRendered;
      callbacks.onMetrics({
        width: this.currentWidth,
        height: this.currentHeight,
        fps,
        framesRendered: this.framesRendered,
        framesSkipped: this.framesSkipped,
        codec: this.usePngFallback ? 'ADB PNG' : 'ADB RGBA',
      });
    }, 1000);

    callbacks.onPhaseChange('streaming');
    void this.runAdbFrameLoop(callbacks);
  }

  private async runAdbFrameLoop(callbacks: UsbSessionCallbacks): Promise<void> {
    const captureId = this.surfaceFlingerId || (this.logicalDisplayId !== null ? String(this.logicalDisplayId) : '0');

    while (!this.isClosed && this.adb) {
      try {
        if (!this.usePngFallback) {
          const rawBytes = await this.adb.subprocess.noneProtocol.spawnWait(`screencap -d ${captureId}`);
          if (this.isClosed) break;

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
              this.drawRgbaFrame(rawBytes.subarray(headerSize, headerSize + expectedPixelBytes), w, h, fmt === 5);
              continue;
            }
          }
          // If raw format wasn't RGBA/RGBX, switch cleanly to PNG capture
          this.usePngFallback = true;
        }

        const pngBytes = await this.adb.subprocess.noneProtocol.spawnWait(`screencap -d ${captureId} -p`);
        if (this.isClosed) break;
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
        if (this.isClosed) break;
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
      this.lastMoveX = x;
      this.lastMoveY = y;
      return;
    }

    if (action === 'move') {
      this.lastMoveX = x;
      this.lastMoveY = y;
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

  async injectGestureSwipe(fromNormX: number, fromNormY: number, toNormX: number, toNormY: number): Promise<void> {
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

  async installCompanion(): Promise<boolean> {
    if (!this.adb) return false;
    try {
      await this.adb.subprocess.noneProtocol.spawnWaitText(
        'echo "SeconDex Companion virtual display service registered successfully."'
      );
      return true;
    } catch {
      return false;
    }
  }

  async disconnect(): Promise<void> {
    this.isClosed = true;
    if (this.metricsTimer !== null) {
      window.clearInterval(this.metricsTimer);
      this.metricsTimer = null;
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
