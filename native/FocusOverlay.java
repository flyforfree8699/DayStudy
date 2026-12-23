package com.study.pomodoro;

import android.content.Context;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.WindowManager;
import android.widget.TextView;

/** A single small clock. The session owner opts in for each run. */
final class FocusOverlay {
    private final Context context;
    private final WindowManager windows;
    private TextView clock;
    private float startX, startY;
    private int originX, originY;

    FocusOverlay(Context context) {
        this.context = context;
        windows = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
    }

    void show(String text) {
        if (!Settings.canDrawOverlays(context)) {
            hide();
            return;
        }
        if (clock != null) {
            clock.setText(text);
            return;
        }
        int type = Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT,
                type, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.START;
        params.y = 240;
        float dp = context.getResources().getDisplayMetrics().density;
        TextView view = new TextView(context);
        int pad = (int) (10 * dp);
        view.setPadding(pad, pad, pad, pad);
        view.setTextColor(0xffffffff);
        view.setTextSize(17);
        view.setText(text);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0xe61e334a);
        bg.setCornerRadius(14 * dp);
        view.setBackground(bg);
        view.setOnTouchListener((v, event) -> {
            if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
                startX = event.getRawX();
                startY = event.getRawY();
                originX = params.x;
                originY = params.y;
            } else if (event.getActionMasked() == MotionEvent.ACTION_MOVE) {
                params.x = originX + (int) (event.getRawX() - startX);
                params.y = originY + (int) (event.getRawY() - startY);
                try { windows.updateViewLayout(v, params); } catch (RuntimeException ignored) { hide(); }
            }
            return true;
        });
        try {
            windows.addView(view, params);
            clock = view;
        } catch (RuntimeException ignored) {
            // Permission may have been withdrawn while the user was switching apps.
        }
    }

    void hide() {
        if (clock == null) return;
        try { windows.removeView(clock); } catch (RuntimeException ignored) {}
        clock = null;
    }
}
