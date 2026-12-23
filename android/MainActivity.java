package com.rafaelbazzolini.brickpocket;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String HOST = "brick-pocket.local";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final String LEGACY_HOME = "file:///android_asset/index.html";
    private WebView game;
    private volatile WebBundle update;
    private volatile String legacyData;
    private String bundledRevision;
    private File cache;
    private boolean checking;

    @Override
    public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        cache = new File(getFilesDir(), "brick-web-v1.zip");
        int apkVersion = 0;
        try {
            apkVersion = getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
        } catch (android.content.pm.PackageManager.NameNotFoundException ignored) {}
        int lastVersion = getPreferences(MODE_PRIVATE).getInt("apkVersion", apkVersion);
        if (lastVersion != apkVersion) cache.delete();
        getPreferences(MODE_PRIVATE).edit().putInt("apkVersion", apkVersion).apply();
        try (InputStream revision = getAssets().open("revision.txt")) {
            bundledRevision = new String(WebBundle.readBytes(revision, 128), StandardCharsets.UTF_8).trim();
            if (cache.isFile()) update = WebBundle.read(cache);
        } catch (IOException ignored) {
            // Unavailable or invalid updates never prevent the bundled game from loading.
        }

        game = new WebView(this);
        game.getSettings().setJavaScriptEnabled(true);
        game.getSettings().setDomStorageEnabled(true);
        // Let the game handle held buttons without Android's long-press feedback.
        game.setLongClickable(false);
        game.setHapticFeedbackEnabled(false);
        game.addJavascriptInterface(new UpdateButton(), "BrickUpdates");
        boolean migrate = !getPreferences(MODE_PRIVATE).getBoolean("storageMigrated", false);
        game.getSettings().setAllowFileAccess(migrate);
        game.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (migrate && "file".equals(url.getScheme()) && url.getPath() != null &&
                    url.getPath().startsWith("/android_asset/")) return null;
                if ("https".equals(url.getScheme()) && HOST.equals(url.getHost())) {
                    return localResponse(url.getPath());
                }
                return unavailable();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (LEGACY_HOME.equals(url) && migrate) {
                    view.evaluateJavascript("(function(){try{return {prefs:localStorage.getItem('brick-prefs')," +
                        "records:localStorage.getItem('brick-records')}}catch(e){return null}})()", value -> {
                        legacyData = value;
                        view.getSettings().setAllowFileAccess(false);
                        view.loadUrl(HOME);
                    });
                } else if (HOME.equals(url)) {
                    legacyData = null;
                    getPreferences(MODE_PRIVATE).edit().putBoolean("storageMigrated", true).apply();
                    game.setVisibility(View.VISIBLE);
                }
            }
        });
        if (migrate) game.setVisibility(View.INVISIBLE);
        setContentView(game);
        game.loadUrl(migrate ? LEGACY_HOME : HOME);
        enterFullscreen();
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) enterFullscreen();
    }

    private void enterFullscreen() {
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION |
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    private WebResourceResponse localResponse(String path) {
        if (!"/index.html".equals(path) && !"/style.css".equals(path) && !"/game.js".equals(path)) {
            return unavailable();
        }
        String name = path.substring(1);
        String type = name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : "application/javascript";
        try {
            WebBundle current = update;
            byte[] bytes;
            if (current == null) {
                try (InputStream input = getAssets().open(name)) {
                    bytes = WebBundle.readBytes(input, 2 * 1024 * 1024);
                }
            } else bytes = current.get(name);
            String migration = legacyData;
            if (name.equals("index.html") && migration != null) {
                String data = JSONObject.quote(migration).replace("<", "\\u003c");
                String script = "<script>(function(){try{var old=JSON.parse(" + data +
                    ");if(!old)return;[['brick-prefs',old.prefs],['brick-records',old.records]].forEach(function(pair){" +
                    "if(pair[1]!==null&&localStorage.getItem(pair[0])===null)localStorage.setItem(pair[0],pair[1]);});}catch(e){}})();</script>";
                bytes = new String(bytes, StandardCharsets.UTF_8).replace("<head>", "<head>" + script)
                    .getBytes(StandardCharsets.UTF_8);
            }
            return new WebResourceResponse(type, "UTF-8", 200, "OK",
                Collections.singletonMap("Cache-Control", "no-store"), new ByteArrayInputStream(bytes));
        } catch (IOException failure) {
            return unavailable();
        }
    }

    private static WebResourceResponse unavailable() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    public final class UpdateButton {
        @JavascriptInterface
        public void check() {
            runOnUiThread(() -> checkUpdate());
        }
    }

    private void checkUpdate() {
        if (checking) return;
        checking = true;
        Toast.makeText(this, "Atualizando o jogo…", Toast.LENGTH_SHORT).show();
        new Thread(() -> {
            String result;
            boolean reload = false;
            try {
                byte[] bytes = WebBundle.download();
                WebBundle candidate = WebBundle.readZip(new ByteArrayInputStream(bytes));
                String current = update == null ? bundledRevision : update.revision();
                if (candidate.revision().equals(current)) {
                    result = "O jogo já está atualizado.";
                } else {
                    File pending = new File(getFilesDir(), "brick-web-v1.pending");
                    try (java.io.FileOutputStream output = new java.io.FileOutputStream(pending)) {
                        output.write(bytes);
                        output.getFD().sync();
                    }
                    if (!pending.renameTo(cache)) throw new IOException("Could not replace cached update");
                    update = candidate;
                    reload = true;
                    result = "Atualização realizada com sucesso.";
                }
            } catch (IOException failure) {
                result = "Não foi possível atualizar. A versão instalada foi mantida.";
            }
            final boolean refresh = reload;
            final String message = result;
            runOnUiThread(() -> {
                checking = false;
                if (isDestroyed()) return;
                if (refresh) game.loadUrl(HOME);
                Toast.makeText(this, message, Toast.LENGTH_LONG).show();
            });
        }, "brick-update").start();
    }
}
