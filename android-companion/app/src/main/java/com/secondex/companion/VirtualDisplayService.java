package com.secondex.companion;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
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
    private static volatile boolean running = false;

    private HandlerThread imageThread;
    private Handler imageHandler;
    private ImageReader imageReader;
    private VirtualDisplay virtualDisplay;
    private LocalServerSocket serverSocket;
    private Thread acceptThread;
    private final CopyOnWriteArrayList<DataOutputStream> clients = new CopyOnWriteArrayList<>();

    private byte[] lastFrameBytes = null;
    private int jpegQuality = 80;

    public static int getActiveDisplayId() {
        return activeDisplayId;
    }

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        startAsForeground();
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
        jpegQuality = intent != null ? Math.max(40, Math.min(95, intent.getIntExtra("quality", 80))) : 80;

        width = Math.max(640, Math.min(3840, width));
        height = Math.max(480, Math.min(2160, height));
        dpi = Math.max(120, Math.min(480, dpi));

        recreateVirtualDisplay(width, height, dpi);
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

    private void startAsForeground() {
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
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private synchronized void recreateVirtualDisplay(int width, int height, int dpi) {
        releaseDisplay();
        activeWidth = width;
        activeHeight = height;
        activeDpi = dpi;

        DisplayManager displayManager = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
        if (displayManager == null) {
            Log.e(TAG, "DisplayManager unavailable");
            return;
        }

        imageReader = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2);
        imageReader.setOnImageAvailableListener(this::onImageAvailable, imageHandler);

        int primaryFlags = DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
                | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION;

        try {
            virtualDisplay = displayManager.createVirtualDisplay(
                    "SeconDexHiddenDisplay",
                    width,
                    height,
                    dpi,
                    imageReader.getSurface(),
                    primaryFlags,
                    null,
                    imageHandler
            );
        } catch (SecurityException ex) {
            Log.w(TAG, "Public VirtualDisplay denied, falling back to presentation/own-content flags", ex);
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
        }

        if (virtualDisplay != null && virtualDisplay.getDisplay() != null) {
            activeDisplayId = virtualDisplay.getDisplay().getDisplayId();
            running = true;
            Log.i(TAG, "VIRTUAL_DISPLAY_ID=" + activeDisplayId + " (" + width + "x" + height + "@" + dpi + ")");
            writeDisplayInfoFile(activeDisplayId, width, height, dpi);
            broadcastPacket(FORMAT_ANNOUNCE, new byte[0]);
        }
    }

    private void writeDisplayInfoFile(int displayId, int width, int height, int dpi) {
        try {
            File file = new File(getFilesDir(), "display_info.txt");
            try (FileOutputStream fos = new FileOutputStream(file, false)) {
                String info = "displayId=" + displayId + "\nwidth=" + width + "\nheight=" + height + "\ndpi=" + dpi + "\n";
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
                    sendPacket(out, FORMAT_ANNOUNCE, new byte[0]);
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
        if (virtualDisplay != null) {
            virtualDisplay.release();
            virtualDisplay = null;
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
}
