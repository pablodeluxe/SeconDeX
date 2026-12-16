# Changelog — SeconDex

Todas las modificaciones, características y versiones de SeconDex quedan registradas en este documento.

## [1.2.0] — 2026-12-15
### Añadido
- **Servicio Companion APK para Android**:
  - Detección automática del paquete `com.secondex.companion` al conectar por WebUSB (`pm list packages`).
  - Inicio automático del servicio de virtualización de display en modo oculto (`am start-foreground-service`) al conectar dispositivos que cuentan con el Companion instalado.
  - Opción de instalación guiada desde el panel de configuración USB de la interfaz para dispositivos que aún no lo posean.
- **Registro de Versionado Documentado (`CHANGELOG.md`)**:
  - Historial formal de cambios para trazabilidad de desarrollos.

### Modificado
- Integración pura vía WebUSB/ADB nativo sin requerir scrcpy ni binarios externos en el servidor.
- Actualización de la documentación funcional y técnica con el enlace de producción (`https://secondex.vercel.app/`).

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
