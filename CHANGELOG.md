# Changelog — SeconDex

Todas las modificaciones, características y versiones de SeconDex quedan registradas en este documento.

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
