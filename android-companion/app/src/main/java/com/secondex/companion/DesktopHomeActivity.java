package com.secondex.companion;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Lightweight secondary-display home activity shown behind freeform app windows
 * or when all apps on the virtual display are minimized.
 */
public class DesktopHomeActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackground(new GradientDrawable(
                GradientDrawable.Orientation.TL_BR,
                new int[]{Color.parseColor("#070B14"), Color.parseColor("#112142"), Color.parseColor("#0B1324")}
        ));

        TextView title = new TextView(this);
        title.setText("SeconDex · Escritorio Virtual");
        title.setTextSize(20f);
        title.setTextColor(Color.WHITE);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        TextView hint = new TextView(this);
        hint.setText("Abrí o restaurá aplicaciones en modo ventana desde la barra de SeconDex.");
        hint.setTextSize(13f);
        hint.setTextColor(Color.parseColor("#93C5FD"));
        hint.setGravity(Gravity.CENTER);
        hint.setPadding(32, 12, 32, 0);
        root.addView(hint);

        setContentView(root);
    }
}
