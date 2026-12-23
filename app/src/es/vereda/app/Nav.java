package es.vereda.app;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** Motor de guiado: distancia recorrida, posición sobre la ruta, desvíos y avisos. Java puro, sin Android. */
public final class Nav {
    private static final double K = Math.PI / 180, RT = 6371008;

    // ruta
    double[] la = new double[0], lo = new double[0], cum = new double[0];
    int[] cd = new int[0];
    char[] ck = new char[0];
    String[] ct = new String[0];
    int[] ann = new int[0];

    // grabación
    final ArrayList<double[]> pts = new ArrayList<double[]>(); // lat, lon, alt, t ; null = corte por pausa
    double dist, up;
    long t0, moving, pausedMs, pauseAt;
    boolean paused;
    private double[] last;
    private double altS = Double.NaN, altRef = Double.NaN;
    private int jumps;

    // última posición
    long ft;
    double flat, flon, falt, facc = 999, fspd, fbrg = -1;

    // sobre la ruta
    boolean joined, off, arrived, reverse, everOff;
    double along, offDist, offBrg, toStart;
    private double maxAlong, sinceMatch, sinceMax, pend, alongAt;
    private double[] prevFix;
    private int offCount, revCount;
    private long offSaid, revSaid;
    private double offSaidDist;

    final List<String> say = new ArrayList<String>(); // avisos pendientes; "!" delante = importante (vibra fuerte)

    static double dist(double a, double b, double c, double d) {
        double x = (d - b) * K * Math.cos((a + c) * K / 2), y = (c - a) * K;
        return Math.sqrt(x * x + y * y) * RT;
    }

    static double bearing(double a, double b, double c, double d) {
        return (Math.atan2((d - b) * Math.cos((a + c) * K / 2), c - a) / K + 360) % 360;
    }

    static double norm(double d) { return ((d + 540) % 360) - 180; }

    /** pts "lat,lon;lat,lon"  ·  cues "metros|tipo|texto" por línea */
    void setRoute(String p, String cues) {
        if (p == null || p.length() == 0) return;
        String[] q = p.split(";");
        int n = q.length;
        la = new double[n]; lo = new double[n]; cum = new double[n];
        for (int i = 0; i < n; i++) {
            int c = q[i].indexOf(',');
            la[i] = Double.parseDouble(q[i].substring(0, c));
            lo[i] = Double.parseDouble(q[i].substring(c + 1));
            cum[i] = i == 0 ? 0 : cum[i - 1] + dist(la[i - 1], lo[i - 1], la[i], lo[i]);
        }
        String[] l = cues == null || cues.length() == 0 ? new String[0] : cues.split("\n");
        cd = new int[l.length]; ck = new char[l.length]; ct = new String[l.length]; ann = new int[l.length];
        for (int i = 0; i < l.length; i++) {
            String[] f = l[i].split("\\|", 3);
            cd[i] = Integer.parseInt(f[0]); ck[i] = f[1].charAt(0); ct[i] = f[2];
        }
    }

    boolean hasRoute() { return la.length > 1; }
    double total() { return hasRoute() ? cum[cum.length - 1] : 0; }

    private double mD, mA, mBLat, mBLon;

    /** Mejor punto de la ruta entre lo y hi metros. pen = metros de penalización por metro de diferencia con lo esperado. */
    private boolean match(double lat, double lon, double from, double to, double expect, double pen) {
        double best = 1e18, cx = Math.cos(lat * K) * K * RT, cy = K * RT;
        boolean ok = false;
        for (int i = 1; i < la.length; i++) {
            if (cum[i] < from || cum[i - 1] > to) continue;
            double ax = (lo[i - 1] - lon) * cx, ay = (la[i - 1] - lat) * cy, bx = (lo[i] - lon) * cx, by = (la[i] - lat) * cy;
            double dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy, seg = cum[i] - cum[i - 1];
            double t = l2 > 0 ? -(ax * dx + ay * dy) / l2 : 0;
            double t0 = seg > 0 ? Math.max(0, (from - cum[i - 1]) / seg) : 0, t1 = seg > 0 ? Math.min(1, (to - cum[i - 1]) / seg) : 1;
            t = Math.max(t0, Math.min(t1, t));
            double px = ax + t * dx, py = ay + t * dy, d = Math.sqrt(px * px + py * py), a = cum[i - 1] + t * seg;
            double s = d + pen * Math.abs(a - expect);
            if (s < best) {
                best = s; mD = d; mA = a; ok = true;
                mBLat = la[i - 1] + t * (la[i] - la[i - 1]); mBLon = lo[i - 1] + t * (lo[i] - lo[i - 1]);
            }
        }
        return ok;
    }

    void pause(long t) { if (!paused) { paused = true; pauseAt = t; } }

