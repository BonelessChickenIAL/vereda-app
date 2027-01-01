package es.vereda.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Mapas del IGN: se piden una vez y se quedan guardados en el móvil. */
final class Tiles {
    static final String UA = "Vereda/1.0 (app personal de senderismo; Android)";
    private final File keep, cache;
    volatile boolean cancel;
    volatile boolean busy;
    private volatile long slow;

    Tiles(Context c) { keep = new File(c.getFilesDir(), "tiles"); cache = new File(c.getCacheDir(), "tiles"); }

    private volatile String vt;
    private long vtAt;

    /** La dirección del mapa vectorial cambia con cada actualización semanal: se consulta una vez al día. */
    private synchronized String vector() {
        long now = System.currentTimeMillis();
        if (vt != null && now - vtAt < 86400000L) return vt;
        File f = new File(keep, "v.txt");
        if (vt == null) vt = Util.read(f);
        if (vt != null && now - f.lastModified() < 86400000L) { vtAt = f.lastModified(); return vt; }
        try {
            String t = new org.json.JSONObject(new String(fetch("https://tiles.openfreemap.org/planet", 6000, 'j'), "UTF-8")).getJSONArray("tiles").getString(0);
            if (t.startsWith("https://")) { vt = t; vtAt = now; Util.write(f, t.getBytes("UTF-8")); }
        } catch (Exception e) { if (vt != null) vtAt = now - 86400000L + 300000L; } // sin red: se reintenta en 5 minutos
        return vt;
    }

    private String url(String layer, int z, int x, int y) throws IOException {
        if (layer.equals("v")) {
            String t = vector();
            if (t == null) throw new IOException("sin mapa");
            return t.replace("{z}", "" + z).replace("{x}", "" + x).replace("{y}", "" + y);
        }
        if (layer.equals("f")) return "https://vt-fedme.idee.es/vt.senderogr,vt.senderopr,vt.senderosl/" + z + "/" + x + "/" + y + ".pbf"; // senderos homologados, FEDME e IGN
        if (layer.equals("d")) return "https://tiles.mapterhorn.com/" + z + "/" + x + "/" + y + ".webp";
        String q = "&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix=" + z + "&TileCol=" + x + "&TileRow=" + y;
        if (layer.equals("mtn")) return "https://www.ign.es/wmts/mapa-raster?layer=MTN" + q;
        if (layer.equals("sat")) return "https://www.ign.es/wmts/pnoa-ma?layer=OI.OrthoimageCoverage" + q;
        throw new IOException("capa desconocida");
    }

    private static boolean ok(String layer) { return layer.equals("v") || layer.equals("f") || layer.equals("d") || layer.equals("mtn") || layer.equals("sat"); }

