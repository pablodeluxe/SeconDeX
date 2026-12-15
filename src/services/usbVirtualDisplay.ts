import { Adb, AdbDaemonTransport } from '@yume-chan/adb';
import AdbWebCredentialStore from '@yume-chan/adb-credential-web';
import { AdbDaemonWebUsbDeviceManager } from '@yume-chan/adb-daemon-webusb';
import { AdbScrcpyClient, AdbScrcpyOptionsLatest } from '@yume-chan/adb-scrcpy';
import {
  AndroidKeyCode,
  AndroidKeyEventAction,
  AndroidKeyEventMeta,
  AndroidMotionEventAction,
  AndroidMotionEventButton,
  ScrcpyControlMessageWriter,
  ScrcpyNewDisplay,
  ScrcpyPointerId,
} from '@yume-chan/scrcpy';
import {
  BitmapVideoFrameRenderer,
  WebCodecsVideoDecoder,
  WebGLVideoFrameRenderer,
} from '@yume-chan/scrcpy-decoder-webcodecs';
import { ReadableStream as ExtraReadableStream } from '@yume-chan/stream-extra';
import type {
  AndroidAppEntry,
  ConnectedDeviceInfo,
  ConnectionPhase,
  StreamMetrics,
  VirtualDisplayProfile,
} from '../types/secondex';

