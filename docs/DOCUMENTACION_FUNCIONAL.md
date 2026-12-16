# Documentación Funcional — SeconDex

**Sitio publicado:** [https://secondex.vercel.app/](https://secondex.vercel.app/)

## 1. Propósito y Alcance

**SeconDex** permite utilizar una computadora como monitor secundario interactivo para un teléfono Android a través de un cable USB, sin duplicar ni reflejar lo que ocurre en la pantalla principal del teléfono. Su objetivo es ofrecer una experiencia de escritorio de productividad inspirada en Samsung DeX directamente desde el navegador web.

### Alcance Funcional
- Creación bajo demanda de un display virtual secundario en Android con resolución y densidad (DPI) configurables.
- Visualización y control remoto de ese display virtual desde la PC mediante puntero, rueda del mouse, teclado físico, teclado virtual y trackpad de gestos.
- Descubrimiento y lanzamiento de aplicaciones Android directamente en la pantalla virtual secundaria.
- Entorno multitarea translúcido con ventanas flotantes, barra de tareas inferior, lanzador de apps, portapapeles y capturas.
- Simulador DeX Multiventana integrado para pruebas y demostraciones sin hardware conectado.

---

## 2. Perfiles de Usuario

1. **Usuario de productividad móvil**: conecta su teléfono Android por USB a una laptop o PC de escritorio para trabajar con aplicaciones móviles en formato panorámico (`1280×720`, `1600×900`, `1920×1080`, `1920×810`) mientras mantiene su teléfono libre.
2. **Desarrollador Android / QA**: prueba comportamiento multi-display, adaptabilidad *responsive* y modo *freeform* de aplicaciones sin necesidad de un monitor HDMI externo.

---

## 3. Flujos Principales de Uso

### Flujo A: Conexión USB, Detección Companion e Inicio del Display Virtual
1. El usuario abre SeconDex en una pestaña principal de Chrome, Edge u Opera.
2. En la ventana **Monitor Virtual Secundario**, selecciona el perfil de resolución y DPI deseado y verifica si desea activar automáticamente el soporte de ventanas libres (*Freeform*).
3. Pulsa **Crear Pantalla Virtual por USB**.
4. El navegador muestra el selector nativo de dispositivos WebUSB; el usuario elige su teléfono Android.
5. Si es la primera vez, el teléfono muestra el diálogo *"¿Permitir depuración USB?"*; al aceptarlo, SeconDex guarda la clave RSA localmente en el navegador (`IndexedDB`) para futuras conexiones rápidas.
6. **Detección de SeconDex Companion APK**: SeconDex consulta al dispositivo si `com.secondex.companion` está instalado:
   - **Si ya está instalado**: inicia automáticamente el servicio `VirtualDisplayService` en segundo plano para crear una pantalla virtual oculta (sin dibujar miniatura sobre el teléfono) y comienza la transmisión al **Monitor Virtual Secundario**.
   - **Si NO está instalado**: muestra un aviso interactivo en la ventana principal ofreciendo instalarlo por USB (desde `/secondex-companion.apk` si está alojado o seleccionando un archivo `.apk` compilado desde `android-companion/`), re-verificar el dispositivo o continuar explícitamente en **Modo Overlay ADB** (`overlay_display_devices`).
7. Al pulsar **Finalizar**, la sesión detiene el servicio Companion (o elimina el overlay ADB) y cierra limpiamente la conexión USB.

### Flujo B: Lanzamiento y Gestión de Aplicaciones en el Display Virtual
1. Desde la barra de tareas inferior, el usuario abre el **Lanzador de Aplicaciones** (icono de cuadrícula) o el acceso directo **Apps del Teléfono** en el escritorio.
2. Puede buscar por nombre o paquete entre las aplicaciones descubiertas en el teléfono.
3. Al hacer clic sobre una aplicación:
   - En **modo USB real**, SeconDex resuelve la actividad principal de la app y la inicia dirigida al `displayId` virtual con modo de ventana libre (`windowingMode 5`).
   - En **modo Simulador DeX**, la aplicación se abre como una ventana flotante independiente dentro del monitor virtual simulado.

### Flujo C: Simulador DeX Multiventana (Sin Cable USB)
1. Al pulsar **Probar Simulador DeX Virtual**, el monitor virtual inicia un escritorio secundario completo con barra de tareas interna y accesos directos propios.
2. Las aplicaciones disponibles (*Navegador Web*, *Notas y Docs*, *Terminal ADB*, *Archivos*, *Calculadora*, *Ajustes del Display*) funcionan como ventanas reales independientes:
   - **Mover**: arrastrar desde la barra de título.
   - **Cambiar tamaño**: arrastrar desde cualquiera de los 8 bordes o esquinas.
   - **Minimizar / Restaurar**: botón `-` o clic en su pestaña de la barra de tareas interna.
   - **Maximizar / Restaurar tamaño**: botón de maximizar o doble clic en la barra de título.
   - **Cerrar**: botón `×`.

### Flujo D: Control Remoto (Puntero, Teclado y Trackpad)
- **Mouse directo sobre el Monitor Virtual**:
  - Clic izquierdo: envía `tap` en las coordenadas exactas del display virtual.
  - Clic y arrastre: envía `swipe` proporcional al desplazamiento y duración.
  - Rueda del mouse: envía desplazamiento vertical/horizontal (`swipe` relativo).
  - Clic derecho: envía la tecla sistema **Atrás** (`KEYCODE_BACK`).
- **Teclado físico**: con la ventana del monitor enfocada, las teclas alfanuméricas y de navegación (`Enter`, `Backspace`, `Tab`, `Escape`, flechas, `Home`, `End`, `RePág`, `AvPág`) se transmiten directamente al display virtual.
- **Teclado Virtual Android**: ventana flotante con teclado en español y barra de acciones rápidas (*Atrás*, *Inicio*, *Recientes*, *Esc*, *Tab*, *Volumen -/+*).
- **Trackpad y Gestos Táctiles**: superficie de control indirecto con botones de gestos rápidos de deslizamiento (*Subir*, *Bajar*, *Izquierda*, *Derecha*) y navegación Android.

### Flujo E: Portapapeles y Capturas
- **Portapapeles Sincronizado**: permite enviar texto desde la PC al portapapeles del dispositivo Android y copiar el último texto recibido.
- **Capturas del Display Virtual**: toma instantáneas del monitor virtual (tanto en flujo USB como en simulador), las lista con resolución y hora, y permite descargarlas en formato PNG o eliminarlas.

---

## 4. Perfiles Preconfigurados

| Perfil | Resolución | Densidad (DPI) | Uso recomendado |
| :--- | :--- | :--- | :--- |
| **HD DeX Fluido** | `1280 × 720` | `144 DPI` | Máxima fluidez de cuadros por ADB USB |
| **HD+ Escritorio** | `1600 × 900` | `150 DPI` | Balance entre espacio de escritorio y velocidad |
| **Full HD DeX** | `1920 × 1080` | `160 DPI` | Experiencia estándar de monitor 1080p |
| **Ultrawide 21:9** | `1920 × 810` | `150 DPI` | Multitarea paralela de dos o más ventanas |

---

## 5. Manejo de Errores y Mensajes Accionables

- **Vista embebida (`iframe`)**: detecta automáticamente si `window.self !== window.top` y ofrece enlace directo y botón de copia para abrir SeconDex en una pestaña independiente con WebUSB habilitado.
- **Puerto USB ocupado**: si otro daemon ADB en la PC tiene reclamada la interfaz USB del teléfono, informa al usuario que ejecute `adb kill-server` antes de reintentar.
- **Restricciones de fabricante en ventanas libres**: indica exactamente qué opciones activar en *Opciones de desarrollador* del teléfono (*Habilitar ventanas libres en pantalla secundaria* y *Forzar cambio de tamaño de actividades*).
