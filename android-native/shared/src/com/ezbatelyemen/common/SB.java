package com.ezbatelyemen.common;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Supabase + site API client. Mirrors the web apps' data layer exactly. */
public class SB {
    public static final String SB_URL = "https://emmscqfcmjuwvvmomgnb.supabase.co";
    public static final String SB_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVtbXNjcWZjbWp1d3Z2bW9tZ25iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU4MTYzMTEsImV4cCI6MjExMTM5MjMxMX0.2jarDmqv_SsvExXsoycbQof84drAQMqY9Dpiybqe4bg";
    public static final String SITE = "https://school-system-nine-cyan.vercel.app";

    public static class ApiException extends Exception {
        public final int status;
        public ApiException(int status, String msg) { super(msg); this.status = status; }
    }

    public interface Cb<T> { void ok(T v) throws Exception; void err(Exception e); }

    private static final ExecutorService BG = Executors.newCachedThreadPool();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    public interface Task<T> { T run() throws Exception; }
    public static <T> void bg(final Task<T> t, final Cb<T> cb) {
        BG.execute(new Runnable() {
            public void run() {
                try {
                    final T v = t.run();
                    MAIN.post(new Runnable() { public void run() { try { cb.ok(v); } catch (Exception e) { cb.err(e); } } });
                } catch (final Exception e) {
                    MAIN.post(new Runnable() { public void run() { cb.err(e); } });
                }
            }
        });
    }

    /* ---------------- session ---------------- */
    private final SharedPreferences prefs;
    private final String sessionKey;
    public JSONObject session; // GoTrue response: access_token, refresh_token, expires_at, user{...}

    public SB(Context ctx, String sessionKey) {
        this.prefs = ctx.getSharedPreferences("sb_" + sessionKey, Context.MODE_PRIVATE);
        this.sessionKey = sessionKey;
        try { String s = prefs.getString("session", null); if (s != null) session = new JSONObject(s); } catch (Exception ignored) {}
    }

    public void saveSession(JSONObject s) {
        session = s;
        try { prefs.edit().putString("session", s.toString()).apply(); } catch (Exception ignored) {}
    }

    public void clearSession(Context ctx) {
        session = null;
        prefs.edit().remove("session").apply();
        try { new File(ctx.getFilesDir(), sessionKey + ".cache.json").delete(); } catch (Exception ignored) {}
    }

    public String userId() { return session == null ? null : session.optJSONObject("user") == null ? null : session.optJSONObject("user").optString("id"); }
    public String userEmail() { return session == null ? null : session.optJSONObject("user") == null ? null : session.optJSONObject("user").optString("email"); }

    private boolean fresh() {
        if (session == null) return false;
        long exp = session.optLong("expires_at", 0);
        return exp * 1000L - System.currentTimeMillis() > 60000;
    }

    /* ---------------- HTTP ---------------- */
    private static String readAll(InputStream in) throws Exception {
        BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        String line; while ((line = r.readLine()) != null) sb.append(line);
        return sb.toString();
    }

