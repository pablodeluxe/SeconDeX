# Documentación Técnica — SeconDex

**Despliegue en producción:** [https://secondex.vercel.app/](https://secondex.vercel.app/)

## 1. Arquitectura General del Sistema

SeconDex es una aplicación web full-stack construida con **React 19 + TypeScript + Tailwind CSS v4** en el frontend y un servidor **Node.js + Express + WebSocket (`ws`)** con integración de **Vite** en desarrollo.

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        Cliente Web SeconDex (React SPA)                     │
│                                                                             │
│  ┌────────────────────┐  ┌────────────────────┐  ┌───────────────────────┐  │
│  │ Gestor de Ventanas │  │  Barra de Tareas   │  │ Almacenamiento Local  │  │
│  │  (Drag / 8-Resize  │  │  y Lanzador DeX    │  │ • localStorage (perf) │  │
│  │  Min / Max / Z)    │  │  (Apps + Tray)     │  │ • IndexedDB (RSA ADB) │  │
│  └─────────┬──────────┘  └─────────┬──────────┘  └──────────┬────────────┘  │
│            │                       │                        │               │
│  ┌─────────▼───────────────────────▼────────────────────────▼────────────┐  │
│  │                     Módulos de Interfaz Flotantes                     │  │
│  │  • VirtualMonitorViewport (Canvas USB + Simulador DeX Multiventana)   │  │
│  │  • ConnectionSettingsContent (Geometría, DPI y diagnóstico ADB)       │  │
│  │  • VirtualKeyboardPanel · TrackpadPanel · Clipboard · Captures        │  │
│  └─────────┬──────────────────────────────────────────────┬──────────────┘  │
│            │                                              │                 │
│  ┌─────────▼──────────────────────────┐    ┌──────────────▼──────────────┐  │
│  │ Motor USB Nativo (Sin scrcpy)      │    │ DemoVirtualDesktop          │  │
│  │ • @yume-chan/adb-daemon-webusb     │    │ • Multiventana 16:9 local   │  │
│  │ • @yume-chan/adb + credential-web  │    │ • Drag / Resize / Min / Max │  │
│  │ • ADB overlay_display_devices      │    └─────────────────────────────┘  │
│  │ • screencap -d (RGBA -> PNG fallback)                                    │
│  │ • input -d / am start --windowingMode 5                                  │
│  └─────────┬──────────────────────────┘                                     │
└────────────┼────────────────────────────────────────────────────────────────┘
             │ Cable USB (WebUSB)                        HTTP / WS (Puerto 3000)
             ▼                                                         │
┌─────────────────────────────┐                         ┌──────────────▼──────┐
│      Teléfono Android       │                         │ Servidor Express    │
│  • adbd (Depuración USB)    │                         │ • /api/health       │
│  • SurfaceFlinger / Display │                         │ • /api/bridge-info  │
│  • Display Virtual #N       │                         │ • /ws/adb-bridge    │
└─────────────────────────────┘                         └─────────────────────┘
```

---

## 2. Motor de Pantalla Virtual USB sin `scrcpy`

A diferencia de soluciones que requieren compilar, alojar o empujar un servidor Java (`scrcpy-server.jar`) hacia el dispositivo, `UsbVirtualDisplaySession` opera **100% sobre el protocolo ADB estándar** directamente desde el navegador mediante WebUSB.

### 2.1 Autenticación y Transporte WebUSB
1. **Detección de entorno**: `isWebUsbEnvironmentSupported()` verifica `navigator.usb` y detecta ejecución embebida (`window.self !== window.top`).
2. **Selección y apertura USB**: `AdbDaemonWebUsbDeviceManager.BROWSER.requestDevice()` solicita acceso al dispositivo Android y `device.connect()` reclama la interfaz ADB USB.
3. **Handshake RSA**: `AdbWebCredentialStore('SeconDex@Browser')` genera y persiste un par de claves RSA en `IndexedDB` usando Web Crypto API, autenticando con `AdbDaemonTransport.authenticate(...)` e instanciando `new Adb(transport)`.

### 2.2 Creación y Descubrimiento del Display Virtual Secundario
1. Antes de crear el display secundario, SeconDex toma una instantánea de los displays existentes:
   - IDs lógicos mediante `dumpsys display | grep -E "Display [0-9]+:|mDisplayId="`.
   - IDs físicos/virtuales de SurfaceFlinger mediante `dumpsys SurfaceFlinger --display-id`.
2. Si `profile.forceFreeform` está habilitado, configura mediante `settings put global`:
   - `enable_freeform_support 1`
   - `force_resizable_activities 1`
   - `enable_non_resizable_multi_window 1`
   - `force_desktop_mode_on_external_displays 1`
3. Crea el display secundario virtual con la resolución y densidad elegidas:
   - `settings put global overlay_display_devices "<ancho>x<alto>/<dpi>"`
4. Espera la inicialización en `SurfaceFlinger`/`DisplayManager` (~850 ms) y compara los IDs posteriores contra la instantánea inicial para aislar:
   - `logicalDisplayId`: utilizado en comandos `input -d <id>` y `am start --display <id>`.
   - `surfaceFlingerId`: utilizado en `screencap -d <id>`.
5. Al desconectar (`disconnect()`), ejecuta `settings delete global overlay_display_devices` para desmontar limpiamente la pantalla virtual del teléfono.

### 2.3 Flujo de Video por ADB (`screencap -d`)
El bucle asíncrono `runAdbFrameLoop()` captura cuadros únicamente del display virtual secundario:
1. **Modo rápido sin compresión (`ADB RGBA`)**:
   - Ejecuta `screencap -d <captureId>` por el canal binario `adb.subprocess.noneProtocol.spawnWait(...)`.
   - Lee la cabecera little-endian (`width`, `height`, `format`, y opcionalmente `dataspace` en cabeceras de 16 bytes vs 12 bytes).
   - Valida `format === 1` (`RGBA_8888`) o `format === 5` (`RGBX_8888`, forzando canal alfa a `255`), construye `ImageData` y dibuja directamente sobre `<canvas>` con `ctx.putImageData()`.
2. **Fallback automático (`ADB PNG`)**:
   - Si el dispositivo devuelve un formato de píxel no estándar, cambia automáticamente a `screencap -d <captureId> -p`, decodifica el buffer PNG con `createImageBitmap()` y lo dibuja en el `<canvas>`.

### 2.4 Inyección de Entrada y Lanzamiento Freeform
- **Puntero y gestos**:
  - `down` -> `up` (< 10 px): `input -d <logicalId> tap <x> <y>`
  - Arrastre (≥ 10 px): `input -d <logicalId> swipe <x1> <y1> <x2> <y2> <durationMs>`
  - Rueda del mouse: `input -d <logicalId> swipe` relativo en el punto del cursor.
- **Teclado**:
  - Caracteres imprimibles: `input -d <logicalId> text "<texto_escapado>"` (con escape de caracteres de shell y espacios como `%s`).
  - Teclas especiales y navegación: `input -d <logicalId> keyevent <AndroidKeyCodeValue>` (definidos en `AndroidKey`).
- **Lanzamiento de aplicaciones**:
  - Consulta paquetes de usuario mediante `pm list packages -3`.
  - Resuelve la actividad principal con `cmd package resolve-activity --brief <packageName>`.
  - Ejecuta `am start --display <logicalId> --windowingMode 5 -n <component>` (donde `5` corresponde a `WINDOWING_MODE_FREEFORM`) con respaldo vía `monkey`.
- **Portapapeles y capturas**:
  - Escritura hacia Android mediante `cmd clipboard set text "<contenido>"`.
  - Instantáneas en PNG mediante `canvas.toBlob(..., 'image/png')`.

---

## 3. Estructura de Módulos del Proyecto

| Módulo | Responsabilidad |
| :--- | :--- |
| `server.ts` | Servidor Express en puerto `3000`, endpoint `/api/health`, `/api/bridge-info`, canal WebSocket `/ws/adb-bridge` y middleware Vite en desarrollo / archivos estáticos `dist/` en producción. |
| `src/services/usbVirtualDisplay.ts` | Clase `UsbVirtualDisplaySession`, gestión de ciclo de vida WebUSB/ADB, captura RGBA/PNG, inyección de entrada y mapeo de teclas. |
| `src/types/secondex.ts` | Interfaces de estado, tipos de ventanas flotantes, perfiles de display virtual, constantes `AndroidKey` y estado del simulador multiventana. |
| `src/data/presets.ts` | Perfiles predefinidos de resolución/DPI, catálogo inicial de aplicaciones y geometría inicial de ventanas flotantes. |
| `src/App.tsx` | Orquestador principal del escritorio DeX, gestor de ventanas, estado de conexión USB/simulador, teclado físico, capturas y notificaciones. |
| `src/components/FloatingWindow.tsx` | Ventana translúcida reutilizable con arrastre, redimensionamiento de 8 direcciones, minimizado, maximizado y enfoque por `zIndex`. |
| `src/components/VirtualMonitorViewport.tsx` | Contenedor del monitor virtual secundario, selector de perfil, gestión de contexto `iframe`, canvas interactivo USB y montaje del simulador. |
| `src/components/DemoVirtualDesktop.tsx` | Escritorio DeX simulado con múltiples ventanas flotantes simultáneas (arrastre, 8-resize, minimizar, maximizar, cerrar), lanzador interno y barra de tareas propia. |
| `src/components/DexTaskbar.tsx` | Barra de tareas inferior fija (`56px`) con lanzador, dock de ventanas, controles Android, accesos a herramientas y reloj tabular. |
| `src/components/DexAppLauncher.tsx` | Menú emergente translúcido de búsqueda y lanzamiento de apps Android hacia el display virtual y utilidades de SeconDex. |
| `src/components/VirtualKeyboardPanel.tsx` | Teclado virtual QWERTY en español con teclas de sistema Android. |
| `src/components/TrackpadPanel.tsx` | Superficie táctil relativa, gestos rápidos y navegación Android. |
| `src/components/ConnectionSettingsContent.tsx` | Panel de configuración avanzada de resolución, DPI, Freeform y diagnóstico de dispositivo. |
| `src/components/UtilityPanels.tsx` | Paneles flotantes de `ClipboardPanel` y `CapturesPanel`. |

---

## 4. Modelo de Estado y Persistencia

- **Preferencias de display virtual (`localStorage`)**: clave `secondex.virtualDisplayProfile.v1` que conserva resolución, DPI, `vdSystemDecorations` y `forceFreeform`.
- **Credenciales ADB (`IndexedDB`)**: administradas automáticamente por `@yume-chan/adb-credential-web` bajo el identificador `SeconDex@Browser`.
- **Estado en memoria de sesión**: ventanas flotantes del escritorio, aplicaciones descubiertas vía ADB, métricas reales (`width`, `height`, `fps`, `framesRendered`, `framesSkipped`, `codec`) y capturas tomadas durante la sesión.

---

## 5. Endpoints del Servidor y Scripts

### Endpoints HTTP / WebSocket (`server.ts`)
- `GET /api/health` -> Devuelve `{ ok: true, mode: "pure-adb-webusb" }`.
- `GET /api/bridge-info` -> Devuelve el endpoint WebSocket de sala puente y comando `adb reverse`.
- `WS /ws/adb-bridge?room=<CODIGO>&role=<host|client>` -> Canal de retransmisión binario/JSON por sala para puentes ADB opcionales.

### Scripts (`package.json`)
- `npm run dev`: inicia `tsx server.ts` con Vite en modo middleware sobre el puerto `3000`.
- `npm run build`: compila el bundle de producción en `dist/` mediante `vite build`.
- `npm run start`: inicia el servidor Express en producción (`node server.ts`).
- `npm run lint`: ejecuta verificación estricta de tipos TypeScript (`tsc --noEmit`).