    void resume(long t) {
        if (!paused) return;
        paused = false; pausedMs += Math.max(0, t - pauseAt);
        last = null; altS = Double.NaN; altRef = Double.NaN;
        if (pts.size() > 0 && pts.get(pts.size() - 1) != null) pts.add(null);
    }

    void fix(long t, double lat, double lon, double alt, double acc, double spd, double brg) {
        if (t0 == 0) t0 = t;
        ft = t; flat = lat; flon = lon; falt = alt; facc = acc; fspd = spd;
        if (spd > 0.6 && brg >= 0) fbrg = brg;
        if (paused) return;
        if (acc > 35) return; // señal mala: se enseña la posición pero no suma metros ni da avisos

        if (last == null) {
            last = new double[]{lat, lon, t};
            pts.add(new double[]{lat, lon, alt, t});
        } else {
            double d = dist(last[0], last[1], lat, lon), dt = Math.max(0.5, (t - last[2]) / 1000.0);
            if (d / dt > 9 && jumps < 4) { jumps++; return; } // salto imposible a pie
            jumps = 0;
            // parado, el GPS "baila": hace falta un desplazamiento mayor para contarlo
            double min = spd < 0.35 ? Math.max(18, acc * 2) : Math.max(8, Math.min(18, acc * 1.2));
            if (d >= min) {
                pend = d;
                if (d / dt > 0.25) moving += (long) (dt * 1000);
                last = new double[]{lat, lon, t};
                pts.add(new double[]{lat, lon, alt, t});
                climb(alt);
            }
        }
        boolean on0 = joined && !off;
        if (hasRoute()) guide(t, lat, lon, acc);
        if (pend > 0) { // sobre la ruta, los metros se toman del trazado: mucho más exacto que sumar puntos GPS
            double da = Math.abs(along - alongAt);
            dist += on0 && joined && !off && offCount == 0 && da > pend * 0.55 && da < pend * 1.8 ? da : pend;
            alongAt = along; pend = 0;
        }
    }

    private void climb(double alt) {
        if (Double.isNaN(alt) || alt == 0) return;
        altS = Double.isNaN(altS) ? alt : altS + 0.2 * (alt - altS);
        if (Double.isNaN(altRef)) altRef = altS;
        if (altS - altRef >= 8) { up += altS - altRef; altRef = altS; }
        else if (altRef - altS >= 8) altRef = altS;
    }

    private void guide(long t, double lat, double lon, double acc) {
        double L = total(), offTh = Math.max(35, Math.min(60, acc * 1.6));
        double step = prevFix == null ? 0 : dist(prevFix[0], prevFix[1], lat, lon);
        prevFix = new double[]{lat, lon};
        toStart = dist(la[0], lo[0], lat, lon);
        if (!joined) {
            match(lat, lon, 0, L, 0, 0.003);
            offDist = mD; offBrg = bearing(lat, lon, mBLat, mBLon);
            if (mD <= Math.max(25, Math.min(45, acc * 1.3))) {
                joined = true; along = maxAlong = alongAt = mA; off = false; sinceMax = 0;
                for (int i = 0; i < cd.length; i++) if (cd[i] < along) ann[i] = 3;
                say.add("Estás en la ruta. " + (L - along > 1500 ? "Quedan " + km(L - along) + "." : ""));
            }
            return;
        }
        sinceMatch += step; sinceMax += step;
        match(lat, lon, along - 120 - sinceMatch, along + Math.max(200, sinceMatch * 2.5 + 80), along + step, 0.09);
        double d = mD, a = mA, bla = mBLat, blo = mBLon;
        if (a < maxAlong - 25 && d <= offTh) { // parece que retrocede: ¿o es que la ruta vuelve por el mismo camino?
            double back = maxAlong - a;
            if (match(lat, lon, maxAlong, maxAlong + back + 60 + Math.min(sinceMax, 200), maxAlong + back, 0.05) && mD <= Math.min(20, d + 8)) { d = mD; a = mA; bla = mBLat; blo = mBLon; }
        }
        if (d > offTh) { // ¿ha vuelto a la ruta por otro sitio?
            match(lat, lon, 0, L, along, 0.004);
            if (mD < 25) { d = mD; a = mA; bla = mBLat; blo = mBLon; }
            else { match(lat, lon, 0, L, along, 0.0005); d = mD; bla = mBLat; blo = mBLon; }
        }
        offDist = d; offBrg = bearing(lat, lon, bla, blo);
        if (d > offTh) {
            offCount++;
            if (offCount >= 3) {
                boolean first = !off;
                off = true; everOff = true;
                if (first || (t - offSaid > 60000 && d > offSaidDist + 40)) {
                    offSaid = t; offSaidDist = d;
                    say.add("!" + (first ? "Te has salido de la ruta. " : "Te sigues alejando. ") + "El camino está a " + meters(d) + side() + ".");
                }
            }
            return;
        }
        offCount = 0; sinceMatch = 0;
        if (off) { off = false; say.add("Bien, ya estás otra vez en la ruta."); maxAlong = a; sinceMax = 0; }
        // sentido contrario
        if (a > maxAlong) { maxAlong = a; sinceMax = 0; revCount = 0; if (reverse && a > maxAlong - 5) reverse = false; }
        else if (maxAlong - a > 100 && a < along - 1) {
            revCount++;
            if (revCount >= 4 && !reverse) {
                reverse = true;
                if (t - revSaid > 180000) { revSaid = t; say.add("!Ojo, vas en sentido contrario al de la ruta."); }
            }
        } else if (reverse && a > along + 3) { reverse = false; maxAlong = a; sinceMax = 0; }
        if (a < along - 60) for (int i = 0; i < cd.length; i++) if (cd[i] > a + 80) ann[i] = 0;
        along = a;
        if (reverse) return;
        int i = next();
        if (i >= 0) {
            double dd = cd[i] - along;
            boolean voice = ck[i] != 'S' && ck[i] != 'F';
            if (dd <= 16 && (ann[i] & 2) == 0) { ann[i] |= 3; if (voice) say.add("Ahora, " + ct[i] + "."); }
            else if (dd > 28 && dd <= 80 && (ann[i] & 1) == 0) { ann[i] |= 1; if (voice) say.add("En " + meters(dd) + ", " + ct[i] + "."); }
        }
        if (!arrived && L - along < 25 && dist > L * 0.4) { arrived = true; say.add("!Has llegado al final de la ruta. Has andado " + km(dist) + "."); }
    }

