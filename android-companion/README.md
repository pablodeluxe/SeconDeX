# SeconDex Companion APK (`com.secondex.companion`)

Servicio Android liviano encargado de crear una **pantalla virtual secundaria oculta** mediante `DisplayManager.createVirtualDisplay(...)` e `ImageReader`, evitando que Android dibuje una ventana miniatura sobre la pantalla física del teléfono (`overlay_display_devices`).

## Cómo funciona

1. Al conectar el teléfono a **SeconDex** por USB, la aplicación web verifica automáticamente con `pm path com.secondex.companion` si este paquete está instalado.
2. Si existe, SeconDex otorga el permiso ADB `appops set com.secondex.companion PROJECT_MEDIA allow` e inicia `VirtualDisplayService` pasando la resolución y DPI elegidos (`--ei width`, `--ei height`, `--ei dpi`).
3. El servicio crea el `VirtualDisplay` oculto y abre un socket local abstracto (`localabstract:secondex_companion`) para anunciar el `displayId` real y transmitir los cuadros hacia el navegador sin usar `scrcpy`.

## Compilar el archivo `.apk`

### Opción 1: Android Studio
1. Abrí la carpeta `android-companion/` en **Android Studio**.
2. Ejecutá **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
3. El archivo generado quedará en `android-companion/app/build/outputs/apk/debug/app-debug.apk`.
4. Copialo como `public/secondex-companion.apk` para habilitar la instalación automática con un clic desde la web, o seleccionalo directamente desde el diálogo de SeconDex al conectar por USB.

### Opción 2: Línea de comandos con Gradle
```bash
cd android-companion
gradle assembleDebug
cp app/build/outputs/apk/debug/app-debug.apk ../public/secondex-companion.apk
```
