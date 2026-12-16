package com.secondex.companion;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Presentation;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import android.view.Display;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;

public class VirtualDisplayService extends Service {
    public static final String TAG = "SeconDexCompanion";
    public static final String SOCKET_NAME = "secondex_companion";
    public static final String ACTION_STOP = "com.secondex.companion.STOP";
    private static final String CHANNEL_ID = "secondex_companion_channel";
    private static final int NOTIFICATION_ID = 1042;
    private static final int MAGIC_SDXF = 0x53445846; // 'SDXF'
    private static final int FORMAT_ANNOUNCE = 0;
    private static final int FORMAT_JPEG = 1;

    private static volatile int activeDisplayId = -1;
    private static volatile int activeWidth = 1280;
    private static volatile int activeHeight = 720;
    private static volatile int activeDpi = 144;
    private static volatile boolean activePublic = false;
    private static volatile boolean running = false;
    private static volatile String activeMode = "initializing";

    private HandlerThread imageThread;
    private Handler imageHandler;
    private Handler mainHandler;
    private ImageReader imageReader;
    private MediaProjection mediaProjection;
    private VirtualDisplay virtualDisplay;
    private DesktopBackdropPresentation backdropPresentation;
    private LocalServerSocket serverSocket;
    private Thread acceptThread;
    private final CopyOnWriteArrayList<DataOutputStream> clients = new CopyOnWriteArrayList<>();

    private byte[] lastFrameBytes = null;
    private int jpegQuality = 82;

    public static int getActiveDisplayId() {
        return activeDisplayId;
    }

