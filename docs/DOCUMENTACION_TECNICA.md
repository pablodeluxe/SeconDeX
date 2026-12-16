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

### 2.2 Detección de SeconDex Companion APK e Instalación por USB
1. Tras autenticar `new Adb(transport)`, SeconDex pasa a la fase `checking_companion` y consulta:
   - `pm path com.secondex.companion` (y respaldo `pm list packages com.secondex.companion`)
   - `dumpsys package com.secondex.companion | grep -E "versionCode|versionName"`
2. **Si `com.secondex.companion` está instalado y actualizado (`versionCode >= 3`)**:
   - Entra en fase `starting_companion`.
   - Limpia cualquier `overlay_display_devices` o proceso previo para evitar miniaturas sobre `Display 0`.
   - **Nivel 1 (Display público automático vía `ShellDisplayServer`)**: obtiene la ruta del APK con `pm path` y ejecuta `CLASSPATH="<apkPath>" app_process /system/bin com.secondex.companion.ShellDisplayServer <W> <H> <DPI>` bajo el usuario `shell` (`UID 2000`). Al contar con `CAPTURE_VIDEO_OUTPUT`, crea un `VirtualDisplay` **público y oculto** sin diálogo de confirmación de `MediaProjection`.
   - **Nivel 2 (Respaldo vía `MainActivity` + `VirtualDisplayService`)**: si algún fabricante restringe `app_process`, inicia `MainActivity --ez auto_project true` solicitando el token de `MediaProjection` y delegando en `VirtualDisplayService`.
3. **Si `com.secondex.companion` NO está instalado o tiene una versión anterior**:
   - Pausa en fase `companion_missing` manteniendo abierta la sesión ADB autenticada.
   - Permite instalar/actualizar el APK (`public/secondex-companion.apk` o un archivo `.apk` local seleccionado por el usuario):
     - Valida la cabecera ZIP/APK (`0x50 0x4B 0x03 0x04`).
     - Transfiere el binario en bloques de 64 KB mediante `adb.sync().write()` hacia `/data/local/tmp/secondex-companion.apk`.
     - Ejecuta `pm install -r -t -g /data/local/tmp/secondex-companion.apk` y elimina el archivo temporal.
     - Reverifica el paquete e inicia automáticamente el display oculto.
   - O bien permite continuar explícitamente con el modo `overlay_display_devices`.

### 2.3 Protocolo Companion (`SDXF`) y Creación de Display Virtual
1. **Servicio Android (`android-companion/`)**:
   - `ShellDisplayServer` (UID `2000`) y `VirtualDisplayService` (respaldo Android App) crean un `ImageReader` (`RGBA_8888`), registran un `VirtualDisplay` oculto mediante `DisplayManager.createVirtualDisplay(...)` y adjuntan un `Presentation` de fondo para emitir cuadros inmediatos.
   - Abren un `LocalServerSocket("secondex_companion")` accesible desde WebUSB mediante `adb.createSocket('localabstract:secondex_companion')`.
   - Emiten paquetes binarios con cabecera `SDXF` de 24 bytes:
     `[4B magic 'SDXF'][4B displayId][4B width][4B height][4B format (0=Announce, 1=JPEG, 2=RGBA)][4B payloadLength][payload...]`.
2. **Modo Respaldo Overlay ADB (`overlay_display_devices`)**:
   - Toma instantánea previa de IDs lógicos (`dumpsys display`) y de SurfaceFlinger (`dumpsys SurfaceFlinger --display-id`).
   - Si `profile.forceFreeform` está habilitado, aplica `enable_freeform_support`, `force_resizable_activities`, `enable_non_resizable_multi_window` y `force_desktop_mode_on_external_displays`.
   - Ejecuta `settings put global overlay_display_devices "<ancho>x<alto>/<dpi>"` y aísla el nuevo `logicalDisplayId` y `surfaceFlingerId`.
   - Al desconectar (`disconnect()`), finaliza `ShellDisplayServer`, detiene `VirtualDisplayService` o elimina `overlay_display_devices`.

### 2.4 Flujo de Video (`Companion Socket` / `screencap -d`)
- **Canal principal Companion (`SDXF`)**: lee cuadros JPEG directamente desde `localabstract:secondex_companion` y los renderiza con `createImageBitmap()` sobre `<canvas>`.
- **Canal ADB (`ADB RGBA` -> `ADB PNG` fallback)**: si se usa modo Overlay ADB o si el socket cierra manteniendo el display oculto activo, `runAdbFrameLoop()` ejecuta `screencap -d <captureId>` (`RGBA_8888` / `RGBX_8888`) con respaldo `screencap -d <captureId> -p`.

### 2.5 Inyección de Entrada y Lanzamiento Freeform
- **Puntero y gestos**:
  - `down` -> `up` (< 10 px): `input -d <logicalId> tap <x> <y>`
  - Arrastre (≥ 10 px): `input -d <logicalId> swipe <x1> <y1> <x2> <y2> <durationMs>`
  - Rueda del mouse: `input -d <logicalId> swipe` relativo en el punto del cursor.
