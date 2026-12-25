package es.vereda.app;

import java.io.*;

final class Util {
    private Util() {}

    static byte[] bytes(InputStream in) throws IOException { return bytes(in, 40 << 20); }

    static byte[] bytes(InputStream in, int max) throws IOException {
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            int n;
            while ((n = in.read(b)) > 0) { if (o.size() + n > max) throw new IOException("demasiado grande"); o.write(b, 0, n); }
            return o.toByteArray();
        } finally { in.close(); }
    }

    static String read(File f) {
        try { return f.exists() ? new String(bytes(new FileInputStream(f)), "UTF-8") : null; } catch (IOException e) { return null; }
    }

    /** Escritura segura: primero a un temporal y luego se renombra, para no perder datos si se corta. */
    static boolean write(File f, byte[] d) {
        File t = new File(f.getPath() + ".tmp" + Thread.currentThread().getId());
        try {
            f.getParentFile().mkdirs();
            FileOutputStream o = new FileOutputStream(t);
            try { o.write(d); o.getFD().sync(); } finally { o.close(); }
            return t.renameTo(f);
        } catch (IOException e) { t.delete(); return false; }
    }

    static String js(String s) { return s == null ? "null" : org.json.JSONObject.quote(s).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"); }
}
