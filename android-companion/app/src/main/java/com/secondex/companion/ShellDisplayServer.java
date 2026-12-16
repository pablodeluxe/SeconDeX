package com.secondex.companion;

import android.app.ActivityOptions;
import android.app.Presentation;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.view.ContextThemeWrapper;
import android.view.Display;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Runs under ADB shell (UID 2000) via app_process using the installed Companion APK.
 * Holds CAPTURE_VIDEO_OUTPUT / system shell permissions so Android creates a true PUBLIC
 * off-screen VirtualDisplay with system decorations and freeform window control.
 */
public class ShellDisplayServer {
    public static final String SOCKET_NAME = "secondex_companion";
    public static final String CONTROL_SOCKET_NAME = "secondex_companion_ctrl";
    private static final int MAGIC_SDXF = 0x53445846; // 'SDXF'
    private static final int FORMAT_ANNOUNCE = 0;
    private static final int FORMAT_JPEG = 1;

    private static final int WINDOWING_MODE_FULLSCREEN = 1;
    private static final int WINDOWING_MODE_FREEFORM = 5;

    // AOSP DisplayManager hidden VirtualDisplay flags
    private static final int FLAG_SUPPORTS_TOUCH = 1 << 6;
    private static final int FLAG_SHOULD_SHOW_SYSTEM_DECORATIONS = 1 << 9;

    private final int width;
    private final int height;
    private final int dpi;
    private final int jpegQuality = 82;

    private volatile int activeDisplayId = -1;
    private volatile boolean activePublic = false;
    private volatile boolean supportsSystemDecorations = false;
    private volatile byte[] lastFrameBytes = null;

    private Context shellContext;
    private Handler mainHandler;
    private HandlerThread imageThread;
    private Handler imageHandler;
    private ImageReader imageReader;
    private VirtualDisplay virtualDisplay;
    private Presentation backdropPresentation;
    private LocalServerSocket serverSocket;
    private LocalServerSocket ctrlServerSocket;
    private final CopyOnWriteArrayList<DataOutputStream> clients = new CopyOnWriteArrayList<>();

    public ShellDisplayServer(int width, int height, int dpi) {
        this.width = Math.max(640, Math.min(3840, width));
        this.height = Math.max(480, Math.min(2160, height));
        this.dpi = Math.max(120, Math.min(480, dpi));
    }

    public static void main(String[] args) {
        int w = 1280;
        int h = 720;
        int dpi = 144;
        try {
            if (args.length >= 1) w = Integer.parseInt(args[0]);
            if (args.length >= 2) h = Integer.parseInt(args[1]);
            if (args.length >= 3) dpi = Integer.parseInt(args[2]);
        } catch (NumberFormatException ignored) {
        }

        try {
            new ShellDisplayServer(w, h, dpi).run();
        } catch (Throwable t) {
            System.err.println("ERROR:" + t.getClass().getSimpleName() + ":" + t.getMessage());
            t.printStackTrace(System.err);
            System.exit(1);
        }
    }

    private void run() throws Exception {
        Looper.prepareMainLooper();
        mainHandler = new Handler(Looper.getMainLooper());

        Class<?> atClass = Class.forName("android.app.ActivityThread");
        Object at = atClass.getMethod("systemMain").invoke(null);
        Context systemCtx = (Context) atClass.getMethod("getSystemContext").invoke(at);
        Context shellCtx;
        try {
            shellCtx = systemCtx.createPackageContext(
                    "com.android.shell",
                    Context.CONTEXT_INCLUDE_CODE | Context.CONTEXT_IGNORE_SECURITY
            );
        } catch (Throwable t) {
            shellCtx = systemCtx;
        }
        this.shellContext = shellCtx;

        DisplayManager dm = (DisplayManager) shellCtx.getSystemService(Context.DISPLAY_SERVICE);
        if (dm == null) {
            throw new IllegalStateException("DisplayManager unavailable in shell context");
        }

        imageThread = new HandlerThread("SeconDexShellDisplay");
        imageThread.start();
        imageHandler = new Handler(imageThread.getLooper());

        imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 3);
        imageReader.setOnImageAvailableListener(this::onImageAvailable, imageHandler);