    private static JSONObject raw(String method, String url, String token, JSONObject body, boolean apikey) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestProperty("Content-Type", "application/json");
        if (apikey) c.setRequestProperty("apikey", SB_KEY);
        if (token != null) c.setRequestProperty("Authorization", "Bearer " + token);
        if (body != null) {
            c.setDoOutput(true);
            byte[] b = body.toString().getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(b.length);
            OutputStream os = c.getOutputStream(); os.write(b); os.close();
        }
        int code = c.getResponseCode();
        String text = readAll(code >= 400 ? c.getErrorStream() : c.getInputStream());
        c.disconnect();
        JSONObject out = new JSONObject();
        out.put("status", code);
        if (text != null && !text.isEmpty()) {
            if (text.startsWith("[")) out.put("arr", new org.json.JSONArray(text));
            else if (text.startsWith("{")) out.put("obj", new JSONObject(text));
            else out.put("raw", text);
        }
        if (code >= 400) {
            String msg = "HTTP " + code;
            JSONObject o = out.optJSONObject("obj");
            if (o != null) {
                String m = o.optString("error_description", o.optString("msg", o.optString("message", o.optString("error", ""))));
                if (!m.isEmpty()) msg = m;
            }
            throw new ApiException(code, msg);
        }
        return out;
    }

    /** Login with email/password. */
    public JSONObject login(String email, String password) throws Exception {
        JSONObject body = new JSONObject();
        body.put("email", email); body.put("password", password);
        JSONObject r = raw("POST", SB_URL + "/auth/v1/token?grant_type=password", SB_KEY, body, true);
        JSONObject s = r.getJSONObject("obj");
        saveSession(s);
        return s;
    }

    /** Refresh the session token. */
    public JSONObject refresh() throws Exception {
        if (session == null) throw new ApiException(401, "no_session");
        JSONObject body = new JSONObject();
        body.put("refresh_token", session.getString("refresh_token"));
        JSONObject r = raw("POST", SB_URL + "/auth/v1/token?grant_type=refresh_token", SB_KEY, body, true);
        JSONObject s = r.getJSONObject("obj");
        saveSession(s);
        return s;
    }

    /** Authenticated Supabase REST GET with one 401-retry (mirrors web authReq). */
    public org.json.JSONArray rest(String path) throws Exception {
        if (session == null) throw new ApiException(401, "no_session");
        if (!fresh()) { try { refresh(); } catch (Exception ignored) {} }
        try {
            JSONObject r = raw("GET", SB_URL + path, session.getString("access_token"), null, true);
            return r.has("arr") ? r.getJSONArray("arr") : new org.json.JSONArray();
        } catch (ApiException e) {
            if (e.status == 401) {
                refresh();
                JSONObject r = raw("GET", SB_URL + path, session.getString("access_token"), null, true);
                return r.has("arr") ? r.getJSONArray("arr") : new org.json.JSONArray();
            }
            throw e;
        }
    }

    /** Call the site's serverless API (Bearer token) — used for writes. */
    public JSONObject api(String path, String method, JSONObject body) throws Exception {
        if (session == null) throw new ApiException(401, "no_session");
        if (!fresh()) { try { refresh(); } catch (Exception ignored) {} }
        try {
            return raw(method, SITE + path, session.getString("access_token"), body, false);
        } catch (ApiException e) {
            if (e.status == 401) {
                refresh();
                return raw(method, SITE + path, session.getString("access_token"), body, false);
            }
            throw e;
        }
    }

    /* ---------------- cache ---------------- */
    public void saveCache(Context ctx, JSONObject data) {
        try {
            FileOutputStream f = new FileOutputStream(new File(ctx.getFilesDir(), sessionKey + ".cache.json"));
            f.write(data.toString().getBytes(StandardCharsets.UTF_8));
            f.close();
        } catch (Exception ignored) {}
    }

    public JSONObject loadCache(Context ctx) {
        try {
            File f = new File(ctx.getFilesDir(), sessionKey + ".cache.json");
            if (!f.exists()) return null;
            return new JSONObject(readAll(new FileInputStream(f)));
        } catch (Exception e) { return null; }
    }

    /** Map common backend errors to Arabic. */
    public static String arabicError(Exception e) {
        String m = e.getMessage() == null ? "" : e.getMessage();
        if (e instanceof java.net.UnknownHostException || e instanceof java.net.SocketTimeoutException
                || e instanceof java.net.ConnectException || m.contains("Unable to resolve host") || m.contains("timeout") || m.contains("ECONN")) {
            return "مفيش اتصال بالإنترنت. تأكد من الشبكة وحاول تاني.";
        }
        String low = m.toLowerCase();
        if (low.contains("invalid login") || low.contains("invalid email or password")) return "الإيميل أو كلمة السر غلط.";
        if (low.contains("email not confirmed")) return "الإيميل مش مؤكد.";
        if (m.isEmpty()) return "حصل خطأ. حاول تاني.";
        return m;
    }
}
