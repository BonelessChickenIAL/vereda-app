package es.vereda.app;

import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Versiones nuevas. Baja el APK del proyecto en GitHub, comprueba que es el anunciado y se lo pasa al instalador de Android.
 * La dirección va fija aquí, y Android solo lo instala encima si lleva la misma firma.
 */
final class Update {
    private Update() {}
    static String SRC = "https://raw.githubusercontent.com/BonelessChickenIAL/vereda-app/main/descargas/versiones/Vereda-";
    static final String MIME = "application/vnd.android.package-archive";
    static final int MAX = 80 << 20;

    interface Progress { void at(int pct); }

    static File file(Context c) { return new File(new File(c.getFilesDir(), "up"), "Vereda.apk"); }

    static int code(Context c) { try { return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionCode; } catch (Exception e) { return 0; } }
    static String name(Context c) { try { return String.valueOf(c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName); } catch (Exception e) { return ""; } }

    static String sha(File f) throws Exception {
        MessageDigest m = MessageDigest.getInstance("SHA-256");
        InputStream in = new FileInputStream(f);
        try { byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) m.update(b, 0, n); } finally { in.close(); }
        StringBuilder s = new StringBuilder();
        for (byte x : m.digest()) s.append(Character.forDigit((x >> 4) & 15, 16)).append(Character.forDigit(x & 15, 16));
        return s.toString();
    }

    /** Deja el APK listo para instalar. Devuelve null si ha ido bien, o lo que hay que decirle al usuario. */
    static synchronized String get(Context c, String v, String sha, Progress p) {
        if (v == null || !v.matches("\\d{1,3}(\\.\\d{1,3}){1,2}") || sha == null || !sha.matches("[0-9a-f]{64}")) return "Esa versión no es válida";
        File f = file(c), t = new File(f.getPath() + ".part");
        try {
            if (!f.exists() || !sha.equals(sha(f))) {
                f.delete(); f.getParentFile().mkdirs();
                HttpURLConnection h = (HttpURLConnection) new URL(SRC + v + ".apk").openConnection();
                h.setConnectTimeout(15000); h.setReadTimeout(30000); h.setRequestProperty("User-Agent", Tiles.UA);
                h.setRequestProperty("Accept-Encoding", "identity");
                try {
                    if (h.getResponseCode() != 200) return "No se ha podido descargar. Prueba más tarde.";
                    int all = h.getContentLength(), d = 0, last = -1;
                    if (all > MAX) return "No se ha podido descargar. Prueba más tarde.";
                    InputStream in = h.getInputStream(); FileOutputStream o = new FileOutputStream(t);
                    try {
                        byte[] b = new byte[32768]; int n;
                        while ((n = in.read(b)) > 0) {
                            d += n; if (d > MAX) throw new IOException("demasiado grande");
                            o.write(b, 0, n);
                            int k = all > 0 ? (int) (d * 100L / all) : 0;
                            if (k != last) { last = k; p.at(k); }
                        }
                        o.getFD().sync();
                    } finally { o.close(); in.close(); }
                } finally { h.disconnect(); }
                if (!sha.equals(sha(t))) return "La descarga ha llegado mal. Prueba otra vez.";
                if (!t.renameTo(f)) return "No se ha podido guardar. ¿Queda espacio en el móvil?";
            }
            PackageInfo i = c.getPackageManager().getPackageArchiveInfo(f.getPath(), 0);
            if (i == null || !c.getPackageName().equals(i.packageName) || i.versionCode <= code(c)) { f.delete(); return "Esa descarga no sirve para actualizar"; }
            return null;
        } catch (Exception e) { return "No se ha podido descargar. Revisa la conexión y el espacio."; }
        finally { t.delete(); }
    }

    /** Desde Android 8 hay que dar permiso a cada app que instala otras. */
    static boolean allowed(Context c) {
        try { return (Boolean) PackageManager.class.getMethod("canRequestPackageInstalls").invoke(c.getPackageManager()); } catch (Exception e) { return true; }
    }

    static Intent install(Context c) {
        android.net.Uri u = Media.uri(c, "up", "Vereda.apk");
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, MIME).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri("", u));
        return i;
    }

    /** Ya instalada, la descarga sobra. */
    static void clean(Context c) {
        File f = file(c);
        if (!f.exists()) return;
        PackageInfo i = c.getPackageManager().getPackageArchiveInfo(f.getPath(), 0);
        if (i == null || i.versionCode <= code(c)) f.delete();
    }
}