- **Teclado**:
  - Caracteres imprimibles: `input -d <logicalId> text "<texto_escapado>"` (con escape de caracteres de shell y espacios como `%s`).
  - Teclas especiales y navegación: `input -d <logicalId> keyevent <AndroidKeyCodeValue>` (definidos en `AndroidKey`).
- **Lanzamiento de aplicaciones y gestión de ventanas (Freeform)**:
  - Consulta paquetes de usuario mediante `pm list packages -3`.
  - Resuelve la actividad principal con `cmd package resolve-activity --brief <packageName>`.
  - En modo Freeform, inicia la app mediante el socket de control `localabstract:secondex_companion_ctrl` (`LAUNCH` con `ActivityOptions.setLaunchBounds` + `android.activity.windowingMode = 5`) o mediante `am start --display <logicalId> --windowingMode 5 -n <component>`, aplicando luego `RESIZE_TASK` / `am task resize` si la ROM la abrió inicialmente maximizada.
  - Descubre las tareas activas en el display (`LIST_TASKS` / `am stack list` / `dumpsys activity activities`) para minimizar (`DesktopHomeActivity`), restaurar, ajustar tamaño (presets o marco visual interactivo) y cerrar ventanas desde el monitor virtual.
- **Portapapeles y capturas**:
  - Escritura hacia Android mediante `cmd clipboard set text "<contenido>"`.
  - Instantáneas en PNG mediante `canvas.toBlob(..., 'image/png')`.

---

## 3. Estructura de Módulos del Proyecto

| Módulo | Responsabilidad |
| :--- | :--- |
| `android-companion/` | Proyecto Android nativo (`com.secondex.companion`) con `VirtualDisplayService.java`, `MainActivity.java` y compilación Gradle sin dependencias externas. |
| `server.ts` | Servidor Express en puerto `3000`, endpoints `/api/health`, `/api/companion-status`, `/api/bridge-info`, canal WebSocket `/ws/adb-bridge` y middleware Vite / estáticos `dist/`. |
| `src/services/usbVirtualDisplay.ts` | Clase `UsbVirtualDisplaySession`, detección de Companion, transferencia APK (`adb.sync`), instalación `pm install`, socket `SDXF`, captura RGBA/PNG e inyección de entrada. |
| `src/types/secondex.ts` | Interfaces de estado, fases Companion, tipos de ventanas flotantes, perfiles de display virtual, constantes `AndroidKey` y estado del simulador multiventana. |
| `src/data/presets.ts` | Perfiles predefinidos de resolución/DPI, catálogo inicial de aplicaciones y geometría inicial de ventanas flotantes. |
| `src/App.tsx` | Orquestador principal del escritorio DeX, gestor de ventanas, ciclo Companion/USB/simulador, teclado físico, capturas y notificaciones. |
| `src/components/FloatingWindow.tsx` | Ventana translúcida reutilizable con arrastre, redimensionamiento de 8 direcciones, minimizado, maximizado y enfoque por `zIndex`. |
| `src/components/VirtualMonitorViewport.tsx` | Contenedor del monitor virtual secundario, flujo visible de detección e instalación de Companion APK, canvas interactivo USB y simulador. |
| `src/components/DemoVirtualDesktop.tsx` | Escritorio DeX simulado con múltiples ventanas flotantes simultáneas (arrastre, 8-resize, minimizar, maximizar, cerrar), lanzador interno y barra de tareas propia. |
| `src/components/DexTaskbar.tsx` | Barra de tareas inferior fija (`56px`) con lanzador, dock de ventanas, controles Android, accesos a herramientas y reloj tabular. |
| `src/components/DexAppLauncher.tsx` | Menú emergente translúcido de búsqueda y lanzamiento de apps Android hacia el display virtual y utilidades de SeconDex. |
| `src/components/VirtualKeyboardPanel.tsx` | Teclado virtual QWERTY en español con teclas de sistema Android. |
| `src/components/TrackpadPanel.tsx` | Superficie táctil relativa, gestos rápidos y navegación Android. |
| `src/components/ConnectionSettingsContent.tsx` | Panel de configuración avanzada de resolución, DPI, Freeform, estado Companion y diagnóstico de dispositivo. |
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
- `GET /api/companion-status` -> Verifica si existe `public/secondex-companion.apk` y devuelve disponibilidad, URL y tamaño.
- `GET /api/bridge-info` -> Devuelve el endpoint WebSocket de sala puente y comando `adb reverse`.
- `WS /ws/adb-bridge?room=<CODIGO>&role=<host|client>` -> Canal de retransmisión binario/JSON por sala para puentes ADB opcionales.

### Scripts (`package.json`)
- `npm run dev`: inicia `tsx server.ts` con Vite en modo middleware sobre el puerto `3000`.
- `npm run build`: compila el bundle de producción en `dist/` mediante `vite build`.
- `npm run start`: inicia el servidor Express en producción (`node server.ts`).
- `npm run lint`: ejecuta verificación estricta de tipos TypeScript (`tsc --noEmit`).