    static byte[] fetch(String u, int timeout, char kind) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(u).openConnection();
        h.setConnectTimeout(timeout); h.setReadTimeout(timeout * 2);
        h.setRequestProperty("User-Agent", UA);
        try {
            if (kind == 'f' && h.getResponseCode() == 204) return new byte[0];
            if (h.getResponseCode() != 200) throw new IOException("HTTP " + h.getResponseCode());
            byte[] b = Util.bytes(h.getInputStream());
            boolean ok = kind == 'v' || kind == 'f' ? b.length == 0 || b[0] == 0x1A : kind == 'j' ? b.length > 0 && b[0] == '{' : b.length > 40 && ((b[0] & 255) == 0xFF && (b[1] & 255) == 0xD8 || (b[0] & 255) == 0x89 && b[1] == 'P' || b[0] == 'R' && b[1] == 'I');
            if (!ok) throw new IOException("no es imagen");
            return b;
        } finally { h.disconnect(); }
    }

    /** path = capa/z/x/y */
    byte[] get(String path) {
        String[] p = path.split("/");
        if (p.length != 4 || !ok(p[0])) return null;
        int z, x, y;
        try { z = Integer.parseInt(p[1]); x = Integer.parseInt(p[2]); y = Integer.parseInt(p[3]); } catch (NumberFormatException e) { return null; }
        byte[] b = local(p[0], z, x, y);
        boolean fe = p[0].equals("f");
        if (b != null && !(fe && System.currentTimeMillis() - new File(cache, path).lastModified() > 60 * 86400000L)) return b;
        if (fe) try { // otro servidor, más lento: sus fallos no cuentan para el mapa
            byte[] n = fetch(url("f", z, x, y), 12000, 'f');
            Util.write(new File(cache, path), n);
            return n;
        } catch (Exception e) { return b; }
        long at = System.currentTimeMillis();
        try {
            if (at >= slow && at < slow + 6000) throw new IOException("sin cobertura");
            b = fetch(url(p[0], z, x, y), 5000, p[0].charAt(0));
            Util.write(new File(cache, path), b);
            return b;
        } catch (Exception e) { if (System.currentTimeMillis() - at > 3000) slow = System.currentTimeMillis(); return p[0].length() == 1 ? null : parent(p[0], z, x, y); }
    }

    private byte[] local(String l, int z, int x, int y) {
        String s = l + "/" + z + "/" + x + "/" + y;
        File f = new File(keep, s);
        if (!f.exists()) f = new File(cache, s);
        if (!f.exists()) return null;
        try { return Util.bytes(new FileInputStream(f)); } catch (IOException e) { return null; }
    }

    /** Sin cobertura y sin esa tesela: se amplía la del nivel anterior que sí esté guardada. */
    private byte[] parent(String l, int z, int x, int y) {
        for (int k = 1; k <= 5 && z - k > 4; k++) {
            byte[] b = local(l, z - k, x >> k, y >> k);
            if (b == null) continue;
            Bitmap src = BitmapFactory.decodeByteArray(b, 0, b.length);
            if (src == null) continue;
            int s = src.getWidth() >> k;
            if (s < 1) return null;
            Bitmap cut = Bitmap.createBitmap(src, (x & ((1 << k) - 1)) * s, (y & ((1 << k) - 1)) * s, s, s);
            Bitmap big = Bitmap.createScaledBitmap(cut, 256, 256, true);
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            big.compress(Bitmap.CompressFormat.JPEG, 85, o);
            return o.toByteArray();
        }
        return null;
    }

    interface Progress { void at(int done, int total, int failed, boolean end); }

    void download(final String[] list, final Progress cb) {
        cancel = false; busy = true;
        final ExecutorService ex = Executors.newFixedThreadPool(4);
        final AtomicInteger done = new AtomicInteger(), bad = new AtomicInteger();
        for (int i = 0; i < list.length; i++) {
            final String path = list[i];
            ex.execute(new Runnable() { public void run() {
                if (cancel) return;
                String[] p = path.split("/");
                File f = new File(keep, path);
                if (p.length == 4 && ok(p[0]) && !f.exists()) {
                    File c = new File(cache, path);
                    byte[] b = null;
                    try { if (c.exists()) b = Util.bytes(new FileInputStream(c)); } catch (IOException e) { b = null; }
                    for (int k = 0; b == null && k < 3 && !cancel; k++) {
                        try { b = fetch(url(p[0], Integer.parseInt(p[1]), Integer.parseInt(p[2]), Integer.parseInt(p[3])), 8000, p[0].charAt(0)); }
                        catch (Exception e) { try { Thread.sleep(700 * (k + 1)); } catch (InterruptedException x) { return; } }
                    }
                    if (b == null || !Util.write(f, b)) bad.incrementAndGet();
                }
                int d = done.incrementAndGet();
                if (d % 5 == 0) cb.at(d, list.length, bad.get(), false);
            } });
        }
        ex.shutdown();
        new Thread() { public void run() {
            try { ex.awaitTermination(2, TimeUnit.HOURS); } catch (InterruptedException e) { cancel = true; }
            busy = false;
            cb.at(done.get(), list.length, bad.get(), true);
        } }.start();
    }

    private static long size(File f) {
        if (f.isFile()) return f.length();
        long s = 0; File[] l = f.listFiles();
        if (l != null) for (File x : l) s += size(x);
        return s;
    }

    private static void wipe(File f) { File[] l = f.listFiles(); if (l != null) for (File x : l) wipe(x); f.delete(); }

    long bytes() { return size(keep) + size(cache); }
    void clear() { wipe(keep); wipe(cache); }

    /** Lo visto de paso no debe crecer sin límite. */
    void trim() { if (size(cache) > 150L << 20) wipe(cache); }
}