    public static boolean isActiveDisplayPublic() {
        return activePublic;
    }

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        mainHandler = new Handler(Looper.getMainLooper());
        createNotificationChannel();
        startAsForeground(false);
        imageThread = new HandlerThread("SeconDexVirtualDisplay");
        imageThread.start();
        imageHandler = new Handler(imageThread.getLooper());
        startSocketServer();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopSelf();
            return START_NOT_STICKY;
        }

        int width = intent != null ? intent.getIntExtra("width", 1280) : 1280;
        int height = intent != null ? intent.getIntExtra("height", 720) : 720;
        int dpi = intent != null ? intent.getIntExtra("dpi", 144) : 144;
        jpegQuality = intent != null ? Math.max(40, Math.min(95, intent.getIntExtra("quality", 82))) : 82;

        width = Math.max(640, Math.min(3840, width));
        height = Math.max(480, Math.min(2160, height));
        dpi = Math.max(120, Math.min(480, dpi));

        int resultCode = intent != null ? intent.getIntExtra("result_code", Activity.RESULT_CANCELED) : Activity.RESULT_CANCELED;
        Intent projectionData = null;
        if (intent != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                projectionData = intent.getParcelableExtra("projection_data", Intent.class);
            } else {
                projectionData = intent.getParcelableExtra("projection_data");
            }
        }

        boolean hasProjectionToken = (resultCode == Activity.RESULT_OK && projectionData != null);
        if (hasProjectionToken) {
            startAsForeground(true);
        }

        recreateVirtualDisplay(width, height, dpi, resultCode, projectionData);
        return START_STICKY;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "SeconDex Virtual Display",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Mantiene activa la pantalla virtual secundaria oculta por USB");
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void startAsForeground(boolean withMediaProjection) {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);

        Notification notification = builder
                .setContentTitle("SeconDex Companion activo")
                .setContentText("Pantalla virtual secundaria oculta en ejecución")
                .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
                .setOngoing(true)
                .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            int fgsType = withMediaProjection
                    ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
                    : ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE;
            startForeground(NOTIFICATION_ID, notification, fgsType);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && withMediaProjection) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private synchronized void recreateVirtualDisplay(
            int width,
            int height,
            int dpi,
            int resultCode,
            Intent projectionData
    ) {
        releaseDisplay();
        activeWidth = width;
        activeHeight = height;
        activeDpi = dpi;
        activePublic = false;
        activeMode = "creating";

        imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 3);
        imageReader.setOnImageAvailableListener(this::onImageAvailable, imageHandler);

        DisplayManager displayManager = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);

        if (resultCode == Activity.RESULT_OK && projectionData != null) {
            try {
                MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
                if (mpm != null) {
                    mediaProjection = mpm.getMediaProjection(resultCode, projectionData);
                    if (mediaProjection != null) {
                        mediaProjection.registerCallback(new MediaProjection.Callback() {
                            @Override
                            public void onStop() {
                                releaseDisplay();
                            }
                        }, imageHandler);
                        int pubFlags = DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
                                | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION
                                | DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY;
                        virtualDisplay = mediaProjection.createVirtualDisplay(
                                "SeconDexHiddenDisplay",
                                width,
                                height,
                                dpi,
                                pubFlags,
                                imageReader.getSurface(),
                                null,
                                imageHandler
                        );
                        activeMode = "media-projection-public";
                    }
                }
            } catch (Throwable t) {
                Log.w(TAG, "MediaProjection public VirtualDisplay failed, trying fallback", t);
                virtualDisplay = null;
            }
        }

        if (virtualDisplay == null && displayManager != null) {
            int directPublicFlags = DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
                    | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION;
            try {
                virtualDisplay = displayManager.createVirtualDisplay(
                        "SeconDexHiddenDisplay",
                        width,
                        height,
                        dpi,
                        imageReader.getSurface(),
                        directPublicFlags,
                        null,
                        imageHandler
                );
                activeMode = "display-manager-public";
            } catch (SecurityException ex) {
                Log.w(TAG, "Public VirtualDisplay denied without projection, using private fallback", ex);
                int fallbackFlags = DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION
                        | DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY;
                virtualDisplay = displayManager.createVirtualDisplay(
                        "SeconDexHiddenDisplay",
                        width,
                        height,
                        dpi,
                        imageReader.getSurface(),
                        fallbackFlags,
                        null,
                        imageHandler
                );
                activeMode = "private-fallback";
            }
        }

        if (virtualDisplay != null && virtualDisplay.getDisplay() != null) {
            Display display = virtualDisplay.getDisplay();
            activeDisplayId = display.getDisplayId();
            activePublic = (display.getFlags() & Display.FLAG_PRIVATE) == 0;
            running = true;
            Log.i(TAG, "VIRTUAL_DISPLAY_ID=" + activeDisplayId + " public=" + activePublic + " mode=" + activeMode);
            writeDisplayInfoFile(activeDisplayId, width, height, dpi, activePublic, activeMode);
            broadcastPacket(FORMAT_ANNOUNCE, buildAnnounceJson());

            // Attach desktop backdrop Presentation on main thread so SurfaceFlinger immediately renders frames
            final Display targetDisplay = display;
            mainHandler.post(() -> showDesktopBackdrop(targetDisplay, width, height, dpi, activePublic));
        }
    }

    private void showDesktopBackdrop(Display display, int width, int height, int dpi, boolean isPublic) {
        dismissBackdrop();
        try {
            backdropPresentation = new DesktopBackdropPresentation(this, display, width, height, dpi, isPublic);
            backdropPresentation.show();
        } catch (Throwable t) {
            Log.w(TAG, "Unable to show Presentation backdrop", t);
        }
    }

    private void dismissBackdrop() {
        if (backdropPresentation != null) {
            try {
                backdropPresentation.dismiss();
            } catch (Throwable ignored) {
            }
            backdropPresentation = null;
        }
    }

    private byte[] buildAnnounceJson() {
        String json = "{\"displayId\":" + activeDisplayId +
                ",\"width\":" + activeWidth +
                ",\"height\":" + activeHeight +
                ",\"dpi\":" + activeDpi +
                ",\"isPublic\":" + (activePublic ? "true" : "false") +
                ",\"mode\":\"" + activeMode + "\"}";
        return json.getBytes(StandardCharsets.UTF_8);
    }

    private void writeDisplayInfoFile(int displayId, int width, int height, int dpi, boolean isPublic, String mode) {
        try {
            File file = new File(getFilesDir(), "display_info.txt");
            try (FileOutputStream fos = new FileOutputStream(file, false)) {
                String info = "displayId=" + displayId +
                        "\nwidth=" + width +
                        "\nheight=" + height +
                        "\ndpi=" + dpi +
                        "\nisPublic=" + isPublic +
                        "\nmode=" + mode + "\n";
                fos.write(info.getBytes(StandardCharsets.UTF_8));
            }
        } catch (IOException ignored) {
        }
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
            int rowPadding = rowStride - pixelStride * activeWidth;

            int bitmapWidth = activeWidth + (rowPadding > 0 ? rowPadding / pixelStride : 0);
            Bitmap rawBitmap = Bitmap.createBitmap(bitmapWidth, activeHeight, Bitmap.Config.ARGB_8888);
            rawBitmap.copyPixelsFromBuffer(buffer);

            Bitmap cropped = (bitmapWidth != activeWidth)
                    ? Bitmap.createBitmap(rawBitmap, 0, 0, activeWidth, activeHeight)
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
            Log.w(TAG, "Frame capture error", t);
        } finally {
            if (image != null) {
                image.close();
            }
        }
    }

    private void startSocketServer() {
        acceptThread = new Thread(() -> {
            try {
                serverSocket = new LocalServerSocket(SOCKET_NAME);
                Log.i(TAG, "Listening on localabstract:" + SOCKET_NAME);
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
            } catch (IOException e) {
                Log.i(TAG, "Socket server stopped: " + e.getMessage());
            }
        }, "SeconDexSocketAccept");
        acceptThread.start();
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
            out.writeInt(activeWidth);
            out.writeInt(activeHeight);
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

    private synchronized void releaseDisplay() {
        running = false;
        activeDisplayId = -1;
        activePublic = false;
        if (mainHandler != null) {
            mainHandler.post(this::dismissBackdrop);
        }
        if (virtualDisplay != null) {
            virtualDisplay.release();
            virtualDisplay = null;
        }
        if (mediaProjection != null) {
            try {
                mediaProjection.stop();
            } catch (Throwable ignored) {
            }
            mediaProjection = null;
        }
        if (imageReader != null) {
            imageReader.close();
            imageReader = null;
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        releaseDisplay();
        for (DataOutputStream out : clients) {
            try {
                out.close();
            } catch (IOException ignored) {
            }
        }
        clients.clear();
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException ignored) {
            }
            serverSocket = null;
        }
        if (acceptThread != null) {
            acceptThread.interrupt();
        }
        if (imageThread != null) {
            imageThread.quitSafely();
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private static class DesktopBackdropPresentation extends Presentation {
        private final int displayId;
        private final int width;
        private final int height;
        private final int dpi;
        private final boolean isPublic;
        private TextView clockView;
        private final Handler uiHandler = new Handler(Looper.getMainLooper());
        private final Runnable tickRunnable = new Runnable() {
            @Override
            public void run() {
                if (clockView != null) {
                    String now = new SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(new Date());
                    clockView.setText("Display #" + displayId + " · " + width + "×" + height + " @ " + dpi + " DPI · " + now);
                    uiHandler.postDelayed(this, 1000);
                }
            }
        };

        DesktopBackdropPresentation(
                Context outerContext,
                Display display,
                int width,
                int height,
                int dpi,
                boolean isPublic
        ) {
            super(outerContext, display);
            this.displayId = display.getDisplayId();
            this.width = width;
            this.height = height;
            this.dpi = dpi;
            this.isPublic = isPublic;
        }

        @Override
        protected void onCreate(Bundle savedInstanceState) {
            super.onCreate(savedInstanceState);
            if (getWindow() != null) {
                getWindow().addFlags(
                        android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                                | android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                );
            }

            LinearLayout root = new LinearLayout(getContext());
            root.setOrientation(LinearLayout.VERTICAL);
            root.setGravity(Gravity.CENTER);
            GradientDrawable bg = new GradientDrawable(
                    GradientDrawable.Orientation.TL_BR,
                    new int[]{Color.parseColor("#070B14"), Color.parseColor("#112142"), Color.parseColor("#0B1324")}
            );
            root.setBackground(bg);

            TextView title = new TextView(getContext());
            title.setText("SeconDex · Pantalla Virtual Secundaria");
            title.setTextSize(22f);
            title.setTextColor(Color.WHITE);
            title.setGravity(Gravity.CENTER);
            root.addView(title);

            TextView sub = new TextView(getContext());
            sub.setText(isPublic
                    ? "Display público activo. Abrí cualquier app desde el Lanzador en tu navegador."
                    : "Display privado de respaldo (permiso de proyección pendiente).");
            sub.setTextSize(14f);
            sub.setTextColor(Color.parseColor(isPublic ? "#93C5FD" : "#FCD34D"));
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
