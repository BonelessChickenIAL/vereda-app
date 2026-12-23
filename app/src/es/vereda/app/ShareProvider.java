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

/** Solo da acceso de lectura a los ficheros que el usuario decide compartir (carpeta share). */
public final class ShareProvider extends ContentProvider {
    @Override public boolean onCreate() { return true; }
    private File file(Uri u) { return new File(new File(getContext().getCacheDir(), "share"), new File(String.valueOf(u.getLastPathSegment())).getName()); }
    @Override public String getType(Uri u) { return u.toString().endsWith(".gpx") ? "application/gpx+xml" : "application/octet-stream"; }
    @Override public ParcelFileDescriptor openFile(Uri u, String m) throws FileNotFoundException { return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY); }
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
