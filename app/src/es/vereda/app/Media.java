package es.vereda.app;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.util.Base64;
import java.io.*;
import java.util.*;

/** Fotos y vídeos de las notas. Las hace la cámara del móvil; aquí se encogen y se guardan dentro de la app. */
final class Media {
    private Media() {}
    static final String NAME = "m\\d{10,17}\\.(jpg|mp4)";
    static File dir(Context c) { return new File(c.getFilesDir(), "media"); }
    static File cam(Context c, boolean video) { return new File(new File(c.getFilesDir(), "cam"), video ? "video.mp4" : "foto.jpg"); }
    static File file(Context c, String n) { return n != null && n.matches(NAME) ? new File(dir(c), n) : null; }
    static File small(Context c, String n) { return n != null && n.matches(NAME) ? new File(dir(c), "s_" + n + ".jpg") : null; }
    static String fresh(boolean video) { return "m" + System.currentTimeMillis() + (100 + new Random().nextInt(900)) + (video ? ".mp4" : ".jpg"); }

    static Bitmap decode(String path, int max) {
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true; BitmapFactory.decodeFile(path, o);
        int big = Math.max(o.outWidth, o.outHeight), k = 1;
        if (big <= 0) return null;
        while (big / (k * 2) >= max) k *= 2;
        o = new BitmapFactory.Options(); o.inSampleSize = k;
        Bitmap b = BitmapFactory.decodeFile(path, o);
        if (b == null) return null;
        int turn = 0;
        try { int e = new ExifInterface(path).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1); turn = e == 6 ? 90 : e == 3 ? 180 : e == 8 ? 270 : 0; } catch (IOException e) { turn = 0; }
        return fit(b, max, turn);
    }

    static Bitmap fit(Bitmap b, int max, int turn) {
        float s = Math.min(1f, max / (float) Math.max(b.getWidth(), b.getHeight()));
        if (s == 1f && turn == 0) return b;
        Matrix m = new Matrix(); m.postScale(s, s); m.postRotate(turn);
        return Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
    }

    static boolean jpg(Bitmap b, File f, int q) { ByteArrayOutputStream o = new ByteArrayOutputStream(); return b.compress(Bitmap.CompressFormat.JPEG, q, o) && Util.write(f, o.toByteArray()); }

    /** Guarda la foto encogida y sin los datos de la cámara (ni lugar ni modelo). */
    static boolean photo(Context c, String path, String n) {
        Bitmap b = decode(path, 1600);
        return b != null && jpg(b, file(c, n), 80) && jpg(fit(b, 320, 0), small(c, n), 78);
    }

    /** Lo que ha dejado la cámara pasa a la carpeta de la app. Devuelve el nombre, o null si no hay nada que sirva. */
    static String take(Context c, boolean video, Uri other) {
        File f = cam(c, video);
        String n = fresh(video);
        try {
            if (f.length() == 0 && other != null) { // hay cámaras que lo guardan donde quieren
                f.getParentFile().mkdirs();
                InputStream in = c.getContentResolver().openInputStream(other);
                if (in != null) { OutputStream o = new FileOutputStream(f); try { byte[] b = new byte[65536]; int k; while ((k = in.read(b)) > 0) o.write(b, 0, k); } finally { o.close(); in.close(); } }
            }
            if (f.length() == 0) return null;
            if (!video) return photo(c, f.getPath(), n) ? n : null;
            dir(c).mkdirs();
            MediaMetadataRetriever r = new MediaMetadataRetriever();
            try { r.setDataSource(f.getPath()); Bitmap b = r.getFrameAtTime(0); if (b != null) jpg(fit(b, 320, 0), small(c, n), 78); } catch (RuntimeException e) { /* sin miniatura */ } finally { try { r.release(); } catch (Exception e) { /* ya cerrado */ } }
            return f.renameTo(file(c, n)) ? n : null;
        } catch (Exception e) { return null; } catch (OutOfMemoryError e) { return null; }
        finally { f.delete(); }
    }

    static String b64(Context c, String n) {
        File f = file(c, n);
        if (f == null || !n.endsWith(".jpg") || !f.exists() || f.length() > 3 << 20) return null;
        try { return Base64.encodeToString(Util.bytes(new FileInputStream(f)), Base64.NO_WRAP); } catch (IOException e) { return null; } catch (OutOfMemoryError e) { return null; }
    }

    /** Foto que llega de un amigo: solo se guarda si de verdad es una imagen. */
    static boolean put(Context c, String n, String d) {
        File f = file(c, n);
        if (f == null || !n.endsWith(".jpg") || d == null || d.length() > 5 << 20) return false;
        if (f.exists()) return true;
        File t = new File(c.getCacheDir(), "llega" + Thread.currentThread().getId() + ".jpg");
        try { return Util.write(t, Base64.decode(d, Base64.DEFAULT)) && photo(c, t.getPath(), n); } catch (IllegalArgumentException e) { return false; } catch (OutOfMemoryError e) { return false; } finally { t.delete(); }
    }

    /** Borra lo que ya no usa ninguna nota. Lo de hoy no se toca, por si hay una nota a medio escribir. */
    static int clean(Context c, String keep) {
        Set<String> k = new HashSet<String>(Arrays.asList(keep.split("\n")));
        File[] l = dir(c).listFiles(); int x = 0;
        if (l != null) for (File f : l) { String n = f.getName(); if (n.startsWith("s_")) n = n.substring(2, Math.max(2, n.length() - 4)); if (!k.contains(n) && System.currentTimeMillis() - f.lastModified() > 86400000L && f.delete()) x++; }
        return x;
    }

    static Uri uri(Context c, String folder, String n) { return new Uri.Builder().scheme("content").authority(c.getPackageName() + ".share").appendPath(folder).appendPath(n).build(); }
    static final int RW = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
}
