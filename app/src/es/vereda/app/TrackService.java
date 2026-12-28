package es.vereda.app;

import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.location.*;
import android.os.*;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.media.AudioManager;
import java.io.*;
import java.util.ArrayList;
import java.util.Locale;
import org.json.JSONObject;

/** Graba y guía con la pantalla apagada. Todo se va escribiendo en disco: si el móvil cierra la app, no se pierde nada. */
public final class TrackService extends Service implements LocationListener {
    interface Listener { void onState(); }

    static TrackService me;
    static Listener listener;
    static final String CH = "ruta";

    Nav nav = new Nav();
    JSONObject head = new JSONObject();
    private LocationManager lm;
    private PowerManager.WakeLock wl;
    private TextToSpeech tts;
    private boolean ttsReady;
    private Writer log;
    private long lastNote;
    private final Handler h = new Handler(Looper.getMainLooper());

    static File headFile(Context c) { return new File(c.getFilesDir(), "rec/head.json"); }
    static File logFile(Context c) { return new File(c.getFilesDir(), "rec/fixes.csv"); }
    static boolean pending(Context c) { return headFile(c).exists(); }

    static void clear(Context c) { headFile(c).delete(); logFile(c).delete(); ((NotificationManager) c.getSystemService(NOTIFICATION_SERVICE)).cancel(1); }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent i, int f, int id) {
        try {
            startForeground(1, note(text()));
        } catch (RuntimeException e) { // Android no deja arrancar el GPS desde segundo plano: se recupera al abrir la app
            if (me != null) return START_STICKY;
            if (listener != null) listener.onState();
            else if (pending(this)) try { head.put("name", "La grabación se ha parado"); ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(1, note("Toca aquí para continuarla. Lo andado está guardado.")); } catch (Exception x) { /* sin permiso de avisos */ }
            stopSelf(); return START_NOT_STICKY;
        }
        if (me != null) { lastNote = 0; changed(); return START_STICKY; }
        if (!pending(this)) { stopSelf(); return START_NOT_STICKY; }
        me = this;
        load();
        try {
            log = new BufferedWriter(new OutputStreamWriter(new FileOutputStream(logFile(this), true), "UTF-8"));
        } catch (IOException e) { log = null; }
        wl = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vereda:ruta");
        wl.acquire(20 * 3600 * 1000L);
        lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        try { lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1500, 0, this, Looper.getMainLooper()); }
        catch (SecurityException e) { say("!Falta el permiso de ubicación."); }
        catch (IllegalArgumentException e) { say("!Este móvil no tiene GPS."); }
        voice();
        tick();
        changed();
        return START_STICKY;
    }

    /** Al volver a la app: Android vuelve a dar acceso al GPS con la pantalla apagada si el servicio se había rearrancado solo. */
    void again() { try { startForeground(1, note(text())); } catch (RuntimeException e) { /* sigue como estaba */ } }

    private volatile String ut;
    private String late;

    private void voice() {
        ttsReady = false;
        tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() { public void onInit(int s) {
            if (s != TextToSpeech.SUCCESS || tts == null) return;
            int r = tts.setLanguage(new Locale("es", "ES"));
            ttsReady = r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED;
            tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                public void onStart(String u) {}
                public void onDone(String u) { if (u.equals(ut)) quiet(); }
                public void onError(String u) { if (u.equals(ut)) quiet(); }
            });
            if (late != null) { String s1 = late; late = null; if (ttsReady) speak(s1, false); }
        } });
    }

    private final AudioManager.OnAudioFocusChangeListener focus = new AudioManager.OnAudioFocusChangeListener() { public void onAudioFocusChange(int c) {} };

    private void quiet() { ((AudioManager) getSystemService(AUDIO_SERVICE)).abandonAudioFocus(focus); }

    private void load() {
        try { head = new JSONObject(String.valueOf(Util.read(headFile(this)))); } catch (Exception e) { head = new JSONObject(); }
        nav = rebuild(this, head);
    }

    /** Rehace lo andado con lo que hay en disco */
    static Nav rebuild(Context c, JSONObject head) {
        Nav nav = new Nav();
        try { nav.setRoute(head.optString("pts"), head.optString("cues")); } catch (RuntimeException e) { nav = new Nav(); }
        String s = Util.read(logFile(c));
        if (s != null) for (String l : s.split("\n")) if (l.startsWith("B,")) swap(nav, head, l); else replay(nav, l);
        nav.say.clear();
        return nav;
    }

    /** B,hora,n: desde ahí se vuelve por el rastro n, o con -1 se sigue otra vez la ruta de antes */
    private static void swap(Nav nav, JSONObject head, String l) {
        try {
            String[] p = l.split(",");
            JSONObject b = p.length < 3 || p[2].equals("-1") ? null : head.optJSONObject("b" + p[2]);
            nav.swap((b == null ? head : b).optString("pts"), (b == null ? head : b).optString("cues"), b != null);
        } catch (RuntimeException e) { /* última línea a medias tras un corte */ }
    }

    /** json: {pts, cues, view} de la vuelta, o null para dejar de volver */
    boolean back(String json) {
        try {
            int n = json == null ? -1 : head.optInt("bn", 0);
            if (n >= 0) { head.put("b" + n, new JSONObject(json)); head.put("bn", n + 1); }
            head.put("bk", n);
            if (!Util.write(headFile(this), head.toString().getBytes("UTF-8"))) return false;
            String l = "B," + now() + "," + n;
            put(l); swap(nav, head, l);
        } catch (Exception e) { return false; }
        for (String s : new ArrayList<String>(nav.say)) say(s);
        nav.say.clear(); lastNote = 0; changed();
        return true;
    }

    static void replay(Nav nav, String l) {
        try {
            String[] p = l.split(",");
            long t = Long.parseLong(p[1]);
            if (p[0].equals("P")) nav.pause(t);
            else if (p[0].equals("R")) nav.resume(t);
            else if (p[0].equals("F") && p.length == 8) nav.fix(t, d(p[2]), d(p[3]), d(p[4]), d(p[5]), d(p[6]), d(p[7]));
        } catch (RuntimeException e) { /* última línea a medias tras un corte */ }
    }

    private static double d(String s) { return Double.parseDouble(s); }

    private void put(String l) { if (log != null) try { log.write(l + "\n"); log.flush(); } catch (IOException e) { /* disco lleno: se sigue en memoria */ } }

    @Override public void onLocationChanged(Location l) {
        long t = now();
        double alt = l.hasAltitude() ? l.getAltitude() : Double.NaN, acc = l.hasAccuracy() ? l.getAccuracy() : 30;
        double brg = l.hasBearing() ? l.getBearing() : -1, spd = l.hasSpeed() ? l.getSpeed() : 0;
        put(String.format(Locale.US, "F,%d,%.7f,%.7f,%s,%.1f,%.2f,%.1f", t, l.getLatitude(), l.getLongitude(), Double.isNaN(alt) ? "NaN" : String.format(Locale.US, "%.1f", alt), acc, spd, brg));
        nav.fix(t, l.getLatitude(), l.getLongitude(), alt, acc, spd, brg);
        for (String s : new ArrayList<String>(nav.say)) say(s);
        nav.say.clear();
        changed();
    }

    // reloj que no se mueve aunque se cambie la hora del móvil
    private final long base = System.currentTimeMillis() - SystemClock.elapsedRealtime();
    long now() { return base + SystemClock.elapsedRealtime(); }

    void pause() { long t = now(); put("P," + t); nav.pause(t); changed(); }
    void resume() { long t = now(); put("R," + t); nav.resume(t); changed(); }

    void say(String s) {
        boolean hard = s.startsWith("!");
        if (hard) s = s.substring(1);
        if (head.optBoolean("vibrate", true)) {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v != null) v.vibrate(hard ? new long[]{0, 500, 200, 500, 200, 500} : new long[]{0, 250}, -1);
        }
        if (head.optBoolean("voice", true) && ttsReady) speak(s, true);
    }

    private void speak(String s, boolean again) {
            ut = "v" + System.nanoTime();
            ((AudioManager) getSystemService(AUDIO_SERVICE)).requestAudioFocus(focus, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
            if (tts.speak(s, TextToSpeech.QUEUE_ADD, null, ut) == TextToSpeech.SUCCESS) return;
            quiet();
            if (again) { late = s; tts.shutdown(); voice(); }
    }

    void option(String k, boolean v) { try { head.put(k, v); Util.write(headFile(this), head.toString().getBytes("UTF-8")); } catch (Exception e) { /* no crítico */ } }

    private void changed() {
        long n = SystemClock.elapsedRealtime();
        if (n - lastNote > 5000) {
            lastNote = n;
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).notify(1, note(text()));
        }
        if (listener != null) listener.onState();
    }

    private String text() {
            String s = nav.ft == 0 ? "Buscando señal GPS…" : Nav.km(nav.dist) + " andados";
            if (nav.paused) s = "En pausa · " + s;
            else if (nav.off) s = "Fuera de la ruta · el camino está a " + Nav.meters(nav.offDist);
            else if (nav.hasRoute() && nav.joined) s += (nav.ret ? " · de vuelta, faltan " : " · faltan ") + Nav.km(nav.left());
            return s;
    }

    private void tick() { h.postDelayed(new Runnable() { public void run() { if (me == TrackService.this) { changed(); tick(); } } }, 5000); }

    private Notification note(String text) {
        Notification.Builder b = new Notification.Builder(this);
        try { // canales de aviso (Android 8+), por reflexión para compilar con un SDK antiguo
            Class<?> c = Class.forName("android.app.NotificationChannel");
            Object ch = c.getConstructor(String.class, CharSequence.class, int.class).newInstance(CH, "Ruta en marcha", 2);
            NotificationManager.class.getMethod("createNotificationChannel", c).invoke(getSystemService(NOTIFICATION_SERVICE), ch);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(b, CH);
        } catch (Exception e) { /* Android anterior */ }
        Intent i = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        String name = head.optString("name", "");
        return b.setSmallIcon(R.drawable.ic_note).setContentTitle(name.length() == 0 ? "Vereda está grabando" : name).setContentText(text)
            .setOngoing(true).setAutoCancel(true).setShowWhen(false).setColor(0xFF12513A)
            .setContentIntent(PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build();
    }

    void finish() { shut(); stopForeground(true); stopSelf(); }

    private void shut() {
        if (me != this) return;
        me = null;
        h.removeCallbacksAndMessages(null);
        try { if (lm != null) lm.removeUpdates(this); } catch (SecurityException e) { /* sin permiso ya */ }
        if (wl != null && wl.isHeld()) wl.release();
        if (tts != null) { quiet(); tts.shutdown(); tts = null; ttsReady = false; }
        if (log != null) try { log.close(); } catch (IOException e) { /* ya estaba volcado */ }
    }

    @Override public void onDestroy() { shut(); super.onDestroy(); }
    @Override public void onStatusChanged(String p, int s, Bundle b) {}
    @Override public void onProviderEnabled(String p) {}
    @Override public void onProviderDisabled(String p) { say("!El GPS se ha apagado. Actívalo para seguir grabando."); }
}