const SCRCPY_SERVER_DEVICE_PATH = '/data/local/tmp/scrcpy-server.jar';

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
  if (!WebCodecsVideoDecoder.isSupported) {
    return {
      supported: false,
      isEmbeddedIframe,
      reason:
        'Tu navegador no soporta decodificación de video por hardware WebCodecs.',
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

export class UsbVirtualDisplaySession {
  private adb: Adb | null = null;
  private scrcpyClient: AdbScrcpyClient<AdbScrcpyOptionsLatest<true>> | null = null;
  private decoder: WebCodecsVideoDecoder | null = null;
  private controller: ScrcpyControlMessageWriter | undefined;
  private metricsTimer: number | null = null;
  private lastFramesRendered = 0;
  private currentWidth = 1920;
  private currentHeight = 1080;
  private currentCodec = 'H.264';
  private isClosed = false;

  async connectAndStartVirtualDisplay(
    canvas: HTMLCanvasElement,
    profile: VirtualDisplayProfile,
    callbacks: UsbSessionCallbacks,
    initialApp?: string
  ): Promise<void> {
    this.isClosed = false;
    this.currentWidth = profile.width;
    this.currentHeight = profile.height;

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

    callbacks.onPhaseChange('authenticating_adb', 'Estableciendo conexión ADB. Aceptá la depuración USB en tu teléfono si aparece el aviso...');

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

    // Fetch device info in parallel
    const [model, manufacturer, androidVersion, sdkVersion, batteryOut, thirdPartyOut] = await Promise.all([
      adb.getProp('ro.product.model').catch(() => 'Android'),
      adb.getProp('ro.product.manufacturer').catch(() => ''),
      adb.getProp('ro.build.version.release').catch(() => '14'),
      adb.getProp('ro.build.version.sdk').catch(() => '34'),
      adb.subprocess.noneProtocol.spawnWaitText('dumpsys battery | grep level').catch(() => ''),
      adb.subprocess.noneProtocol.spawnWaitText('pm list packages -3').catch(() => ''),
    ]);

    const levelMatch = batteryOut.match(/level:\s*(\d+)/);
    callbacks.onDeviceInfo({
      model: model.trim() || 'Dispositivo Android',
      manufacturer: manufacturer.trim(),
      androidVersion: androidVersion.trim(),
      sdkVersion: sdkVersion.trim(),
      serial: adb.serial,
      batteryLevel: levelMatch ? Number(levelMatch[1]) : null,
    });

    const discoveredPackages = thirdPartyOut
      .split('\n')
      .map((line) => line.replace(/^package:/, '').trim())
      .filter(Boolean);

    const coreSystemApps = [
      'com.android.chrome',
      'com.android.settings',
      'com.android.vending',
    ];

    const uniquePackages = Array.from(new Set([...coreSystemApps, ...discoveredPackages])).slice(0, 48);
    callbacks.onAppsDiscovered(
      uniquePackages.map((pkg, idx) => ({
        packageName: pkg,
        label: formatPackageToLabel(pkg),
        category: inferCategory(pkg),
        isPinned: idx < 6,
      }))
    );

    callbacks.onPhaseChange('pushing_server', 'Preparando motor de pantalla virtual en el teléfono...');

    const response = await fetch('/api/scrcpy-server');
    if (!response.ok) {
      throw new Error('No se pudo obtener el binario scrcpy-server desde el servidor.');
    }
    const serverBuffer = new Uint8Array(await response.arrayBuffer());

    const serverStream = new ExtraReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(serverBuffer);
        controller.close();
      },
    });

    await AdbScrcpyClient.pushServer(adb, serverStream, SCRCPY_SERVER_DEVICE_PATH);

    callbacks.onPhaseChange(
      'creating_virtual_display',
      `Creando pantalla virtual secundaria (${profile.width}×${profile.height} @ ${profile.dpi} DPI)...`
    );

    const newDisplay = new ScrcpyNewDisplay(profile.width, profile.height, profile.dpi);
    const options = new AdbScrcpyOptionsLatest(
      {
        video: true,
        audio: false,
        control: true,
        newDisplay,
        vdSystemDecorations: profile.vdSystemDecorations,
        videoBitRate: profile.bitRateMbps * 1_000_000,
        maxFps: profile.maxFps,
        videoCodec: 'h264',
        cleanup: true,
        powerOn: false,
      },
      undefined
    );

    const scrcpyClient = await AdbScrcpyClient.start(adb, SCRCPY_SERVER_DEVICE_PATH, options);
    this.scrcpyClient = scrcpyClient;
    this.controller = scrcpyClient.controller;

    if (initialApp && this.controller) {
      await this.controller.startApp(initialApp, { searchByName: false });
    }

    if (scrcpyClient.clipboard) {
      void this.consumeClipboard(scrcpyClient.clipboard, callbacks);
    }

    const videoStream = await scrcpyClient.videoStream;
    if (!videoStream) {
      throw new Error('El teléfono no devolvió un flujo de video para la pantalla virtual.');
    }

    const renderer = WebGLVideoFrameRenderer.isSupported
      ? new WebGLVideoFrameRenderer(canvas, true)
      : new BitmapVideoFrameRenderer(canvas);

    const decoder = new WebCodecsVideoDecoder({
      codec: videoStream.metadata.codec,
      renderer,
    });
    this.decoder = decoder;
    this.currentCodec = String(videoStream.metadata.codec).toUpperCase();

    decoder.sizeChanged(({ width, height }) => {
      if (width > 0 && height > 0) {
        this.currentWidth = width;
        this.currentHeight = height;
        canvas.width = width;
        canvas.height = height;
      }
    });

    this.lastFramesRendered = 0;
    this.metricsTimer = window.setInterval(() => {
      if (!this.decoder || this.isClosed) return;
      const rendered = this.decoder.framesRendered;
      const fps = Math.max(0, rendered - this.lastFramesRendered);
      this.lastFramesRendered = rendered;
      callbacks.onMetrics({
        width: this.decoder.width || this.currentWidth,
        height: this.decoder.height || this.currentHeight,
        fps,
        framesRendered: rendered,
        framesSkipped: this.decoder.framesSkipped,
        codec: this.currentCodec,
      });
    }, 1000);

    callbacks.onPhaseChange('streaming');

    void videoStream.stream
      .pipeTo(decoder.writable)
      .catch((err) => {
        if (!this.isClosed) {
          callbacks.onError(`Se interrumpió el flujo de la pantalla virtual: ${String(err)}`);
        }
      });

    void scrcpyClient.exited.then(() => {
      if (!this.isClosed) {
        callbacks.onPhaseChange('disconnected', 'La sesión de pantalla virtual finalizó.');
      }
    });
  }

  private async consumeClipboard(
    stream: AdbScrcpyClient<AdbScrcpyOptionsLatest<true>>['clipboard'],
    callbacks: UsbSessionCallbacks
  ) {
    if (!stream) return;
    const reader = stream.getReader();
    try {
      while (!this.isClosed) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) callbacks.onClipboardFromDevice(value);
      }
    } catch {
      // Ignore stream termination
    } finally {
      reader.releaseLock();
    }
  }

  async injectPointer(
    action: AndroidMotionEventAction,
    normX: number,
    normY: number,
    buttons: number = AndroidMotionEventButton.Primary
  ): Promise<void> {
    if (!this.controller) return;
    const videoWidth = Math.max(1, this.currentWidth);
    const videoHeight = Math.max(1, this.currentHeight);
    const pointerX = Math.max(0, Math.min(videoWidth - 1, Math.round(normX * videoWidth)));
    const pointerY = Math.max(0, Math.min(videoHeight - 1, Math.round(normY * videoHeight)));

    await this.controller.injectTouch({
      action,
      pointerId: ScrcpyPointerId.VirtualMouse,
      pointerX,
      pointerY,
      videoWidth,
      videoHeight,
      pressure: action === AndroidMotionEventAction.Up ? 0 : 1,
      actionButton: buttons,
      buttons,
    });
  }

  async injectScroll(normX: number, normY: number, scrollX: number, scrollY: number): Promise<void> {
    if (!this.controller) return;
    const videoWidth = Math.max(1, this.currentWidth);
    const videoHeight = Math.max(1, this.currentHeight);
    const pointerX = Math.max(0, Math.min(videoWidth - 1, Math.round(normX * videoWidth)));
    const pointerY = Math.max(0, Math.min(videoHeight - 1, Math.round(normY * videoHeight)));
    await this.controller.injectScroll({
      pointerX,
      pointerY,
      videoWidth,
      videoHeight,
      scrollX,
      scrollY,
      buttons: 0,
    });
  }

  async injectText(text: string): Promise<void> {
    if (!this.controller || !text) return;
    await this.controller.injectText(text);
  }

  async injectKeyCode(keyCode: AndroidKeyCode, metaState: AndroidKeyEventMeta = AndroidKeyEventMeta.None): Promise<void> {
    if (!this.controller) return;
    await this.controller.injectKeyCode({
      action: AndroidKeyEventAction.Down,
      keyCode,
      repeat: 0,
      metaState,
    });
    await this.controller.injectKeyCode({
      action: AndroidKeyEventAction.Up,
      keyCode,
      repeat: 0,
      metaState,
    });
  }

  async startApp(packageName: string): Promise<void> {
    if (!this.controller) return;
    await this.controller.startApp(packageName, { searchByName: false });
  }

  async setDeviceClipboard(text: string): Promise<void> {
    if (!this.controller) return;
    await this.controller.setClipboard({
      sequence: BigInt(Date.now()),
      paste: false,
      content: text,
    });
  }

  async captureSnapshot(): Promise<Blob | undefined> {
    if (!this.decoder) return undefined;
    return this.decoder.snapshot();
  }

  async disconnect(): Promise<void> {
    this.isClosed = true;
    if (this.metricsTimer !== null) {
      window.clearInterval(this.metricsTimer);
      this.metricsTimer = null;
    }
    try {
      await this.scrcpyClient?.close();
    } catch {
      // ignore
    }
    try {
      this.decoder?.dispose();
    } catch {
      // ignore
    }
    try {
      await this.adb?.close();
    } catch {
      // ignore
    }
    this.scrcpyClient = null;
    this.decoder = null;
    this.adb = null;
    this.controller = undefined;
  }
}

export function mapBrowserKeyToAndroid(key: string): AndroidKeyCode | null {
  const map: Record<string, AndroidKeyCode> = {
    Enter: AndroidKeyCode.Enter,
    Backspace: AndroidKeyCode.Backspace,
    Tab: AndroidKeyCode.Tab,
    Escape: AndroidKeyCode.Escape,
    Delete: AndroidKeyCode.Delete,
    ArrowUp: AndroidKeyCode.ArrowUp,
    ArrowDown: AndroidKeyCode.ArrowDown,
    ArrowLeft: AndroidKeyCode.ArrowLeft,
    ArrowRight: AndroidKeyCode.ArrowRight,
    Home: AndroidKeyCode.Home,
    End: AndroidKeyCode.End,
    PageUp: AndroidKeyCode.PageUp,
    PageDown: AndroidKeyCode.PageDown,
    ' ': AndroidKeyCode.Space,
  };
  return map[key] ?? null;
}
