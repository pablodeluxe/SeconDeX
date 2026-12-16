# Changelog — SeconDex

Todas las modificaciones, características y versiones de SeconDex quedan registradas en este documento.

## [1.6.0] — 2026-12-15
### Añadido / Corregido
- **Apertura en modo ventana flotante (Freeform), minimizado y redimensionado real de apps Android**:
  - Corregido `ShellDisplayServer.java` para aplicar las banderas `VIRTUAL_DISPLAY_FLAG_SHOULD_SHOW_SYSTEM_DECORATIONS` (`1 << 9`) y `VIRTUAL_DISPLAY_FLAG_SUPPORTS_TOUCH` (`1 << 6`) en el `VirtualDisplay` oculto, marcando el `Presentation` de fondo como `FLAG_NOT_FOCUSABLE | FLAG_NOT_TOUCHABLE` para no interferir con el foco ni los bordes de las ventanas.
  - Incorporado `DesktopHomeActivity.java` (`CATEGORY_SECONDARY_HOME`) como escritorio secundario de respaldo para minimizar y restaurar aplicaciones sin afectar la pantalla principal del teléfono.
  - Añadido socket de control `localabstract:secondex_companion_ctrl` en `ShellDisplayServer` (`LAUNCH`, `LIST_TASKS`, `RESIZE_TASK`, `FOCUS_TASK`, `CLOSE_TASK`) usando `ActivityOptions.setLaunchBounds` + `android.activity.windowingMode = 5` e `IActivityTaskManager`, con respaldo ADB estándar (`am start --windowingMode 5` + `am task resize`).
  - Nueva barra **Ventanas** dentro de `VirtualMonitorViewport` con gestión de cada app abierta en el display virtual: **Minimizar / Restaurar**, presets **Ventana (62%)**, **Móvil**, **Mitad Izq/Der**, **Maximizar**, **Redimensionar** (marco interactivo directo sobre el canvas) y **Cerrar**.
  - Actualizado `public/secondex-companion.apk` a `versionCode=4` (`1.6.0`).

## [1.5.0] — 2026-12-15
### Añadido / Corregido
- **Display público oculto automático sin diálogo de proyección (`ShellDisplayServer`)**:
  - Incorporado `ShellDisplayServer.java` dentro de `com.secondex.companion`, ejecutado bajo el usuario `shell` (`UID 2000`) vía `app_process` directamente sobre la sesión WebUSB/ADB autenticada (`CLASSPATH=<apkPath> app_process /system/bin com.secondex.companion.ShellDisplayServer <w> <h> <dpi>`).
  - Al disponer de `CAPTURE_VIDEO_OUTPUT`, `DisplayManager.createVirtualDisplay` crea un display **público y oculto** (`VIRTUAL_DISPLAY_FLAG_PUBLIC | VIRTUAL_DISPLAY_FLAG_PRESENTATION | VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY`) **sin dibujar miniatura sobre la pantalla del teléfono** y **sin mostrar el diálogo de confirmación de `MediaProjection`**, resolviendo el estado *"Display privado de respaldo (permiso de proyección pendiente)"*.
  - Añadido `MediaProjection.Callback` obligatorio en `VirtualDisplayService.java` para compatibilidad completa con Android 14/15 en el flujo de respaldo Tier 2.
  - Actualizado `public/secondex-companion.apk` a `versionCode=3` (`1.5.0`) con detección y oferta automática de actualización desde `v1.4.0` o anteriores.

## [1.4.0] — 2026-12-15
### Corregido
- **Pantalla negra en el VirtualDisplay de SeconDex Companion**:
  - `MainActivity` ahora solicita el token de `MediaProjection` (`createScreenCaptureIntent`) y lo pasa a `VirtualDisplayService` para crear un display **público** (`VIRTUAL_DISPLAY_FLAG_PUBLIC | VIRTUAL_DISPLAY_FLAG_PRESENTATION | VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY`) en Android 10–15 sin requerir permisos de sistema, permitiendo abrir aplicaciones de terceros sobre el display virtual.
  - Añadido `DesktopBackdropPresentation` acoplado directamente al `VirtualDisplay` para renderizar inmediatamente el fondo de escritorio e info del display en `ImageReader` desde el primer milisegundo (evitando buffers vacíos/negros).
  - Habilitado `android:debuggable="true"` en `AndroidManifest.xml` para lectura fiable de `files/display_info.txt` por ADB y detección de `isPublic`.
  - Actualizado `public/secondex-companion.apk` a `versionCode=2` (`1.4.0`), con detección automática en la web cuando el teléfono tiene instalada la versión anterior (`v1.3.0`) para ofrecer la actualización por USB en un clic.
  - Controles rápidos en el monitor si el display quedara en modo privado (*Autorizar pantalla pública* / *Overlay ADB*).