    private String side() {
        if (fbrg < 0) return "";
        double r = norm(offBrg - fbrg);
        if (Math.abs(r) < 35) return ", de frente";
        if (Math.abs(r) > 145) return ", detrás de ti";
        return r < 0 ? ", a tu izquierda" : ", a tu derecha";
    }

    static String meters(double d) {
        if (d >= 1000) return km(d);
        return (d < 100 ? Math.max(10, Math.round(d / 10) * 10) : Math.round(d / 50) * 50) + " metros";
    }

    static String km(double d) {
        String s = String.format(Locale.US, "%.1f", d / 1000).replace('.', ',');
        if (s.endsWith(",0")) s = s.substring(0, s.length() - 2);
        return s + (s.equals("1") ? " kilómetro" : " kilómetros");
    }

    int next() {
        for (int i = 0; i < cd.length; i++) if (cd[i] > along - 6) return i;
        return -1;
    }

    long elapsed(long now) {
        if (t0 == 0) return 0;
        return Math.max(0, (paused ? pauseAt : now) - t0 - pausedMs);
    }

    static String n(double v) { return Double.isNaN(v) || Double.isInfinite(v) ? "null" : String.format(Locale.US, "%.6f", v); }

    String state(long now) {
        StringBuilder b = new StringBuilder("{\"rec\":true,\"paused\":").append(paused)
            .append(",\"t0\":").append(t0).append(",\"elapsed\":").append(elapsed(now)).append(",\"moving\":").append(moving)
            .append(",\"dist\":").append(n(dist)).append(",\"up\":").append(n(up)).append(",\"n\":").append(pts.size())
            .append(",\"ft\":").append(ft).append(",\"age\":").append(ft == 0 ? -1 : now - ft);
        if (ft != 0) b.append(",\"lat\":").append(n(flat)).append(",\"lon\":").append(n(flon)).append(",\"acc\":").append(n(facc))
            .append(",\"spd\":").append(n(fspd)).append(",\"brg\":").append(n(fbrg));
        if (hasRoute()) {
            b.append(",\"route\":true,\"total\":").append(n(total())).append(",\"joined\":").append(joined).append(",\"along\":").append(n(along))
                .append(",\"off\":").append(off).append(",\"offDist\":").append(n(offDist)).append(",\"offBrg\":").append(n(offBrg))
                .append(",\"toStart\":").append(n(toStart)).append(",\"reverse\":").append(reverse).append(",\"arrived\":").append(arrived);
            int i = joined ? next() : -1;
            if (i >= 0) b.append(",\"cue\":{\"i\":").append(i).append(",\"d\":").append(n(cd[i] - along)).append(",\"k\":\"").append(ck[i]).append("\"}");
        }
        return b.append('}').toString();
    }

    /** Puntos grabados desde el índice from: [lat,lon,alt,t] o null en los cortes */
    String track(int from) {
        StringBuilder b = new StringBuilder("[");
        for (int i = Math.max(0, from); i < pts.size(); i++) {
            if (b.length() > 1) b.append(',');
            double[] p = pts.get(i);
            if (p == null) b.append("null");
            else b.append(String.format(Locale.US, "[%.6f,%.6f,%.1f,%d]", p[0], p[1], Double.isNaN(p[2]) ? 0 : p[2], (long) p[3]));
        }
        return b.append(']').toString();
    }
}
