package es.vereda.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Da acceso a lo que el usuario decide compartir (share), a las fotos y vídeos que enseña (m), a la actualización descargada (up) y, para escribir, solo al hueco donde la cámara deja su foto (cam). */
public final class ShareProvider extends ContentProvider {
    @Override public boolean onCreate() { return true; }
    private static boolean at(Uri u, String d) { return u.getPathSegments().size() == 2 && d.equals(u.getPathSegments().get(0)); }
    private File file(Uri u) {
        String n = String.valueOf(u.getLastPathSegment());
        if (at(u, "cam")) return Media.cam(getContext(), n.endsWith(".mp4"));
        if (at(u, "up")) return Update.file(getContext());
        if (at(u, "m")) { File f = Media.file(getContext(), n); return f == null ? new File(getContext().getCacheDir(), "nada") : f; }
        return new File(new File(getContext().getCacheDir(), "share"), new File(n).getName());
    }
    @Override public String getType(Uri u) { String s = u.toString(); return s.endsWith(".jpg") ? "image/jpeg" : s.endsWith(".mp4") ? "video/mp4" : s.endsWith(".apk") ? Update.MIME : s.endsWith(".gpx") ? "application/gpx+xml" : "application/octet-stream"; }
    @Override public ParcelFileDescriptor openFile(Uri u, String m) throws FileNotFoundException { return ParcelFileDescriptor.open(file(u), at(u, "cam") ? ParcelFileDescriptor.parseMode(m) : ParcelFileDescriptor.MODE_READ_ONLY); }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        String[] cols = p != null ? p : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        Object[] v = new Object[cols.length];
        File f = file(u);
        for (int i = 0; i < cols.length; i++) v[i] = OpenableColumns.DISPLAY_NAME.equals(cols[i]) ? f.getName() : OpenableColumns.SIZE.equals(cols[i]) ? (Object) f.length() : null;
        MatrixCursor c = new MatrixCursor(cols); c.addRow(v); return c;
    }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