## [1.3.1] — 2026-12-15
### Añadido
- **Binario precompilado y firmado incluido en el servidor (`public/secondex-companion.apk`)**:
  - Compilación oficial con Android SDK 34 (`aapt2`, `d8`, `zipalign`, `apksigner` con firma v2/v3) del servicio `com.secondex.companion` (`v1.3.0`, `minSdk 26`, `targetSdk 34`).
  - Ruta dedicada `GET /secondex-companion.apk` en `server.ts` con tipo MIME `application/vnd.android.package-archive`, habilitando la instalación automática con un clic desde la web sin requerir compilación manual previa.

## [1.3.0] — 2026-12-15
### Añadido
- **Proyecto Android Companion APK real (`android-companion/`)**:
  - Implementación nativa de `com.secondex.companion` (`VirtualDisplayService.java`, `MainActivity.java`, `AndroidManifest.xml`, Gradle Kotlin DSL y workflow CI `.github/workflows/build-companion-apk.yml`).
  - Creación de `VirtualDisplay` oculto mediante `DisplayManager` + `ImageReader` sin dibujar miniaturas sobre la pantalla principal del teléfono.
  - Servidor de socket abstracto `localabstract:secondex_companion` con protocolo binario `SDXF` (anuncio automático de `displayId` y flujo JPEG de cuadros).
- **Detección, Oferta de Instalación e Inicio Automático visibles en el Monitor Virtual**:
  - Nueva fase explícita `checking_companion` con verificación real vía `pm path com.secondex.companion` y lectura de versión (`dumpsys package`).
  - Nueva pantalla interactiva `companion_missing` dentro de `VirtualMonitorViewport` que informa la ausencia del Companion y ofrece:
    1. Instalación directa de `/secondex-companion.apk` cuando está publicado en `public/`.
    2. Selector de archivo `.apk` local para transferir e instalar por USB vía `adb.sync()` + `pm install -r -t`.
    3. Re-verificación rápida y opción explícita de continuar con **Modo Overlay ADB**.
  - Inicio automático de `VirtualDisplayService` (`starting_companion`) al detectar o completar la instalación, otorgando `appops PROJECT_MEDIA allow` vía ADB.
- **Endpoint `/api/companion-status`** en `server.ts` para verificar si `public/secondex-companion.apk` se encuentra disponible.

### Corregido
- Eliminado el stub anterior de `installCompanion()` y el salto silencioso hacia `overlay_display_devices` sin informar ni ofrecer la instalación en la ventana principal del monitor.

---

## [1.2.0] — 2026-12-15
### Añadido
- **Integración inicial de Companion APK y Versionado Documentado (`CHANGELOG.md`)**.
- Actualización de la documentación funcional y técnica con el enlace de producción (`https://secondex.vercel.app/`).

### Modificado
- Integración pura vía WebUSB/ADB nativo sin requerir `scrcpy` ni binarios externos en el servidor.

---

## [1.1.0] — 2026-12-15
### Añadido
- **Simulador DeX Multiventana**:
  - Escritorio virtual interactivo con múltiples aplicaciones en ventanas independientes (*Navegador Web*, *Notas y Docs*, *Terminal ADB*, *Archivos*, *Calculadora* y *Ajustes del Display*).
  - Soporte de arrastre desde barra de título, redimensionamiento de 8 direcciones, minimizado, maximizado y cierre.
- **Modo Ventanas Libres (Freeform)**:
  - Configuración automática de propiedades globales de Android por ADB (`enable_freeform_support`, `force_resizable_activities`, `force_desktop_mode_on_external_displays`).
  - Lanzamiento de apps dirigido al display virtual con `--windowingMode 5`.

---

## [1.0.0] — 2026-12-15
### Añadido
- Lanzamiento inicial de **SeconDex**:
  - Entorno de escritorio translúcido inspirado en Samsung DeX para pantallas virtuales secundarias en Android por WebUSB.
  - Barra de tareas inferior fija, lanzador de aplicaciones, teclado virtual, trackpad de gestos, sincronización de portapapeles y galería de capturas PNG.
- Documentación funcional y técnica completa.
