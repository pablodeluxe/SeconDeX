# SeconDex

**SeconDex** es un entorno de escritorio web translúcido inspirado en Samsung DeX diseñado exclusivamente para crear, proyectar y controlar una **pantalla virtual secundaria independiente** en dispositivos Android conectados por cable USB, sin reflejar la pantalla física del teléfono ni requerir `scrcpy` ni binarios externos en el servidor.

**Sitio publicado:** [https://secondex.vercel.app/](https://secondex.vercel.app/)

---

## Descripción del Proyecto

SeconDex convierte cualquier navegador moderno basado en Chromium (Google Chrome, Microsoft Edge u Opera) en una estación de trabajo secundaria para Android. A través de **WebUSB** y el protocolo **ADB (Android Debug Bridge)** nativo, la aplicación crea un display virtual independiente directamente en el teléfono, habilita el soporte de ventanas libres (*Freeform / Desktop Mode*) y transmite esa pantalla secundaria hacia una interfaz de escritorio translúcida con barra de tareas, lanzador de aplicaciones, ventanas flotantes redimensionables, teclado virtual, trackpad de gestos, portapapeles y capturas.

Además, incorpora un **Simulador DeX Multiventana** interactivo dentro del propio navegador para probar la experiencia de escritorio secundario con múltiples ventanas arrastrables, redimensionables, minimizables y maximizables sin necesidad de tener un dispositivo conectado por cable.

---

## Características Principales

- **Pantalla virtual secundaria independiente (sin espejo físico)**:
  - **Modo Companion Oculto (`com.secondex.companion`)**: detecta automáticamente el servicio APK en el teléfono, ofrece instalarlo por USB si falta (desde binario alojado o `.apk` local) y lo inicia automáticamente para crear un `VirtualDisplay` oculto sin dibujar miniaturas sobre la pantalla del teléfono.
  - **Modo Overlay ADB (respaldo)**: permite continuar sin APK utilizando `overlay_display_devices`.
- **100% libre de `scrcpy`**: toda la comunicación USB, creación de pantalla, transferencia APK (`adb.sync`), captura de cuadros (`localabstract:secondex_companion` o `screencap -d`), inyección táctil/teclado (`input -d`) y lanzamiento de aplicaciones (`am start`) se ejecuta directamente entre el navegador y el demonio `adbd` del teléfono vía WebUSB.
- **Modo Ventanas Libres (Freeform / DeX)**: configura automáticamente las propiedades globales de Android (`enable_freeform_support`, `force_resizable_activities`, `force_desktop_mode_on_external_displays`) y lanza apps con `--windowingMode 5`.
- **Escritorio translúcido estilo DeX**:
  - Ventanas flotantes arrastrables, redimensionables desde los 8 bordes/esquinas, minimizables, maximizables y con soporte de pantalla completa.
  - Barra de tareas inferior con acceso al lanzador, dock de ventanas abiertas, botones de navegación Android (*Atrás*, *Inicio*, *Recientes*, *Captura*), bandeja de herramientas y reloj.
  - Lanzador de aplicaciones que descubre paquetes instalados en el teléfono vía ADB (`pm list packages -3`).
  - Teclado virtual con disposición en español y teclas de sistema Android.
  - Trackpad remoto con gestos táctiles y desplazamiento.
  - Sincronización de portapapeles y galería de capturas descargables en PNG.
- **Simulador DeX Multiventana integrado**: entorno de escritorio virtual interactivo con múltiples aplicaciones en ventanas independientes (*Navegador Web*, *Notas y Docs*, *Terminal ADB*, *Archivos*, *Calculadora* y *Ajustes del Display*).

---

## Requisitos

### Para conexión USB real con Android
- **Navegador**: Google Chrome, Microsoft Edge u Opera (con soporte para WebUSB).
- **Contexto seguro**: ejecutarse en `HTTPS` o `localhost` y en una **pestaña principal** (no embebida dentro de un `iframe` que restrinja `Permissions-Policy: usb`).
- **Teléfono Android**:
  - **Depuración USB** activada en *Opciones de desarrollador* (y *"Instalar vía USB"* si instalás el Companion APK desde la web en dispositivos Xiaomi/MIUI/HyperOS).
  - Recomendado en Android 11–15 para ventanas flotantes nativas: activar *"Habilitar ventanas libres en pantalla secundaria"* y *"Forzar cambio de tamaño de actividades"* en *Opciones de desarrollador*.
  - En tu PC, asegurarte de que ningún proceso local de `adb` esté reteniendo el puerto USB (si ocurre, ejecutar `adb kill-server`).

### Para desarrollo local
- Node.js 20+ (recomendado Node.js 22+)
- Android Studio o Gradle + Android SDK 34 si deseás compilar `android-companion/` en `public/secondex-companion.apk`.

---

## Inicio Rápido

```bash
# 1. Instalar dependencias
npm install

# 2. Iniciar servidor de desarrollo (Express + Vite en puerto 3000)
npm run dev

# 3. Verificación de tipos y compilación de producción
npm run lint
npm run build
```

---

## Documentación Detallada

- [Documentación Funcional](docs/DOCUMENTACION_FUNCIONAL.md): flujos de usuario, módulos de interfaz, perfiles de pantalla virtual, flujo Companion APK, simulador multiventana y guía de uso.
- [Documentación Técnica](docs/DOCUMENTACION_TECNICA.md): arquitectura del sistema, protocolo WebUSB/ADB sin `scrcpy`, servicio `com.secondex.companion`, protocolo `SDXF`, inyección de eventos, modelo de estado y endpoints del servidor.
- [Changelog](CHANGELOG.md): historial versionado de cambios (`1.0.0` → `1.3.0`).
- [SeconDex Companion APK](android-companion/README.md): código fuente Android y guía de compilación del servicio de display oculto.