        startSocketServer();
        startControlSocketServer();

        int[] flagCandidates = new int[]{
                DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
                        | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION
                        | DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY
                        | FLAG_SHOULD_SHOW_SYSTEM_DECORATIONS
                        | FLAG_SUPPORTS_TOUCH,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
                        | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION
                        | DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY
                        | FLAG_SUPPORTS_TOUCH,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
                        | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION
                        | DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
                        | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION
        };

        Throwable lastError = null;
        int chosenFlags = 0;
        for (int flags : flagCandidates) {
            try {
                virtualDisplay = dm.createVirtualDisplay(
                        "SeconDexHiddenDisplay",
                        width,
                        height,
                        dpi,
                        imageReader.getSurface(),
                        flags,
                        null,
                        imageHandler
                );
                if (virtualDisplay != null && virtualDisplay.getDisplay() != null) {
                    chosenFlags = flags;
                    break;
                }
            } catch (Throwable t) {
                lastError = t;
                virtualDisplay = null;
            }
        }

        if (virtualDisplay == null || virtualDisplay.getDisplay() == null) {
            throw new IllegalStateException(
                    "createVirtualDisplay failed: " + (lastError != null ? lastError.getMessage() : "null")
            );
        }

        Display display = virtualDisplay.getDisplay();
        activeDisplayId = display.getDisplayId();
        activePublic = (display.getFlags() & Display.FLAG_PRIVATE) == 0;
        supportsSystemDecorations = (chosenFlags & FLAG_SHOULD_SHOW_SYSTEM_DECORATIONS) != 0;

        System.out.println("READY:displayId=" + activeDisplayId + ":isPublic=" + activePublic + ":sysDecors=" + supportsSystemDecorations);
        System.out.flush();

        broadcastPacket(FORMAT_ANNOUNCE, buildAnnounceJson());

        final Context themedCtx = new ContextThemeWrapper(shellCtx, android.R.style.Theme_DeviceDefault_NoActionBar);
        mainHandler.post(() -> {
            try {
                backdropPresentation = new ShellDesktopPresentation(themedCtx, display, width, height, dpi);
                backdropPresentation.show();
            } catch (Throwable t) {
                System.err.println("PRESENTATION_WARN:" + t.getMessage());
            }
        });

        // Exit cleanly if ADB shell stream closes (USB unplugged or disconnect() called)
        Thread stdinWatcher = new Thread(() -> {
            try {
                while (System.in.read() != -1) {
                    // keep alive
                }
            } catch (IOException ignored) {
            }
            shutdown();
        }, "SeconDexStdinWatcher");
        stdinWatcher.setDaemon(true);
        stdinWatcher.start();

