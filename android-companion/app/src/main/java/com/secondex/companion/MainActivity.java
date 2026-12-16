package com.secondex.companion;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {

    private static final int REQUEST_MEDIA_PROJECTION = 2042;

    private TextView statusView;
    private int requestedWidth = 1280;
    private int requestedHeight = 720;
    private int requestedDpi = 144;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        readExtras(getIntent());

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#080C14"));
        int pad = 48;
        root.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("SeconDex Companion");
        title.setTextSize(24f);
        title.setTextColor(Color.WHITE);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        statusView = new TextView(this);
        statusView.setTextSize(14f);
        statusView.setTextColor(Color.parseColor("#94A3B8"));
        statusView.setGravity(Gravity.CENTER);
        statusView.setPadding(0, 24, 0, 36);
        root.addView(statusView);

        Button startPublicBtn = new Button(this);
        startPublicBtn.setText("Autorizar e Iniciar Display Virtual");
        startPublicBtn.setOnClickListener(v -> requestProjectionAndStart());
        root.addView(startPublicBtn);

        Button stopBtn = new Button(this);
        stopBtn.setText("Detener Servicio");
        stopBtn.setOnClickListener(v -> {
            Intent stopIntent = new Intent(this, VirtualDisplayService.class);
            stopIntent.setAction(VirtualDisplayService.ACTION_STOP);
            startService(stopIntent);
            refreshStatus();
        });
        root.addView(stopBtn);

        setContentView(root);

        if (getIntent().getBooleanExtra("auto_project", true)) {
            requestProjectionAndStart();
        } else {
            refreshStatus();
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        readExtras(intent);
        if (intent.getBooleanExtra("auto_project", true)) {
            requestProjectionAndStart();
        }
    }

    private void readExtras(Intent intent) {
        if (intent == null) return;
        requestedWidth = intent.getIntExtra("width", requestedWidth);
        requestedHeight = intent.getIntExtra("height", requestedHeight);
        requestedDpi = intent.getIntExtra("dpi", requestedDpi);
    }

    private void requestProjectionAndStart() {
        MediaProjectionManager mpm = (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (mpm != null) {
            statusView.setText("Solicitando permiso de pantalla virtual pública...");
            startActivityForResult(mpm.createScreenCaptureIntent(), REQUEST_MEDIA_PROJECTION);
        } else {
            launchService(Activity.RESULT_CANCELED, null);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_MEDIA_PROJECTION) {
            launchService(resultCode, data);
            if (resultCode == Activity.RESULT_OK) {
                moveTaskToBack(true);
            }
        }
    }

    private void launchService(int resultCode, Intent projectionData) {
        Intent serviceIntent = new Intent(this, VirtualDisplayService.class);
        serviceIntent.putExtra("width", requestedWidth);
        serviceIntent.putExtra("height", requestedHeight);
        serviceIntent.putExtra("dpi", requestedDpi);
        serviceIntent.putExtra("result_code", resultCode);
        if (projectionData != null) {
            serviceIntent.putExtra("projection_data", projectionData);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(serviceIntent);
        } else {
            startService(serviceIntent);
        }
        statusView.postDelayed(this::refreshStatus, 450);
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshStatus();
    }

    private void refreshStatus() {
        if (VirtualDisplayService.isRunning() && VirtualDisplayService.getActiveDisplayId() >= 0) {
            statusView.setText(
                    "Display virtual activo (#" + VirtualDisplayService.getActiveDisplayId() + ")\n" +
                    "Tipo: " + (VirtualDisplayService.isActiveDisplayPublic() ? "Público (apps permitidas)" : "Privado (solo respaldo)") + "\n" +
                    "Socket: localabstract:" + VirtualDisplayService.SOCKET_NAME
            );
        } else {
            statusView.setText("Servicio listo para conexión USB desde SeconDex.");
        }
    }
}
