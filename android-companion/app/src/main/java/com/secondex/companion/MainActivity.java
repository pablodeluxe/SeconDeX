package com.secondex.companion;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {

    private TextView statusView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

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

        Button restartBtn = new Button(this);
        restartBtn.setText("Iniciar / Reiniciar Display Oculto");
        restartBtn.setOnClickListener(v -> startCompanionService());
        root.addView(restartBtn);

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
        startCompanionService();
    }

    @Override
    protected void onResume() {
        super.onResume();
        refreshStatus();
    }

    private void startCompanionService() {
        Intent serviceIntent = new Intent(this, VirtualDisplayService.class);
        serviceIntent.putExtra("width", getIntent().getIntExtra("width", 1280));
        serviceIntent.putExtra("height", getIntent().getIntExtra("height", 720));
        serviceIntent.putExtra("dpi", getIntent().getIntExtra("dpi", 144));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(serviceIntent);
        } else {
            startService(serviceIntent);
        }
        statusView.postDelayed(this::refreshStatus, 300);
    }

    private void refreshStatus() {
        if (VirtualDisplayService.isRunning() && VirtualDisplayService.getActiveDisplayId() >= 0) {
            statusView.setText(
                    "Display virtual oculto activo\nID asignado: #" +
                            VirtualDisplayService.getActiveDisplayId() +
                            "\nSocket: localabstract:" + VirtualDisplayService.SOCKET_NAME
            );
        } else {
            statusView.setText("Servicio listo para conexión USB desde SeconDex.");
        }
    }
}