        Looper.loop();
    }

    private byte[] buildAnnounceJson() {
        String json = "{\"displayId\":" + activeDisplayId +
                ",\"width\":" + width +
                ",\"height\":" + height +
                ",\"dpi\":" + dpi +
                ",\"isPublic\":" + (activePublic ? "true" : "false") +
                ",\"supportsSystemDecorations\":" + (supportsSystemDecorations ? "true" : "false") +
                ",\"mode\":\"shell-companion-public\"}";
        return json.getBytes(StandardCharsets.UTF_8);
    }

    private void onImageAvailable(ImageReader reader) {
        Image image = null;
        try {
            image = reader.acquireLatestImage();
            if (image == null) return;

            Image.Plane[] planes = image.getPlanes();
            if (planes == null || planes.length == 0) return;

            ByteBuffer buffer = planes[0].getBuffer();
            buffer.rewind();
            int pixelStride = planes[0].getPixelStride();
            int rowStride = planes[0].getRowStride();
            int rowPadding = rowStride - pixelStride * width;

            int bitmapWidth = width + (rowPadding > 0 ? rowPadding / pixelStride : 0);
            Bitmap rawBitmap = Bitmap.createBitmap(bitmapWidth, height, Bitmap.Config.ARGB_8888);
            rawBitmap.copyPixelsFromBuffer(buffer);

            Bitmap cropped = (bitmapWidth != width)
                    ? Bitmap.createBitmap(rawBitmap, 0, 0, width, height)
                    : rawBitmap;

            ByteArrayOutputStream baos = new ByteArrayOutputStream(64 * 1024);
            cropped.compress(Bitmap.CompressFormat.JPEG, jpegQuality, baos);
            if (cropped != rawBitmap) {
                cropped.recycle();
            }
            rawBitmap.recycle();

            byte[] jpegBytes = baos.toByteArray();
            lastFrameBytes = jpegBytes;
            broadcastPacket(FORMAT_JPEG, jpegBytes);
        } catch (Throwable t) {
            System.err.println("FRAME_WARN:" + t.getMessage());
        } finally {
            if (image != null) {
                image.close();
            }
        }
    }

    private void startSocketServer() {
        Thread acceptThread = new Thread(() -> {
            try {
                serverSocket = new LocalServerSocket(SOCKET_NAME);
                while (!Thread.currentThread().isInterrupted() && serverSocket != null) {
                    LocalSocket client = serverSocket.accept();
                    DataOutputStream out = new DataOutputStream(client.getOutputStream());
                    clients.add(out);
                    sendPacket(out, FORMAT_ANNOUNCE, buildAnnounceJson());
                    byte[] cached = lastFrameBytes;
                    if (cached != null && cached.length > 0) {
                        sendPacket(out, FORMAT_JPEG, cached);
                    }
                }
            } catch (IOException ignored) {
            }
        }, "SeconDexShellSocket");
        acceptThread.setDaemon(true);
        acceptThread.start();
    }

    private void startControlSocketServer() {
        Thread ctrlThread = new Thread(() -> {
            try {
                ctrlServerSocket = new LocalServerSocket(CONTROL_SOCKET_NAME);
                while (!Thread.currentThread().isInterrupted() && ctrlServerSocket != null) {
                    LocalSocket client = ctrlServerSocket.accept();
                    handleControlClient(client);
                }
            } catch (IOException ignored) {
            }
        }, "SeconDexCtrlSocket");
        ctrlThread.setDaemon(true);
        ctrlThread.start();
    }

    private void handleControlClient(LocalSocket client) {
        try (LocalSocket sock = client;
             BufferedReader reader = new BufferedReader(new InputStreamReader(sock.getInputStream(), StandardCharsets.UTF_8));
             OutputStream out = sock.getOutputStream()) {
            String cmdLine = reader.readLine();
            String response = executeControlCommand(cmdLine != null ? cmdLine.trim() : "");
            out.write((response + "\n").getBytes(StandardCharsets.UTF_8));
            out.flush();
        } catch (Throwable ignored) {
        }
    }

    private String executeControlCommand(String cmdLine) {
        if (cmdLine.isEmpty()) {
            return "{\"ok\":false,\"error\":\"empty\"}";
        }
        String[] parts = cmdLine.split("\\|", -1);
        String action = parts[0];
        try {
            if ("PING".equals(action)) {
                return "{\"ok\":true,\"displayId\":" + activeDisplayId + "}";
            }
            if ("LAUNCH".equals(action) && parts.length >= 9) {
                String pkg = parts[1];
                String compStr = parts[2];
                int targetDisplay = Integer.parseInt(parts[3]);
                boolean freeform = "1".equals(parts[4]);
                int left = Integer.parseInt(parts[5]);
                int top = Integer.parseInt(parts[6]);
                int right = Integer.parseInt(parts[7]);
                int bottom = Integer.parseInt(parts[8]);
                return launchWithBounds(pkg, compStr, targetDisplay, freeform, left, top, right, bottom);
            }
            if ("LIST_TASKS".equals(action) && parts.length >= 2) {
                int targetDisplay = Integer.parseInt(parts[1]);
                return listTasksJson(targetDisplay);
            }
            if ("RESIZE_TASK".equals(action) && parts.length >= 7) {
                int taskId = Integer.parseInt(parts[1]);
                int left = Integer.parseInt(parts[2]);
                int top = Integer.parseInt(parts[3]);
                int right = Integer.parseInt(parts[4]);
                int bottom = Integer.parseInt(parts[5]);
                boolean freeform = "1".equals(parts[6]);
                return resizeTaskWindow(taskId, left, top, right, bottom, freeform);
            }
            if ("FOCUS_TASK".equals(action) && parts.length >= 2) {
                int taskId = Integer.parseInt(parts[1]);
                focusTask(taskId);
                return "{\"ok\":true}";
            }
            if ("CLOSE_TASK".equals(action) && parts.length >= 2) {
                int taskId = Integer.parseInt(parts[1]);
                boolean removed = removeTaskById(taskId);
                return "{\"ok\":" + (removed ? "true" : "false") + "}";
            }
            return "{\"ok\":false,\"error\":\"unknown_command\"}";
        } catch (Throwable t) {
            return "{\"ok\":false,\"error\":\"" + escapeJson(t.getClass().getSimpleName() + ":" + t.getMessage()) + "\"}";
        }
    }

    private Object getActivityTaskService() {
        try {
            Class<?> atmClass = Class.forName("android.app.ActivityTaskManager");
            return atmClass.getMethod("getService").invoke(null);
        } catch (Throwable t) {
            try {
                Class<?> amClass = Class.forName("android.app.ActivityManager");
                return amClass.getMethod("getService").invoke(null);
            } catch (Throwable ignored) {
                return null;
            }
        }
    }

    private String launchWithBounds(
            String pkg,
            String componentStr,
            int displayId,
            boolean freeform,
            int left,
            int top,
            int right,
            int bottom
    ) {
        if (shellContext == null) {
            return "{\"ok\":false,\"error\":\"no_context\"}";
        }
        Intent intent = new Intent(Intent.ACTION_MAIN);
        intent.addCategory(Intent.CATEGORY_LAUNCHER);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        ComponentName comp = ComponentName.unflattenFromString(componentStr);
        if (comp != null) {
            intent.setComponent(comp);
        } else {
            intent.setPackage(pkg);
        }

        ActivityOptions opts = ActivityOptions.makeBasic();
        opts.setLaunchDisplayId(displayId);
        if (freeform && right > left && bottom > top) {
            opts.setLaunchBounds(new Rect(left, top, right, bottom));
            try {
                Method setWinMode = ActivityOptions.class.getMethod("setLaunchWindowingMode", int.class);
                setWinMode.invoke(opts, WINDOWING_MODE_FREEFORM);
            } catch (Throwable ignored) {
            }
        } else {
            try {
                Method setWinMode = ActivityOptions.class.getMethod("setLaunchWindowingMode", int.class);
                setWinMode.invoke(opts, WINDOWING_MODE_FULLSCREEN);
            } catch (Throwable ignored) {
            }
        }

        Bundle bundle = opts.toBundle();
        if (bundle != null) {
            bundle.putInt("android.activity.windowingMode", freeform ? WINDOWING_MODE_FREEFORM : WINDOWING_MODE_FULLSCREEN);
        }

        try {
            shellContext.startActivity(intent, bundle);
            return "{\"ok\":true}";
        } catch (Throwable t) {
            return "{\"ok\":false,\"error\":\"" + escapeJson(t.getMessage()) + "\"}";
        }
    }

    @SuppressWarnings("unchecked")
    private String listTasksJson(int targetDisplayId) {
        Object svc = getActivityTaskService();
        if (svc == null) {
            return "{\"ok\":false,\"tasks\":[]}";
        }
        List<?> rootInfos = null;
        try {
            Method m = svc.getClass().getMethod("getAllRootTaskInfosOnDisplay", int.class);
            rootInfos = (List<?>) m.invoke(svc, targetDisplayId);
        } catch (Throwable t1) {
            try {
                Method m = svc.getClass().getMethod("getAllStackInfosOnDisplay", int.class);
                rootInfos = (List<?>) m.invoke(svc, targetDisplayId);
            } catch (Throwable t2) {
                try {
                    Method m = svc.getClass().getMethod("getAllStackInfos");
                    rootInfos = (List<?>) m.invoke(svc);
                } catch (Throwable ignored) {
                }
            }
        }

        if (rootInfos == null) {
            return "{\"ok\":false,\"tasks\":[]}";
        }

        StringBuilder sb = new StringBuilder();
        sb.append("{\"ok\":true,\"tasks\":[");
        boolean first = true;

        for (Object info : rootInfos) {
            if (info == null) continue;
            try {
                int dispId = getIntField(info, "displayId", -1);
                if (dispId != targetDisplayId) continue;

                int winMode = extractWindowingMode(info);
                boolean visible = getBooleanField(info, "visible", true);

                int[] childIds = getFieldValue(info, "childTaskIds", int[].class);
                String[] childNames = getFieldValue(info, "childTaskNames", String[].class);
                Rect[] childBounds = getFieldValue(info, "childTaskBounds", Rect[].class);

                if (childIds != null && childIds.length > 0) {
                    for (int i = 0; i < childIds.length; i++) {
                        int tid = childIds[i];
                        String name = (childNames != null && i < childNames.length && childNames[i] != null)
                                ? childNames[i]
                                : "";
                        String pkg = extractPackageFromComponent(name);
                        if (pkg.isEmpty() || "com.secondex.companion".equals(pkg)) continue;

                        Rect r = (childBounds != null && i < childBounds.length && childBounds[i] != null)
                                ? childBounds[i]
                                : extractBounds(info);
                        if (!first) sb.append(',');
                        first = false;
                        appendTaskJson(sb, tid, pkg, name, r, winMode, visible);
                    }
                } else {
                    int tid = getIntField(info, "taskId", getIntField(info, "stackId", -1));
                    ComponentName topAct = getFieldValue(info, "topActivity", ComponentName.class);
                    if (topAct == null) {
                        topAct = getFieldValue(info, "realActivity", ComponentName.class);
                    }
                    String compStr = topAct != null ? topAct.flattenToShortString() : "";
                    String pkg = topAct != null ? topAct.getPackageName() : "";
                    if (tid <= 0 || pkg.isEmpty() || "com.secondex.companion".equals(pkg)) continue;
                    Rect r = extractBounds(info);
                    if (!first) sb.append(',');
                    first = false;
                    appendTaskJson(sb, tid, pkg, compStr, r, winMode, visible);
                }
            } catch (Throwable ignored) {
            }
        }

        sb.append("]}");
        return sb.toString();
    }

    private void appendTaskJson(
            StringBuilder sb,
            int taskId,
            String pkg,
            String component,
            Rect r,
            int winMode,
            boolean visible
    ) {
        int l = r != null ? r.left : 0;
        int t = r != null ? r.top : 0;
        int ri = r != null ? r.right : width;
        int b = r != null ? r.bottom : height;
        sb.append("{\"taskId\":").append(taskId)
                .append(",\"packageName\":\"").append(escapeJson(pkg)).append("\"")
                .append(",\"component\":\"").append(escapeJson(component)).append("\"")
                .append(",\"left\":").append(l)
                .append(",\"top\":").append(t)
                .append(",\"right\":").append(ri)
                .append(",\"bottom\":").append(b)
                .append(",\"windowingMode\":").append(winMode)
                .append(",\"visible\":").append(visible ? "true" : "false")
                .append('}');
    }

    private String resizeTaskWindow(int taskId, int left, int top, int right, int bottom, boolean freeform) {
        Object svc = getActivityTaskService();
        if (svc == null) {
            return "{\"ok\":false,\"error\":\"no_service\"}";
        }
        int targetMode = freeform ? WINDOWING_MODE_FREEFORM : WINDOWING_MODE_FULLSCREEN;
        try {
            Method setMode3 = svc.getClass().getMethod("setTaskWindowingMode", int.class, int.class, boolean.class);
            setMode3.invoke(svc, taskId, targetMode, true);
        } catch (Throwable t1) {
            try {
                Method setMode2 = svc.getClass().getMethod("setTaskWindowingMode", int.class, int.class);
                setMode2.invoke(svc, taskId, targetMode);
            } catch (Throwable ignored) {
            }
        }

        Rect rect = new Rect(left, top, right, bottom);
        boolean resized = false;
        int[] resizeModes = new int[]{3, 2, 1, 0};
        for (int mode : resizeModes) {
            try {
                Method resize = svc.getClass().getMethod("resizeTask", int.class, Rect.class, int.class);
                resize.invoke(svc, taskId, rect, mode);
                resized = true;
                break;
            } catch (Throwable ignored) {
            }
        }
        focusTask(taskId);
        return "{\"ok\":" + (resized ? "true" : "false") + "}";
    }

    private void focusTask(int taskId) {
        Object svc = getActivityTaskService();
        if (svc == null) return;
        try {
            Method m = svc.getClass().getMethod("setFocusedRootTask", int.class);
            m.invoke(svc, taskId);
        } catch (Throwable t1) {
            try {
                Method m = svc.getClass().getMethod("setFocusedTask", int.class);
                m.invoke(svc, taskId);
            } catch (Throwable ignored) {
            }
        }
        try {
            Method[] methods = svc.getClass().getMethods();
            for (Method m : methods) {
                if ("moveTaskToFront".equals(m.getName()) && m.getParameterCount() == 5) {
                    m.invoke(svc, null, "com.android.shell", taskId, 0, null);
                    break;
                }
            }
        } catch (Throwable ignored) {
        }
    }

    private boolean removeTaskById(int taskId) {
        Object svc = getActivityTaskService();
        if (svc == null) return false;
        try {
            Method m = svc.getClass().getMethod("removeTask", int.class);
            Object res = m.invoke(svc, taskId);
            return res instanceof Boolean ? (Boolean) res : true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private int extractWindowingMode(Object info) {
        try {
            Field cfgField = info.getClass().getField("configuration");
            Configuration cfg = (Configuration) cfgField.get(info);
            if (cfg != null) {
                Field wcField = Configuration.class.getField("windowConfiguration");
                Object wc = wcField.get(cfg);
                if (wc != null) {
                    Method getMode = wc.getClass().getMethod("getWindowingMode");
                    Object val = getMode.invoke(wc);
                    if (val instanceof Integer) {
                        return (Integer) val;
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        return WINDOWING_MODE_FULLSCREEN;
    }

    private Rect extractBounds(Object info) {
        Rect r = getFieldValue(info, "bounds", Rect.class);
        if (r != null) return r;
        try {
            Field cfgField = info.getClass().getField("configuration");
            Configuration cfg = (Configuration) cfgField.get(info);
            if (cfg != null) {
                Field wcField = Configuration.class.getField("windowConfiguration");
                Object wc = wcField.get(cfg);
                if (wc != null) {
                    Method getBounds = wc.getClass().getMethod("getBounds");
                    Object val = getBounds.invoke(wc);
                    if (val instanceof Rect) {
                        return (Rect) val;
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        return new Rect(0, 0, width, height);
    }

    private static String extractPackageFromComponent(String comp) {
        if (comp == null || comp.isEmpty()) return "";
        int slash = comp.indexOf('/');
        if (slash > 0) return comp.substring(0, slash);
        return comp;
    }

    private static int getIntField(Object obj, String fieldName, int fallback) {
        try {
            Field f = obj.getClass().getField(fieldName);
            return f.getInt(obj);
        } catch (Throwable t) {
            return fallback;
        }
    }

    private static boolean getBooleanField(Object obj, String fieldName, boolean fallback) {
        try {
            Field f = obj.getClass().getField(fieldName);
            return f.getBoolean(obj);
        } catch (Throwable t) {
            return fallback;
        }
    }

    private static <T> T getFieldValue(Object obj, String fieldName, Class<T> type) {
        try {
            Field f = obj.getClass().getField(fieldName);
            Object v = f.get(obj);
            return type.isInstance(v) ? type.cast(v) : null;
        } catch (Throwable t) {
            return null;
        }
    }

    private static String escapeJson(String input) {
        if (input == null) return "";
        return input
                .replace("\\", "\\\\")
                .replace("\"", "\\\"")
                .replace("\n", " ")
                .replace("\r", " ");
    }

    private void broadcastPacket(int format, byte[] payload) {
        for (DataOutputStream out : clients) {
            if (!sendPacket(out, format, payload)) {
                clients.remove(out);
                try {
                    out.close();
                } catch (IOException ignored) {
                }
            }
        }
    }

    private synchronized boolean sendPacket(DataOutputStream out, int format, byte[] payload) {
        try {
            out.writeInt(MAGIC_SDXF);
            out.writeInt(activeDisplayId);
            out.writeInt(width);
            out.writeInt(height);
            out.writeInt(format);
            out.writeInt(payload.length);
            if (payload.length > 0) {
                out.write(payload);
            }
            out.flush();
            return true;
        } catch (IOException e) {
            return false;
        }
    }

    private void shutdown() {
        try {
            if (mainHandler != null) {
                mainHandler.post(() -> {
                    if (backdropPresentation != null) {
                        try {
                            backdropPresentation.dismiss();
                        } catch (Throwable ignored) {
                        }
                    }
                    if (virtualDisplay != null) {
                        virtualDisplay.release();
                    }
                    if (imageReader != null) {
                        imageReader.close();
                    }
                    if (serverSocket != null) {
                        try {
                            serverSocket.close();
                        } catch (IOException ignored) {
                        }
                    }
                    if (ctrlServerSocket != null) {
                        try {
                            ctrlServerSocket.close();
                        } catch (IOException ignored) {
                        }
                    }
                    System.exit(0);
                });
            } else {
                System.exit(0);
            }
        } catch (Throwable ignored) {
            System.exit(0);
        }
    }

    private static class ShellDesktopPresentation extends Presentation {
        private final int displayId;
        private final int width;
        private final int height;
        private final int dpi;
        private TextView clockView;
        private final Handler uiHandler = new Handler(Looper.getMainLooper());
        private final Runnable tickRunnable = new Runnable() {
            @Override
            public void run() {
                if (clockView != null) {
                    String now = new SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(new Date());
                    clockView.setText("Display público #" + displayId + " · " + width + "×" + height + " @ " + dpi + " DPI · " + now);
                    uiHandler.postDelayed(this, 1000);
                }
            }
        };

        ShellDesktopPresentation(Context outerContext, Display display, int width, int height, int dpi) {
            super(outerContext, display);
            this.displayId = display.getDisplayId();
            this.width = width;
            this.height = height;
            this.dpi = dpi;
        }

        @Override
        protected void onCreate(Bundle savedInstanceState) {
            super.onCreate(savedInstanceState);
            if (getWindow() != null) {
                getWindow().addFlags(
                        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                                | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                );
            }

            LinearLayout root = new LinearLayout(getContext());
            root.setOrientation(LinearLayout.VERTICAL);
            root.setGravity(Gravity.CENTER);
            root.setBackground(new GradientDrawable(
                    GradientDrawable.Orientation.TL_BR,
                    new int[]{Color.parseColor("#070B14"), Color.parseColor("#112142"), Color.parseColor("#0B1324")}
            ));

            TextView title = new TextView(getContext());
            title.setText("SeconDex · Pantalla Virtual Secundaria");
            title.setTextSize(22f);
            title.setTextColor(Color.WHITE);
            title.setGravity(Gravity.CENTER);
            root.addView(title);

            TextView sub = new TextView(getContext());
            sub.setText("Display público oculto activo (sin miniatura en el teléfono). Abrí cualquier app desde el Lanzador.");
            sub.setTextSize(14f);
            sub.setTextColor(Color.parseColor("#93C5FD"));
            sub.setGravity(Gravity.CENTER);
            sub.setPadding(24, 14, 24, 18);
            root.addView(sub);

            clockView = new TextView(getContext());
            clockView.setTextSize(13f);
            clockView.setTextColor(Color.parseColor("#94A3B8"));
            clockView.setGravity(Gravity.CENTER);
            root.addView(clockView);

            setContentView(root);
        }

        @Override
        protected void onStart() {
            super.onStart();
            uiHandler.post(tickRunnable);
        }

        @Override
        protected void onStop() {
            uiHandler.removeCallbacks(tickRunnable);
            super.onStop();
        }
    }
}
