package com.amberlyplyler.crm;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.JavascriptInterface;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final int SURFACE_COLOR = Color.parseColor("#F6F3EE");
    private volatile String pendingShareJson = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBarInsets();
        registerNativeBridges();
        captureShareIntent(getIntent(), false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureShareIntent(intent, true);
    }

    @Override
    public void onResume() {
        super.onResume();
        styleSystemBars();
    }

    private void registerNativeBridges() {
        if (bridge == null || bridge.getWebView() == null) return;
        bridge.getWebView().addJavascriptInterface(new ShareJsBridge(), "HomewardShare");
        bridge.getWebView().addJavascriptInterface(new NativeFileBridge(), "HomewardNative");
    }

    private void captureShareIntent(Intent intent, boolean notifyWeb) {
        if (intent == null) return;
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return;
        String mime = intent.getType();
        if (mime == null || !mime.startsWith("text/")) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if ((text == null || text.trim().isEmpty()) && (subject == null || subject.trim().isEmpty())) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("text", text != null ? text : "");
            obj.put("subject", subject != null ? subject : "");
            String payload = obj.toString();
            pendingShareJson = payload;
            if (notifyWeb && bridge != null) {
                bridge.triggerWindowJSEvent("homewardShare", payload);
            }
        } catch (Exception ignored) {
            // Keep app launch resilient
        }
    }

    private final class ShareJsBridge {
        @JavascriptInterface
        public String consumePendingShare() {
            String out = pendingShareJson;
            pendingShareJson = "";
            return out != null ? out : "";
        }
    }

    private final class NativeFileBridge {
        @JavascriptInterface
        public boolean openFile(String filename, String mimeType, String content) {
            try {
                String rawName = (filename != null ? filename : "homeward.txt")
                    .replaceAll("[^a-zA-Z0-9._-]", "_");
                final String safeName = rawName.isEmpty() ? "homeward.txt" : rawName;
                final String cleanMime = (mimeType != null && !mimeType.trim().isEmpty())
                    ? mimeType.split(";")[0].trim()
                    : "text/plain";

                File dir = new File(getCacheDir(), "shared");
                if (!dir.exists()) dir.mkdirs();
                File file = new File(dir, safeName);
                try (FileOutputStream fos = new FileOutputStream(file)) {
                    fos.write((content != null ? content : "").getBytes(StandardCharsets.UTF_8));
                }

                Uri uri = FileProvider.getUriForFile(
                    MainActivity.this,
                    getPackageName() + ".fileprovider",
                    file
                );

                runOnUiThread(() -> {
                    boolean preferView = "text/vcard".equals(cleanMime) || "text/calendar".equals(cleanMime);
                    if (preferView) {
                        try {
                            Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                            viewIntent.setDataAndType(uri, cleanMime);
                            viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                            startActivity(viewIntent);
                            return;
                        } catch (Exception ignored) {
                            // Fall through to share chooser if no direct viewer is installed
                        }
                    }
                    try {
                        Intent shareIntent = new Intent(Intent.ACTION_SEND);
                        shareIntent.setType(cleanMime);
                        shareIntent.putExtra(Intent.EXTRA_STREAM, uri);
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        Intent chooser = Intent.createChooser(shareIntent, safeName);
                        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(chooser);
                    } catch (Exception ignored) {
                        // Ignore if no handler available
                    }
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }
    }

    @SuppressWarnings("deprecation")
    private void styleSystemBars() {
        Window window = getWindow();
        if (window == null) return;
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        View decor = window.getDecorView();
        decor.setBackgroundColor(SURFACE_COLOR);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        if (controller != null) {
            controller.setAppearanceLightStatusBars(true);
            controller.setAppearanceLightNavigationBars(true);
        }
    }

    private void applySystemBarInsets() {
        styleSystemBars();
        if (bridge == null || bridge.getWebView() == null) return;
        View webView = bridge.getWebView();
        if (webView.getParent() instanceof View parent) {
            parent.setBackgroundColor(SURFACE_COLOR);
        }
        ViewCompat.setOnApplyWindowInsetsListener(webView, (view, windowInsets) -> {
            Insets sys = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            ViewGroup.LayoutParams lp = view.getLayoutParams();
            if (lp instanceof ViewGroup.MarginLayoutParams mlp) {
                mlp.topMargin = sys.top;
                mlp.leftMargin = sys.left;
                mlp.rightMargin = sys.right;
                mlp.bottomMargin = Math.max(sys.bottom, ime.bottom);
                view.setLayoutParams(mlp);
            }
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(webView);
    }
}
