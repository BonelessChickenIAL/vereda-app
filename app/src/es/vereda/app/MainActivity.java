package es.vereda.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.hardware.*;
import android.location.*;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.view.*;
import android.webkit.*;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.*;
import java.util.concurrent.*;
import org.json.JSONObject;

public final class MainActivity extends Activity implements LocationListener, SensorEventListener, TrackService.Listener {
    static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private Tiles tiles;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final ExecutorService net = Executors.newFixedThreadPool(4);
    private LocationManager lm;
    private SensorManager sm;
    private boolean watching, visible, ready, wantUp;
    private long lastHead;
    private static boolean hooked;
    private String inText, inMedia;

    // ---------- arranque ----------
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (!hooked) { hooked = true;
        final Thread.UncaughtExceptionHandler old = Thread.getDefaultUncaughtExceptionHandler();
        final File crash = new File(getFilesDir(), "crash.txt");
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() { public void uncaughtException(Thread t, Throwable e) {
            try { StringWriter w = new StringWriter(); e.printStackTrace(new PrintWriter(w));
            Util.write(crash, (new Date() + " · Android " + Build.VERSION.SDK_INT + " · " + Build.MODEL + "\n" + w).getBytes());
            } catch (Throwable x) { /* sin memoria para el informe */ } finally { if (old != null) old.uncaughtException(t, e); }
        } }); }
        tiles = new Tiles(this);
        net.execute(new Runnable() { public void run() { tiles.trim(); Update.clean(MainActivity.this); } });
        lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        sm = (SensorManager) getSystemService(SENSOR_SERVICE);
        getWindow().setStatusBarColor(0xFF12513A);
        makeWeb();
        look();
        wantUp = b != null && b.getBoolean("up"); // al dar el permiso de instalar, Android puede cerrar la app
        if (b == null) take(getIntent()); // si Android rehace la pantalla, ese archivo ya se importó
    }

    private boolean night() { return (getResources().getConfiguration().uiMode & 0x30) == 0x20; }
    /** Barra de abajo y fondo según el aspecto elegido: auto (como el móvil), light o dark */
    private void look() {
        String m = getSharedPreferences("look", 0).getString("theme", "auto");
        boolean d = "dark".equals(m) || (!"light".equals(m) && night());
        getWindow().setNavigationBarColor(d ? 0xFF1A231D : 0xFFFFFFFF);
        getWindow().getDecorView().setSystemUiVisibility(d ? 0 : 0x10); // 0x10: iconos oscuros en la barra de navegación
        if (web != null) web.setBackgroundColor(d ? 0xFF0F1612 : 0xFFEEF2EE);
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration c) { super.onConfigurationChanged(c); look(); ev("night", night() ? "true" : "false"); }

    private void makeWeb() {
        ready = false;
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage m) { android.util.Log.i("Vereda", m.message() + " @" + m.lineNumber()); return true; }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return serve(r.getUrl()); }
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                open(r.getUrl().toString()); return true;
            }
            @Override public void onPageFinished(WebView v, String u) { ready = true; flushIn(); }
            // Si Android mata el motor web por falta de memoria, se rehace la pantalla y la grabación sigue
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { web = null; v.destroy(); recreate(); return true; }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private WebResourceResponse serve(Uri u) {
        if (!HOST.equals(u.getHost())) return new WebResourceResponse("text/plain", "utf-8", 403, "Forbidden", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
        String p = String.valueOf(u.getPath());
        Map<String, String> hd = new HashMap<String, String>();
        hd.put("Access-Control-Allow-Origin", "*");
        if (p.startsWith("/t/")) {
            byte[] b = tiles.get(p.substring(3));
            hd.put("Cache-Control", "no-store");
            if (b == null) return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", hd, new ByteArrayInputStream(new byte[0]));
            return new WebResourceResponse(p.startsWith("/t/v/") ? "application/x-protobuf" : p.startsWith("/t/d/") ? "image/webp" : b.length > 0 && b[0] == (byte) 0x89 ? "image/png" : "image/jpeg", null, 200, "OK", hd, new ByteArrayInputStream(b));
        }
        if (p.startsWith("/m/")) {
            boolean s = p.startsWith("/m/s/"); String n = p.substring(s ? 5 : 3); File f = s ? Media.small(this, n) : Media.file(this, n);
            try { return new WebResourceResponse("image/jpeg", null, 200, "OK", hd, new FileInputStream(f)); } catch (Exception e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", hd, new ByteArrayInputStream(new byte[0])); }
        }
        try {
            String m = p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "application/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".json") ? "application/json" : p.endsWith(".woff2") ? "font/woff2" : "application/octet-stream";
            return new WebResourceResponse(m, p.endsWith(".woff2") ? null : "utf-8", 200, "OK", hd, getAssets().open(p.substring(1)));
        } catch (IOException e) {
            if (p.startsWith("/font/")) return new WebResourceResponse("application/x-protobuf", null, 200, "OK", hd, new ByteArrayInputStream(new byte[0])); // letras que no traemos
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", hd, new ByteArrayInputStream(new byte[0]));
        }
    }

    // ---------- hacia la interfaz ----------
    private boolean ev(final String type, final String json) {
        final String c;
        try { c = "window.__ev&&__ev(" + Util.js(type) + "," + json + ")"; } catch (OutOfMemoryError e) { return false; }
        return h.post(new Runnable() { public void run() { if (web != null && ready) web.evaluateJavascript(c, null); } });
    }

    @Override public void onState() { if (visible) ev("state", stateJson()); }

    private String stateJson() {
        TrackService s = TrackService.me;
        if (s == null) return "{\"rec\":false,\"pending\":" + TrackService.pending(this) + "}";
        return s.nav.state(s.now());
    }

    // ---------- ciclo de vida ----------
    @Override protected void onResume() {
        super.onResume();
        visible = true;
        TrackService.listener = this;
        if (TrackService.me != null) TrackService.me.again();
        sensors(true);
        if (watching) watch(true);
        ev("resume", stateJson());
        if (wantUp) { wantUp = false; if (Update.allowed(this)) install(); else ev("up", "{\"err\":\"Sin ese permiso, Android no deja instalar la versión nueva\"}"); }
    }

    @Override protected void onSaveInstanceState(Bundle b) { super.onSaveInstanceState(b); b.putBoolean("up", wantUp); }

    /** Abre el instalador de Android; antes, si hace falta, el ajuste que se lo permite a Vereda */
    private void install() {
        if (TrackService.me != null) { ev("up", "{\"err\":\"Termina antes la ruta\"}"); return; }
        try {
            if (!Update.allowed(this)) { ev("up", "{\"ask\":1}"); startActivity(new Intent("android.settings.MANAGE_UNKNOWN_APP_SOURCES", Uri.fromParts("package", getPackageName(), null))); wantUp = true; return; }
            startActivity(Update.install(this)); ev("up", "{\"go\":1}");
        } catch (RuntimeException e) { ev("up", "{\"err\":\"No se ha podido abrir el instalador\"}"); }
    }

    @Override protected void onPause() {
        super.onPause();
        visible = false;
        sensors(false);
        try { lm.removeUpdates(this); } catch (SecurityException e) { /* sin permiso */ }
    }

    @Override protected void onDestroy() {
        if (TrackService.listener == this) TrackService.listener = null;
        tiles.cancel = true;
        net.shutdownNow();
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        if (web == null || !ready) { super.onBackPressed(); return; }
        web.evaluateJavascript("window.__back?__back():false", new ValueCallback<String>() { public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); } });
    }

    private void sensors(boolean on) {
        if (!on) { sm.unregisterListener(this); return; }
        Sensor r = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (r != null) sm.registerListener(this, r, SensorManager.SENSOR_DELAY_UI);
    }

    @Override public void onSensorChanged(SensorEvent e) {
        long n = SystemClock.elapsedRealtime();
        if (n - lastHead < 200) return;
        lastHead = n;
        float[] v = e.values.length > 4 ? Arrays.copyOf(e.values, 4) : e.values, m = new float[9], o = new float[3];
        SensorManager.getRotationMatrixFromVector(m, v);
        SensorManager.getOrientation(m, o);
        // si el móvil va casi vertical, el rumbo se toma de la cámara y no del borde superior
        double az = Math.abs(o[1]) > 1.0 ? Math.atan2(-m[2], -m[5]) : o[0];
        ev("head", String.valueOf(Math.round((Math.toDegrees(az) + 360) % 360)));
    }

    @Override public void onAccuracyChanged(Sensor s, int a) {}

    private boolean can(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    private void watch(boolean on) {
        watching = on;
        try {
            lm.removeUpdates(this);
            if (!on || !can(Manifest.permission.ACCESS_FINE_LOCATION) && !can(Manifest.permission.ACCESS_COARSE_LOCATION)) return;
            Location best = null;
            for (String p : lm.getProviders(true)) {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && System.currentTimeMillis() - l.getTime() < 600000 && (best == null || l.getTime() > best.getTime())) best = l;
                if (!p.equals("passive")) lm.requestLocationUpdates(p, 2000, 0, this, Looper.getMainLooper());
            }
            if (best != null) onLocationChanged(best);
        } catch (SecurityException e) { /* sin permiso */ } catch (IllegalArgumentException e) { /* proveedor no disponible */ }
    }

    private long lastGps;
    @Override public void onLocationChanged(Location l) {
        if ("gps".equals(l.getProvider())) lastGps = SystemClock.elapsedRealtime();
        else if (SystemClock.elapsedRealtime() - lastGps < 8000) return; // con GPS bueno se ignora la red
        ev("gps", "{\"lat\":" + l.getLatitude() + ",\"lon\":" + l.getLongitude() + ",\"acc\":" + l.getAccuracy() + ",\"brg\":" + (l.hasBearing() && l.getSpeed() > 0.6 ? l.getBearing() : -1) + "}");
    }
    @Override public void onStatusChanged(String p, int s, Bundle b) {}
    @Override public void onProviderEnabled(String p) {}
    @Override public void onProviderDisabled(String p) {}

    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) {
        super.onRequestPermissionsResult(c, p, r);
        ev("perm", String.valueOf(can(Manifest.permission.ACCESS_FINE_LOCATION)));
    }

    // ---------- ficheros que llegan de fuera (GPX de Wikiloc, WhatsApp, etc.) ----------
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); take(i); }

    private void take(Intent i) {
        if (i == null) return;
        Uri u = null;
        try {
        if (Intent.ACTION_VIEW.equals(i.getAction())) u = i.getData();
        else if (Intent.ACTION_SEND.equals(i.getAction())) u = (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM);
        } catch (RuntimeException e) { u = null; }
        if (u != null && "content".equals(u.getScheme()) && (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) == 0) readUri(u);
        setIntent(new Intent());
    }

    @Override protected void onActivityResult(int q, int r, Intent d) {
        super.onActivityResult(q, r, d);
        if (q == 7 && r == RESULT_OK && d != null && d.getData() != null) readUri(d.getData());
        if (q == 8 || q == 9) shot(q == 9, r == RESULT_OK, d == null ? null : d.getData());
    }

    // ---------- cámara ----------
    private void shoot(boolean video) {
        File f = Media.cam(this, video);
        f.getParentFile().mkdirs(); f.delete();
        if (f.getParentFile().getUsableSpace() < (video ? 300L : 30L) << 20) { ev("media", "{}"); ev("toast", Util.js("Queda muy poco espacio en el móvil")); return; }
        Uri u = Media.uri(this, "cam", f.getName());
        Intent i = new Intent(video ? "android.media.action.VIDEO_CAPTURE" : "android.media.action.IMAGE_CAPTURE").putExtra("output", u).addFlags(Media.RW);
        if (video) i.putExtra("android.intent.extra.durationLimit", 30).putExtra("android.intent.extra.videoQuality", 1);
        i.setClipData(ClipData.newRawUri("", u));
        try { startActivityForResult(i, video ? 9 : 8); } catch (RuntimeException e) { ev("media", "{}"); ev("toast", Util.js("No se ha podido abrir la cámara")); }
    }

    private void shot(final boolean video, final boolean ok, final Uri other) {
        final Context c = getApplicationContext();
        new Thread(new Runnable() { public void run() {
            final String n = ok ? Media.take(c, video, other) : null;
            if (!ok) Media.cam(c, video).delete();
            h.post(new Runnable() { public void run() { inMedia = n != null ? "{\"n\":" + Util.js(n) + "}" : ok ? "{\"err\":1}" : "{}"; flushIn(); } });
        } }).start();
    }

    private void readUri(final Uri u) {
        net.execute(new Runnable() { public void run() {
            String name = "";
            try {
                Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null);
                if (c != null) { if (c.moveToFirst() && c.getString(0) != null) name = c.getString(0); c.close(); }
            } catch (RuntimeException e) { name = ""; }
            String t;
            try {
                InputStream in = getContentResolver().openInputStream(u);
                byte[] b = in == null ? new byte[0] : Util.bytes(in);
                t = "{\"name\":" + Util.js(name) + ",\"text\":" + Util.js(new String(b, "UTF-8")) + "}";
            } catch (Exception e) { t = "{}"; } catch (OutOfMemoryError e) { t = "{}"; }
            final String x = t;
            h.post(new Runnable() { public void run() { inText = x; flushIn(); } });
        } });
    }

    private void flushIn() { if (ready && inMedia != null) { ev("media", inMedia); inMedia = null; } if (ready && inText != null) { if (!ev("file", inText)) ev("file", "{}"); inText = null; } }

    private void open(String u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (RuntimeException e) { ev("toast", Util.js("No hay ninguna app para abrir esto")); }
    }

    // ---------- lo que la interfaz puede pedir ----------
    final class Bridge {
        private File f(String n) { return new File(new File(getFilesDir(), "data"), n.replaceAll("[^A-Za-z0-9._-]", "_")); }

        @JavascriptInterface public String read(String n) { return Util.read(f(n)); }
        @JavascriptInterface public boolean write(String n, String s) { try { return Util.write(f(n), s.getBytes("UTF-8")); } catch (UnsupportedEncodingException e) { return false; } }
        @JavascriptInterface public void del(String n) { f(n).delete(); }
        @JavascriptInterface public String list() { String[] l = new File(getFilesDir(), "data").list(); return l == null ? "" : join(l); }
        private String join(String[] l) { StringBuilder b = new StringBuilder(); for (String s : l) if (!s.contains(".tmp")) b.append(b.length() > 0 ? "\n" : "").append(s); return b.toString(); }

        @JavascriptInterface public void http(final String id, final String url, final String body) {
            net.execute(new Runnable() { public void run() {
                int st = 0; String t = "";
                HttpURLConnection c = null;
                try {
                    if (!url.startsWith("https://")) throw new IOException("solo https");
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(10000); c.setReadTimeout(60000);
                    c.setRequestProperty("User-Agent", Tiles.UA);
                    c.setRequestProperty("Accept", "*/*");
                    if (body != null && body.length() > 0) {
                        c.setDoOutput(true);
                        c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded; charset=UTF-8");
                        OutputStream o = c.getOutputStream(); o.write(body.getBytes("UTF-8")); o.close();
                    }
                    st = c.getResponseCode();
                    InputStream in = st < 400 ? c.getInputStream() : c.getErrorStream();
                    if (in != null) t = new String(Util.bytes(in), "UTF-8");
                } catch (Exception e) { st = 0; t = String.valueOf(e.getMessage()); } catch (OutOfMemoryError e) { st = 0; t = "sin memoria"; }
                finally { if (c != null) c.disconnect(); }
                boolean ok = false;
                try { ok = ev("http", "{\"id\":" + Util.js(id) + ",\"st\":" + st + ",\"t\":" + Util.js(t) + "}"); } catch (OutOfMemoryError e) { t = ""; }
                if (!ok) ev("http", "{\"id\":" + Util.js(id) + ",\"st\":0,\"t\":\"\"}");
            } });
        }

        @JavascriptInterface public boolean hasPerm() { return can(Manifest.permission.ACCESS_FINE_LOCATION); }
        @JavascriptInterface public void askPerm() {
            h.post(new Runnable() { public void run() {
                List<String> l = new ArrayList<String>(Arrays.asList(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION));
                if (Build.VERSION.SDK_INT >= 33) l.add("android.permission.POST_NOTIFICATIONS");
                requestPermissions(l.toArray(new String[0]), 5);
            } });
        }
        @JavascriptInterface public boolean gpsOn() { try { return lm.isProviderEnabled(LocationManager.GPS_PROVIDER); } catch (RuntimeException e) { return false; } }
        @JavascriptInterface public void settings(final String which) {
            h.post(new Runnable() { public void run() {
                Intent i = new Intent(which.equals("gps") ? Settings.ACTION_LOCATION_SOURCE_SETTINGS : which.equals("bat") ? "android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS" : Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                if (which.equals("app")) i.setData(Uri.fromParts("package", getPackageName(), null));
                try { startActivity(i); } catch (RuntimeException e) { try { startActivity(new Intent(Settings.ACTION_SETTINGS)); } catch (RuntimeException x) { ev("toast", Util.js("Abre los ajustes del móvil a mano")); } }
            } });
        }
        @JavascriptInterface public void watch(final boolean on) { h.post(new Runnable() { public void run() { MainActivity.this.watch(on); } }); }

        @JavascriptInterface public boolean start(String json) {
            if (TrackService.me != null || !hasPerm()) return false;
            TrackService.clear(MainActivity.this);
            try { if (!Util.write(TrackService.headFile(MainActivity.this), json.getBytes("UTF-8"))) return false; } catch (UnsupportedEncodingException e) { return false; }
            return launch();
        }
        /** Continúa una grabación que se quedó a medias */
        @JavascriptInterface public boolean launch() {
            Intent i = new Intent(MainActivity.this, TrackService.class);
            try { Context.class.getMethod("startForegroundService", Intent.class).invoke(MainActivity.this, i); return true; }
            catch (NoSuchMethodException e) { startService(i); return true; }
            catch (Exception e) { return false; }
        }
        @JavascriptInterface public void pause(final boolean p) { h.post(new Runnable() { public void run() { if (TrackService.me != null) { if (p) TrackService.me.pause(); else TrackService.me.resume(); } } }); }
        @JavascriptInterface public void option(final String k, final boolean v) { h.post(new Runnable() { public void run() { if (TrackService.me != null) TrackService.me.option(k, v); } }); }

        private String onMain(final Callable<String> c) {
            FutureTask<String> t = new FutureTask<String>(c);
            h.post(t);
            try { return t.get(8, TimeUnit.SECONDS); } catch (Exception e) { t.cancel(false); return null; }
        }
        @JavascriptInterface public String state() { return onMain(new Callable<String>() { public String call() { return stateJson(); } }); }
        /** Volver por donde se ha venido, sin dejar de grabar; con null se deja */
        @JavascriptInterface public boolean back(final String json) { return "1".equals(onMain(new Callable<String>() { public String call() { return TrackService.me != null && TrackService.me.back(json) ? "1" : "0"; } })); }
        @JavascriptInterface public String head() { return Util.read(TrackService.headFile(MainActivity.this)); }
        @JavascriptInterface public String track(final int from) { return onMain(new Callable<String>() { public String call() { return TrackService.me == null ? "[]" : TrackService.me.nav.track(from); } }); }
        /** Para el GPS y devuelve el resultado. Los datos en bruto se borran solo cuando la interfaz confirma con discard(). */
        @JavascriptInterface public String stop() {
            if (TrackService.me == null) return saved();
            return onMain(new Callable<String>() { public String call() {
                TrackService s = TrackService.me;
                if (s == null) return saved();
                String r = "{\"state\":" + s.nav.state(s.now()) + ",\"track\":" + s.nav.track(0) + "}";
                s.finish();
                return r;
            } });
        }
        /** Ruta a medias: se rehace con lo que hay en disco, sin encender el GPS y con la hora del último punto */
        private String saved() {
            if (!TrackService.pending(MainActivity.this)) return null;
            JSONObject h; try { h = new JSONObject(String.valueOf(head())); } catch (Exception e) { h = new JSONObject(); }
            Nav n = TrackService.rebuild(MainActivity.this, h);
            return "{\"state\":" + n.state(n.ft) + ",\"track\":" + n.track(0) + "}";
        }
        @JavascriptInterface public void discard() { if (TrackService.me == null) TrackService.clear(MainActivity.this); }

        @JavascriptInterface public boolean tiles(String list) {
            if (tiles.busy) return false;
            tiles.download(list.split("\n"), new Tiles.Progress() { public void at(int d, int t, int f, boolean e) { ev("dl", "{\"d\":" + d + ",\"t\":" + t + ",\"f\":" + f + ",\"end\":" + e + ",\"cancel\":" + tiles.cancel + "}"); } });
            return true;
        }
        @JavascriptInterface public void tilesCancel() { tiles.cancel = true; }
        @JavascriptInterface public void tilesClear() { tiles.clear(); }
        /** ¿Hay mapas guardados de verdad? La copia de Android trae los ajustes a un móvil nuevo, pero no los mapas. */
        @JavascriptInterface public boolean kept() { String[] l = new File(getFilesDir(), "tiles").list(); if (l != null) for (String s : l) if (!s.startsWith("v.txt")) return true; return false; }
        @JavascriptInterface public double tilesBytes() { return tiles.bytes(); }

        @JavascriptInterface public void share(String name, String mime, String text) {
            File d = new File(getCacheDir(), "share");
            File[] old = d.listFiles();
            if (old != null) for (File x : old) x.delete();
            String n = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", " ").trim();
            int dot = n.lastIndexOf('.');
            if (dot > 60) { int k = Character.isHighSurrogate(n.charAt(59)) ? 59 : 60; n = n.substring(0, k).trim() + n.substring(dot); }
            try { if (!Util.write(new File(d, n), text.getBytes("UTF-8"))) { ev("toast", Util.js("No se ha podido preparar el archivo. ¿Queda espacio en el móvil?")); return; } } catch (UnsupportedEncodingException e) { return; }
            final Uri u = new Uri.Builder().scheme("content").authority(getPackageName() + ".share").appendPath(n).build();
            final Intent i = new Intent(Intent.ACTION_SEND).setType(mime).putExtra(Intent.EXTRA_STREAM, u).putExtra(Intent.EXTRA_SUBJECT, n).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri(n, u));
            h.post(new Runnable() { public void run() { startActivity(Intent.createChooser(i, "Compartir")); } });
        }
        @JavascriptInterface public void shareText(final String t) { h.post(new Runnable() { public void run() { try { startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), "Enviar")); } catch (RuntimeException e) { ev("toast", Util.js("No se ha podido enviar")); } } }); }
        @JavascriptInterface public void open(final String u) { if (u.startsWith("https://") || u.startsWith("http://") || u.startsWith("geo:") || u.startsWith("tel:")) h.post(new Runnable() { public void run() { MainActivity.this.open(u); } }); }
        @JavascriptInterface public void pick() {
            h.post(new Runnable() { public void run() {
                try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), 7); }
                catch (ActivityNotFoundException e) { ev("toast", Util.js("No se puede abrir el selector de archivos")); }
            } });
        }
        @JavascriptInterface public void shoot(final boolean video) { h.post(new Runnable() { public void run() { MainActivity.this.shoot(video); } }); }
        @JavascriptInterface public String mediaGet(String n) { return Media.b64(MainActivity.this, n); }
        @JavascriptInterface public boolean mediaPut(String n, String b64) { return Media.put(MainActivity.this, n, b64); }
        @JavascriptInterface public void mediaClean(final String keep) { net.execute(new Runnable() { public void run() { Media.clean(MainActivity.this, keep); } }); }
        /** Enseña un vídeo con el reproductor del móvil, o manda una foto o un vídeo a otra app */
        @JavascriptInterface public void media(final String n, final boolean send) {
            final File f = Media.file(MainActivity.this, n);
            if (f == null || !f.exists()) { ev("toast", Util.js("Ya no está en este móvil")); return; }
            final Uri u = Media.uri(MainActivity.this, "m", n); final String t = n.endsWith(".mp4") ? "video/mp4" : "image/jpeg";
            final Intent i = send ? new Intent(Intent.ACTION_SEND).setType(t).putExtra(Intent.EXTRA_STREAM, u) : new Intent(Intent.ACTION_VIEW).setDataAndType(u, t);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).setClipData(ClipData.newRawUri("", u));
            h.post(new Runnable() { public void run() { try { startActivity(send ? Intent.createChooser(i, "Enviar") : i); } catch (RuntimeException e) { ev("toast", Util.js(send ? "No se ha podido enviar" : "No hay ninguna app para ver vídeos")); } } });
        }
        @JavascriptInterface public void awake(final boolean on) { h.post(new Runnable() { public void run() { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); } }); }
        @JavascriptInterface public boolean night() { return MainActivity.this.night(); }
        @JavascriptInterface public void theme(final String m) { getSharedPreferences("look", 0).edit().putString("theme", m).apply(); h.post(new Runnable() { public void run() { look(); } }); }
        @JavascriptInterface public String version() { return "{\"vc\":" + Update.code(MainActivity.this) + ",\"v\":" + Util.js(Update.name(MainActivity.this)) + "}"; }
        @JavascriptInterface public void update(final String v, final String sha) {
            if (TrackService.me != null) { ev("up", "{\"err\":\"Termina antes la ruta\"}"); return; }
            net.execute(new Runnable() { public void run() {
                String r = Update.get(MainActivity.this, v, sha, new Update.Progress() { public void at(int k) { ev("up", "{\"p\":" + k + "}"); } });
                if (r != null) ev("up", "{\"err\":" + Util.js(r) + "}"); else h.post(new Runnable() { public void run() { if (visible) install(); else ev("up", "{\"ok\":1}"); } });
            } });
        }
        @JavascriptInterface public String crash() { File c = new File(getFilesDir(), "crash.txt"); String s = Util.read(c); c.delete(); return s; }
    }
}
