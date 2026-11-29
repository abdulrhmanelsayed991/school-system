package com.ezbatelyemen.jadwali;

import android.app.Activity;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.text.method.PasswordTransformationMethod;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import com.ezbatelyemen.common.Fx;
import com.ezbatelyemen.common.SB;
import com.ezbatelyemen.common.UI;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {
    private SB sb;
    private FrameLayout content;
    private JSONObject data;          // {teacher, version, entries[], days[], periods[], classes[], subjects[], synced_at}
    private String selectedDayId;
    private String view = "today";    // today | week | me
    private boolean offline = false;
    private boolean justUpdated = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        UI.initFonts(this);
        sb = new SB(this, "tt.session");
        Window w = getWindow();
        w.setStatusBarColor(UI.BG);
        w.setNavigationBarColor(UI.BG);
        FrameLayout root = new FrameLayout(this);
        root.addView(new Fx.BgView(this), new FrameLayout.LayoutParams(-1, -1));
        content = new FrameLayout(this);
        root.addView(content, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);

        if (sb.session == null) { showLogin(); return; }
        JSONObject cached = sb.loadCache(this);
        if (cached != null) {
            data = cached; offline = true;
            showApp();
            syncCheck();
        } else {
            showSplash();
            fullLoad(true);
        }
    }

    /* ================= data ================= */
    private void fullLoad(final boolean toApp) {
        SB.bg(new SB.Task<JSONObject>() { public JSONObject run() throws Exception { return loadData(); } }, new SB.Cb<JSONObject>() {
            public void ok(JSONObject d) { data = d; offline = false; sb.saveCache(MainActivity.this, d); if (toApp) showApp(); else render(); }
            public void err(Exception e) {
                if (e instanceof SB.ApiException && (((SB.ApiException) e).status == 401 || ((SB.ApiException) e).status == 403)) {
                    sb.clearSession(MainActivity.this); showLogin(); return;
                }
                if ("no_teacher".equals(e.getMessage())) { sb.clearSession(MainActivity.this); showLogin(); return; }
                if (data != null) { offline = true; render(); }
                else showError("تعذر تحميل الجدول", SB.arabicError(e));
            }
        });
    }

    /** Light change check: version marker + entry ids/updated_at. Full reload only on change. */
    private void syncCheck() {
        SB.bg(new SB.Task<Boolean>() { public Boolean run() throws Exception {
            JSONObject d = data;
            String teacherId = d.getJSONObject("teacher").getString("id");
            JSONArray versions = sb.rest("/rest/v1/timetable_versions?select=id,title,status,published_at&status=eq.published&limit=1");
            JSONObject version = versions.length() > 0 ? versions.getJSONObject(0) : null;
            String oldV = d.has("version") ? d.getJSONObject("version").optString("id") + "|" + d.getJSONObject("version").optString("published_at") : "none";
            String newV = version != null ? version.optString("id") + "|" + version.optString("published_at") : "none";
            if (!oldV.equals(newV)) return true;
            if (version == null) return false;
            JSONArray entries = sb.rest("/rest/v1/timetable_entries?select=id,updated_at&version_id=eq." + version.getString("id") + "&teacher_id=eq." + teacherId + "&is_cancelled=eq.false");
            return entriesMarker(entries) != entriesMarker(d.getJSONArray("entries"));
        }}, new SB.Cb<Boolean>() {
            public void ok(Boolean changed) {
                if (changed) {
                    SB.bg(new SB.Task<JSONObject>() { public JSONObject run() throws Exception { return loadData(); } }, new SB.Cb<JSONObject>() {
                        public void ok(JSONObject d) { data = d; offline = false; justUpdated = true; sb.saveCache(MainActivity.this, d); render(); }
                        public void err(Exception e) { offline = true; render(); }
                    });
                } else { offline = false; render(); }
            }
            public void err(Exception e) {
                if (e instanceof SB.ApiException && ((SB.ApiException) e).status == 401) { sb.clearSession(MainActivity.this); showLogin(); return; }
                offline = true; render();
            }
        });
    }

    private static long entriesMarker(JSONArray entries) {
        long h = entries.length();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject e = entries.optJSONObject(i);
            if (e == null) continue;
            h = h * 31 + e.optString("id").hashCode();
            h = h * 31 + e.optString("updated_at").hashCode();
        }
        return h;
    }

    private JSONObject loadData() throws Exception {
        String uid = sb.userId();
        JSONArray teachers = sb.rest("/rest/v1/teachers?select=id,full_name&profile_id=eq." + uid);
        if (teachers.length() == 0) throw new Exception("no_teacher");
        JSONObject teacher = teachers.getJSONObject(0);
        JSONArray versions = sb.rest("/rest/v1/timetable_versions?select=id,title,status,published_at&status=eq.published&limit=1");
        JSONObject version = versions.length() > 0 ? versions.getJSONObject(0) : null;
        JSONArray entries = version != null
                ? sb.rest("/rest/v1/timetable_entries?select=id,class_id,subject_id,school_day_id,period_id,half,updated_at&version_id=eq." + version.getString("id") + "&teacher_id=eq." + teacher.getString("id") + "&is_cancelled=eq.false")
                : new JSONArray();
        JSONArray days = sb.rest("/rest/v1/school_days?select=id,name_ar,day_of_week,sort_order&is_school_day=eq.true&order=sort_order");
        JSONArray periods = sb.rest("/rest/v1/periods?select=id,name_ar,start_time,end_time,is_break,sort_order&is_active=eq.true&order=sort_order");
        JSONArray classes = sb.rest("/rest/v1/classes?select=id,code");
        JSONArray subjects = sb.rest("/rest/v1/subjects?select=id,name_ar,color_hex");
        JSONObject d = new JSONObject();
        d.put("teacher", teacher);
        if (version != null) d.put("version", version);
        d.put("entries", entries); d.put("days", days); d.put("periods", periods);
        d.put("classes", classes); d.put("subjects", subjects);
        d.put("synced_at", System.currentTimeMillis());
        return d;
    }

    /* ================= helpers ================= */
    private static Map<String, JSONObject> byId(JSONArray arr) throws Exception {
        Map<String, JSONObject> m = new HashMap<>();
        for (int i = 0; i < arr.length(); i++) { JSONObject o = arr.getJSONObject(i); m.put(o.getString("id"), o); }
        return m;
    }
    private static int hhmmToMin(String t) {
        if (t == null || t.length() < 5) return 0;
        try { return Integer.parseInt(t.substring(0, 2)) * 60 + Integer.parseInt(t.substring(3, 5)); } catch (Exception e) { return 0; }
    }
    private static String hhmm(String t) { return t == null ? "" : t.substring(0, Math.min(5, t.length())); }
    private static String fmtSync(long ts) { return new SimpleDateFormat("h:mm a", new Locale("ar")).format(new Date(ts)); }

    private List<JSONObject> dayEntries(String dayId) throws Exception {
        final Map<String, JSONObject> periods = byId(data.getJSONArray("periods"));
        List<JSONObject> out = new ArrayList<>();
        JSONArray arr = data.getJSONArray("entries");
        for (int i = 0; i < arr.length(); i++) {
            JSONObject e = arr.getJSONObject(i);
            if (dayId.equals(e.optString("school_day_id"))) out.add(e);
        }
        java.util.Collections.sort(out, new java.util.Comparator<JSONObject>() {
            public int compare(JSONObject a, JSONObject b) {
                JSONObject pa = periods.get(a.optString("period_id")), pb = periods.get(b.optString("period_id"));
                int sa = pa == null ? 0 : pa.optInt("sort_order"), sb2 = pb == null ? 0 : pb.optInt("sort_order");
                if (sa != sb2) return sa - sb2;
                return a.optInt("half", 0) - b.optInt("half", 0);
            }
        });
        return out;
    }

    private String todayDayId() throws Exception {
        int dow = Calendar.getInstance().get(Calendar.DAY_OF_WEEK) - 1;
        JSONArray days = data.getJSONArray("days");
        for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.getJSONObject(i);
            if (d.optInt("day_of_week") == dow) return d.getString("id");
        }
        return null;
    }

    private double weeklyCount() throws Exception {
        double n = 0;
        JSONArray all = data.getJSONArray("entries");
        for (int i = 0; i < all.length(); i++) n += all.getJSONObject(i).optInt("half", 0) == 0 ? 1 : 0.5;
        return n;
    }

    private void swap(View v) { content.removeAllViews(); content.addView(v); }

    /* ================= splash / error ================= */
    private void showSplash() {
        LinearLayout l = UI.vcol(this);
        l.setGravity(Gravity.CENTER);
        FrameLayout mark = new FrameLayout(this);
        Fx.HaloView halo = new Fx.HaloView(this, UI.GOLD, .5f);
        int hs = UI.dp(this, 140);
        mark.addView(halo, new FrameLayout.LayoutParams(hs, hs, Gravity.CENTER));
        ImageView logo = new ImageView(this);
        logo.setImageResource(getResources().getIdentifier("ic_launcher", "mipmap", getPackageName()));
        int ls = UI.dp(this, 76);
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(ls, ls, Gravity.CENTER);
        mark.addView(logo, lp);
        l.addView(mark, UI.lp(hs, hs));
        l.addView(UI.space(this, 16));
        l.addView(UI.tv(this, "جدولي", 26, Fx.TEXT2, UI.bold()));
        l.addView(UI.tv(this, "جدول حصصك الأسبوعي", 13, Fx.MUTED, UI.reg()));
        l.addView(UI.space(this, 26));
        ProgressBar sp = new ProgressBar(this);
        sp.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(UI.GOLD));
        l.addView(sp, UI.lp(UI.dp(this, 26), UI.dp(this, 26)));
        swap(l);
    }

    private void showError(String title, String msg) {
        LinearLayout l = UI.vcol(this);
        l.setGravity(Gravity.CENTER);
        int p = UI.dp(this, 24); l.setPadding(p, p, p, p);
        TextView t1 = UI.tv(this, title, 18, Fx.TEXT2, UI.bold()); t1.setGravity(Gravity.CENTER);
        TextView t2 = UI.tv(this, msg, 14, Fx.MUTED, UI.reg()); t2.setGravity(Gravity.CENTER);
        TextView retry = UI.primaryBtn(this, "حاول تاني");
        retry.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { showSplash(); fullLoad(true); } });
        LinearLayout.LayoutParams rp = UI.lp(-1, -2); rp.topMargin = UI.dp(this, 20);
        retry.setLayoutParams(rp);
        l.addView(t1); l.addView(UI.space(this, 10)); l.addView(t2); l.addView(retry);
        swap(l);
    }

    /* ================= login ================= */
    private void showLogin() {
        ScrollView sv = new ScrollView(this);
        LinearLayout l = UI.vcol(this);
        int p = UI.dp(this, 22); l.setPadding(p, UI.dp(this, 52), p, p);
        l.setGravity(Gravity.CENTER_HORIZONTAL);

        FrameLayout mark = new FrameLayout(this);
        int hs = UI.dp(this, 150);
        mark.addView(new Fx.HaloView(this, UI.GOLD, .55f), new FrameLayout.LayoutParams(hs, hs, Gravity.CENTER));
        ImageView logo = new ImageView(this);
        logo.setImageResource(getResources().getIdentifier("ic_launcher", "mipmap", getPackageName()));
        int ls = UI.dp(this, 84);
        mark.addView(logo, new FrameLayout.LayoutParams(ls, ls, Gravity.CENTER));
        l.addView(mark, UI.lp(hs, hs));
        l.addView(UI.space(this, 8));
        l.addView(UI.tv(this, "جدولي", 24, Fx.TEXT2, UI.bold()));
        l.addView(UI.tv(this, "جدول حصصك الأسبوعي", 13, Fx.MUTED, UI.reg()));
        l.addView(UI.space(this, 26));

        LinearLayout card = UI.vcol(this);
        card.setBackground(Fx.card(this));
        int cp = UI.dp(this, 20); card.setPadding(cp, cp, cp, cp);
        l.addView(card, UI.lp(-1, -2));

        final FrameLayout emailF = makeField(card, "الإيميل", R.drawable.ic_mail, false);
        final FrameLayout passF = makeField(card, "كلمة السر", R.drawable.ic_lock, true);
        final EditText email = (EditText) emailF.getTag();
        final EditText pass = (EditText) passF.getTag();

        final TextView err = UI.tv(this, "", 13, UI.RED, UI.reg());
        card.addView(err);
        card.addView(UI.space(this, 6));
        final TextView btn = UI.primaryBtn(this, "دخول");
        card.addView(btn, UI.lp(-1, -2));
        sv.addView(l);
        swap(sv);

        btn.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
            err.setText("");
            btn.setEnabled(false); btn.setText("جاري الدخول...");
            final String em = email.getText().toString().trim(), pw = pass.getText().toString();
            if (em.isEmpty() || pw.isEmpty()) { err.setText("اكتب الإيميل وكلمة السر."); btn.setEnabled(true); btn.setText("دخول"); return; }
            SB.bg(new SB.Task<JSONObject>() { public JSONObject run() throws Exception { return sb.login(em, pw); } }, new SB.Cb<JSONObject>() {
                public void ok(JSONObject s) { showSplash(); fullLoad(true); }
                public void err(Exception e) { btn.setEnabled(true); btn.setText("دخول"); err.setText(SB.arabicError(e)); }
            });
        }});

        l.addView(UI.space(this, 20));
        l.addView(UI.tv(this, "مدرسة عزبة اليمن الابتدائية", 12, Fx.MUTED2, UI.reg()));
    }

    /** Floating-label field with icon, matching the web .field. Returns container; EditText in tag. */
    private FrameLayout makeField(LinearLayout parent, String label, int iconRes, boolean password) {
        final FrameLayout f = new FrameLayout(this);
        final EditText e = new EditText(this);
        e.setTextColor(Fx.TEXT2);
        e.setTypeface(UI.reg());
        e.setTextSize(15);
        e.setSingleLine(true);
        if (password) e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        else e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        e.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        e.setTextDirection(View.TEXT_DIRECTION_RTL);
        GradientDrawable g = UI.round(0x09FFFFFF, 15, this);
        g.setStroke(UI.dp(this, 1), Fx.LINE);
        e.setBackground(g);
        int pr = UI.dp(this, 48), pl = UI.dp(this, password ? 48 : 16);
        e.setPadding(pr, UI.dp(this, 22), pl, UI.dp(this, 12));
        f.addView(e, new FrameLayout.LayoutParams(-1, -2));
        TextView lab = UI.tv(this, label, 11, Fx.MUTED2, UI.reg());
        FrameLayout.LayoutParams llp = new FrameLayout.LayoutParams(-2, -2, Gravity.TOP | Gravity.RIGHT);
        llp.topMargin = UI.dp(this, 8); llp.rightMargin = UI.dp(this, 48);
        f.addView(lab, llp);
        ImageView ic = UI.icon(this, iconRes, 20, Fx.MUTED2);
        FrameLayout.LayoutParams ilp = new FrameLayout.LayoutParams(UI.dp(this, 20), UI.dp(this, 20), Gravity.CENTER_VERTICAL | Gravity.RIGHT);
        ilp.rightMargin = UI.dp(this, 14);
        f.addView(ic, ilp);
        if (password) {
            final ImageView eye = UI.icon(this, R.drawable.ic_eye, 19, Fx.MUTED2);
            FrameLayout.LayoutParams elp = new FrameLayout.LayoutParams(UI.dp(this, 32), UI.dp(this, 32), Gravity.CENTER_VERTICAL | Gravity.LEFT);
            elp.leftMargin = UI.dp(this, 8);
            f.addView(eye, elp);
            eye.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
                boolean visible = (e.getInputType() & InputType.TYPE_TEXT_VARIATION_PASSWORD) == 0;
                if (visible) { e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD); eye.setColorFilter(Fx.MUTED2); }
                else { e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD); eye.setColorFilter(UI.GOLD); }
                e.setSelection(e.getText().length());
            }});
        }
        f.setTag(e);
        LinearLayout.LayoutParams m = UI.lpMargins(-1, -2, 0, 0, 0, UI.dp(this, 12));
        parent.addView(f, m);
        return f;
    }

    /* ================= app shell ================= */
    private void showApp() {
        try {
            if (selectedDayId == null) {
                selectedDayId = todayDayId();
                if (selectedDayId == null) selectedDayId = data.getJSONArray("days").getJSONObject(0).getString("id");
            }
        } catch (Exception ignored) {}
        render();
    }

    private void render() {
        LinearLayout shell = UI.vcol(this);
        LinearLayout body = UI.vcol(this);
        int p = UI.dp(this, 18);
        body.setPadding(p, UI.dp(this, 14), p, UI.dp(this, 8));

        /* topbar */
        body.addView(buildTopbar());
        if (offline) body.addView(buildBanner("نسخة محفوظة على الموبايل — بدون اتصال"));
        else if (justUpdated) { body.addView(buildBanner("اتحدث الجدول للتو ✓")); justUpdated = false; }

        try {
            if ("today".equals(view)) renderToday(body);
            else if ("week".equals(view)) renderWeek(body);
            else renderMe(body);
        } catch (Exception e) {
            body.addView(UI.tv(this, "حصل خطأ في العرض: " + e.getMessage(), 14, UI.RED, UI.reg()));
        }

        ScrollView sv = new ScrollView(this);
        sv.addView(body);
        shell.addView(sv, new LinearLayout.LayoutParams(-1, 0, 1));
        shell.addView(buildTabbar());
        swap(shell);
    }

    private View buildTopbar() {
        LinearLayout bar = UI.hrow(this);
        int pv = UI.dp(this, 6);
        bar.setPadding(0, pv, 0, pv);
        try {
            String name = data.getJSONObject("teacher").optString("full_name");
            bar.addView(UI.avatar(this, name, 42, 16));
            bar.addView(UI.hspace(this, 11));
            LinearLayout t = UI.vcol(this);
            t.addView(UI.tv(this, "أهلاً بيك", 11, Fx.MUTED2, UI.reg()));
            t.addView(UI.tv(this, name, 15, Fx.TEXT2, UI.bold()));
            bar.addView(t, UI.lpWeight(1));
        } catch (Exception ignored) {}
        ImageView refresh = UI.icon(this, R.drawable.ic_refresh, 20, Fx.MUTED);
        int rp = UI.dp(this, 10); refresh.setPadding(rp, rp, rp, rp);
        refresh.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { fullLoad(false); } });
        LinearLayout.LayoutParams rlp = UI.lp(UI.dp(this, 40), UI.dp(this, 40));
        bar.addView(refresh, rlp);
        return bar;
    }

    private View buildBanner(String msg) {
        TextView b = UI.tv(this, msg, 12, Fx.GOLD2, UI.reg());
        GradientDrawable g = UI.round(0x24D9B36C, 14, this);
        g.setStroke(UI.dp(this, 1), 0x47D9B36C);
        b.setBackground(g);
        int ph = UI.dp(this, 14), pv = UI.dp(this, 10);
        b.setPadding(ph, pv, ph, pv);
        LinearLayout wrap = UI.vcol(this);
        wrap.addView(UI.space(this, 4));
        wrap.addView(b);
        wrap.addView(UI.space(this, 6));
        return wrap;
    }

    private View buildTabbar() {
        LinearLayout bar = UI.hrow(this);
        bar.setBackground(Fx.tabbarBg());
        bar.setPadding(UI.dp(this, 18), UI.dp(this, 10), UI.dp(this, 18), UI.dp(this, 12));
        bar.addView(tabItem("اليوم", "today", R.drawable.ic_cal));
        bar.addView(UI.hspace(this, 6));
        bar.addView(tabItem("الأسبوع", "week", R.drawable.ic_list));
        bar.addView(UI.hspace(this, 6));
        bar.addView(tabItem("حسابي", "me", R.drawable.ic_person));
        LinearLayout wrap = UI.vcol(this);
        View line = new View(this);
        line.setBackgroundColor(0x0DFFFFFF);
        wrap.addView(line, UI.lp(-1, 1));
        wrap.addView(bar);
        return wrap;
    }

    private View tabItem(String label, final String v, int iconRes) {
        final boolean on = v.equals(view);
        LinearLayout item = UI.vcol(this);
        item.setGravity(Gravity.CENTER);
        int pv = UI.dp(this, 7);
        item.setPadding(0, pv, 0, pv);
        if (on) item.setBackground(UI.round(0x14D9B36C, 14, this));
        item.addView(UI.icon(this, iconRes, 21, on ? UI.GOLD : Fx.MUTED2));
        TextView tl = UI.tv(this, label, 11, on ? UI.GOLD : Fx.MUTED2, on ? UI.bold() : UI.semi());
        tl.setLayoutParams(new LinearLayout.LayoutParams(-1, -2));
        tl.setGravity(Gravity.CENTER);
        tl.setSingleLine(true);
        item.addView(tl);
        item.setLayoutParams(UI.lpWeight(1));
        item.setOnClickListener(new View.OnClickListener() { public void onClick(View x) { view = v; render(); } });
        return item;
    }

    /* ================= today tab ================= */
    private void renderToday(LinearLayout body) throws Exception {
        /* datebar */
        LinearLayout datebar = UI.hrow(this);
        Calendar now = Calendar.getInstance();
        String dayName = new SimpleDateFormat("EEEE", new Locale("ar")).format(now.getTime());
        String dateStr = new SimpleDateFormat("d MMMM", new Locale("ar")).format(now.getTime());
        datebar.addView(UI.tv(this, dayName, 13, UI.GOLD, UI.bold()));
        datebar.addView(UI.hspace(this, 10));
        datebar.addView(UI.tv(this, dateStr, 12, Fx.MUTED2, UI.reg()));
        LinearLayout.LayoutParams dp2 = UI.lpMargins(-1, -2, 0, UI.dp(this, 8), 0, UI.dp(this, 14));
        body.addView(datebar, dp2);

        Map<String, JSONObject> periods = byId(data.getJSONArray("periods"));
        Map<String, JSONObject> classes = byId(data.getJSONArray("classes"));
        Map<String, JSONObject> subjects = byId(data.getJSONArray("subjects"));

        body.addView(buildHero(periods, classes, subjects));
        body.addView(UI.space(this, 22));

        /* section title */
        String todayId = todayDayId();
        List<JSONObject> rows = todayId == null ? new ArrayList<JSONObject>() : dayEntries(todayId);
        LinearLayout st = UI.hrow(this);
        st.addView(UI.tv(this, "حصص اليوم", 15, Fx.TEXT2, UI.bold()), UI.lpWeight(1));
        st.addView(UI.pill(this, rows.size() + " حصص"));
        body.addView(st);
        body.addView(UI.space(this, 10));

        if (rows.isEmpty()) {
            TextView empty = UI.tv(this, "🌙 لا توجد حصص اليوم. استمتع بيومك.", 13, Fx.MUTED2, UI.reg());
            empty.setGravity(Gravity.CENTER);
            GradientDrawable g = UI.round(0x00000000, 20, this);
            g.setStroke(UI.dp(this, 1), Fx.LINE);
            empty.setBackground(g);
            int ep = UI.dp(this, 30); empty.setPadding(ep, ep, ep, ep);
            body.addView(empty);
        } else {
            for (JSONObject e : rows) body.addView(buildRow(e, periods, classes, subjects, true));
        }
        body.addView(UI.space(this, 8));
    }

    private View buildHero(Map<String, JSONObject> periods, Map<String, JSONObject> classes, Map<String, JSONObject> subjects) throws Exception {
        LinearLayout card = UI.vcol(this);
        card.setBackground(Fx.hero(this));
        int p = UI.dp(this, 20); card.setPadding(p, p, p, p);

        String todayId = todayDayId();
        Calendar cal = Calendar.getInstance();
        int nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);

        JSONObject current = null, next = null, curP = null, nextP = null;
        if (todayId != null) {
            for (JSONObject e : dayEntries(todayId)) {
                JSONObject per = periods.get(e.optString("period_id"));
                if (per == null) continue;
                int s = hhmmToMin(per.optString("start_time")), en = hhmmToMin(per.optString("end_time"));
                if (nowMin >= s && nowMin < en) { current = e; curP = per; break; }
                if (nowMin < s && next == null) { next = e; nextP = per; }
            }
        }

        LinearLayout top = UI.hrow(this);
        top.addView(UI.tv(this, current != null ? "الحصة الحالية" : "الحصة القادمة", 11, UI.GOLD, UI.bold()), UI.lpWeight(1));
        if (data.has("version")) top.addView(UI.tv(this, data.getJSONObject("version").optString("title"), 11, Fx.MUTED2, UI.reg()));
        card.addView(top);

        if (current == null && next == null) {
            card.addView(UI.space(this, 12));
            card.addView(UI.tv(this, "مفيش حصص النهاردة", 19, 0xFFC9D2E3, UI.bold()));
            card.addView(UI.space(this, 6));
            card.addView(UI.metaChip(this, "أقرب حصة في أول يوم دراسي", false));
        } else {
            JSONObject e = current != null ? current : next;
            JSONObject per = current != null ? curP : nextP;
            JSONObject subj = subjects.get(e.optString("subject_id"));
            JSONObject cls = classes.get(e.optString("class_id"));
            int scol = UI.parseColor(subj == null ? null : subj.optString("color_hex"), UI.GOLD);
            card.addView(UI.space(this, 10));
            card.addView(UI.tv(this, subj == null ? "—" : subj.optString("name_ar"), 26, scol, UI.bold()));
            card.addView(UI.space(this, 4));
            card.addView(UI.tv(this, per.optString("name_ar"), 13, Fx.MUTED, UI.reg()));
            LinearLayout meta = UI.hrow(this);
            LinearLayout.LayoutParams mp = UI.lpMargins(-2, -2, 0, UI.dp(this, 12), UI.dp(this, 8), 0);
            String tag;
            if (current != null) tag = "دلوقتي";
            else {
                int diff = hhmmToMin(per.optString("start_time")) - nowMin;
                tag = diff >= 60 ? "بعد " + (diff / 60) + " ساعة" + (diff % 60 > 0 ? " و" + (diff % 60) + " دقيقة" : "") : "بعد " + diff + " دقيقة";
            }
            TextView timeChip = UI.metaChip(this, hhmm(per.optString("start_time")) + " - " + hhmm(per.optString("end_time")), true);
            meta.addView(timeChip, mp);
            meta.addView(UI.metaChip(this, "فصل " + (cls == null ? "—" : cls.optString("code")), false), mp);
            meta.addView(UI.metaChip(this, tag, false), mp);
            card.addView(meta);
        }
        return card;
    }

    /* ================= week tab ================= */
    private void renderWeek(LinearLayout body) throws Exception {
        LinearLayout st = UI.hrow(this);
        st.addView(UI.tv(this, "الجدول الأسبوعي", 15, Fx.TEXT2, UI.bold()), UI.lpWeight(1));
        double wk = weeklyCount();
        String wtxt = (wk == Math.floor(wk)) ? String.valueOf((int) wk) : String.valueOf(wk);
        st.addView(UI.pill(this, wtxt + " حصة"));
        LinearLayout.LayoutParams sp = UI.lpMargins(-1, -2, 0, UI.dp(this, 8), 0, UI.dp(this, 10));
        body.addView(st, sp);

        /* day chips with counts */
        HorizontalScrollView hsv = new HorizontalScrollView(this);
        hsv.setHorizontalScrollBarEnabled(false);
        LinearLayout chips = UI.hrow(this);
        JSONArray days = data.getJSONArray("days");
        for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.getJSONObject(i);
            final String id = d.getString("id");
            int cnt = dayEntries(id).size();
            TextView c = UI.chip(this, d.optString("name_ar") + " " + cnt, id.equals(selectedDayId));
            c.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { selectedDayId = id; render(); } });
            chips.addView(c, UI.lpMargins(-2, -2, 0, 0, UI.dp(this, 8), 0));
        }
        hsv.addView(chips);
        body.addView(hsv);
        body.addView(UI.space(this, 14));

        Map<String, JSONObject> periods = byId(data.getJSONArray("periods"));
        Map<String, JSONObject> classes = byId(data.getJSONArray("classes"));
        Map<String, JSONObject> subjects = byId(data.getJSONArray("subjects"));
        String todayId = todayDayId();
        List<JSONObject> rows = dayEntries(selectedDayId);
        if (rows.isEmpty()) {
            TextView empty = UI.tv(this, "مفيش حصص ليك في اليوم ده 🌙", 13, Fx.MUTED2, UI.reg());
            empty.setGravity(Gravity.CENTER);
            int ep = UI.dp(this, 26); empty.setPadding(ep, ep, ep, ep);
            body.addView(empty);
        } else {
            for (JSONObject e : rows) body.addView(buildRow(e, periods, classes, subjects, selectedDayId != null && selectedDayId.equals(todayId)));
        }
        body.addView(UI.space(this, 8));
    }

    /* ================= period row ================= */
    private View buildRow(JSONObject e, Map<String, JSONObject> periods, Map<String, JSONObject> classes, Map<String, JSONObject> subjects, boolean isToday) throws Exception {
        JSONObject per = periods.get(e.optString("period_id"));
        JSONObject subj = subjects.get(e.optString("subject_id"));
        JSONObject cls = classes.get(e.optString("class_id"));
        int scol = UI.parseColor(subj == null ? null : subj.optString("color_hex"), 0xFF3B4A66);

        boolean isNow = false;
        if (isToday && per != null) {
            Calendar cal = Calendar.getInstance();
            int nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
            isNow = nowMin >= hhmmToMin(per.optString("start_time")) && nowMin < hhmmToMin(per.optString("end_time"));
        }

        LinearLayout row = UI.hrow(this);
        row.setBackground(Fx.row(this, isNow));
        int pv = UI.dp(this, 14);
        row.setPadding(0, pv, UI.dp(this, 14), pv);

        /* accent bar on the right edge */
        View bar = new View(this);
        bar.setBackground(UI.round(isNow ? UI.GOLD : scol, 3, this));
        row.addView(bar, UI.lpMargins(UI.dp(this, 3), -1, 0, UI.dp(this, 10), UI.dp(this, 12), UI.dp(this, 10)));

        /* time column with divider */
        LinearLayout time = UI.vcol(this);
        time.setGravity(Gravity.CENTER);
        time.addView(UI.tv(this, per == null ? "" : per.optString("name_ar").replace("الحصة ", ""), 11, Fx.MUTED2, UI.bold()));
        TextView t1 = UI.tv(this, hhmm(per == null ? "" : per.optString("start_time")), 12, 0xFFC9D2E3, UI.bold());
        t1.setTextDirection(View.TEXT_DIRECTION_LTR);
        TextView t2 = UI.tv(this, hhmm(per == null ? "" : per.optString("end_time")), 10, Fx.MUTED2, UI.reg());
        t2.setTextDirection(View.TEXT_DIRECTION_LTR);
        time.addView(t1); time.addView(t2);
        row.addView(time, UI.lp(UI.dp(this, 58), -2));
        View div = new View(this);
        div.setBackgroundColor(Fx.LINE);
        row.addView(div, UI.lpMargins(1, -1, 0, UI.dp(this, 6), UI.dp(this, 12), UI.dp(this, 6)));

        Fx.DotView dot = new Fx.DotView(this, scol);
        row.addView(dot, UI.lpMargins(UI.dp(this, 20), UI.dp(this, 20), 0, 0, UI.dp(this, 10), 0));

        LinearLayout mid = UI.vcol(this);
        mid.addView(UI.tv(this, subj == null ? "—" : subj.optString("name_ar"), 15, Fx.TEXT2, UI.bold()));
        LinearLayout meta = UI.hrow(this);
        meta.addView(UI.tv(this, "فصل " + (cls == null ? "—" : cls.optString("code")), 12, Fx.MUTED, UI.reg()));
        int half = e.optInt("half", 0);
        if (half != 0) {
            meta.addView(UI.hspace(this, 8));
            meta.addView(UI.tagHalf(this, half == 1 ? "نصف أول" : "نصف تاني"));
        }
        if (isNow) {
            meta.addView(UI.hspace(this, 8));
            meta.addView(UI.tagHalf(this, "دلوقتي"));
        }
        mid.addView(meta);
        row.addView(mid, UI.lpWeight(1));

        LinearLayout wrap = UI.vcol(this);
        wrap.addView(row);
        wrap.addView(UI.space(this, 10));
        return wrap;
    }

    /* ================= me tab ================= */
    private void renderMe(LinearLayout body) throws Exception {
        JSONObject teacher = data.getJSONObject("teacher");
        LinearLayout card = UI.vcol(this);
        card.setBackground(Fx.card(this));
        int cp = UI.dp(this, 24); card.setPadding(cp, cp, cp, cp);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.addView(UI.avatar(this, teacher.optString("full_name"), 76, 28));
        card.addView(UI.space(this, 12));
        card.addView(UI.tv(this, teacher.optString("full_name"), 18, Fx.TEXT2, UI.bold()));
        TextView em = UI.tv(this, sb.userEmail() == null ? "" : sb.userEmail(), 12, Fx.MUTED, UI.reg());
        em.setTextDirection(View.TEXT_DIRECTION_LTR);
        card.addView(em);
        LinearLayout.LayoutParams mp = UI.lpMargins(-1, -2, 0, UI.dp(this, 8), 0, UI.dp(this, 14));
        body.addView(card, mp);

        LinearLayout rows = UI.vcol(this);
        rows.setBackground(Fx.card(this));
        int rp = UI.dp(this, 16); rows.setPadding(rp, UI.dp(this, 6), rp, UI.dp(this, 6));
        double wk = weeklyCount();
        String wtxt = (wk == Math.floor(wk)) ? String.valueOf((int) wk) : String.valueOf(wk);
        addKv(rows, "عدد حصصك الأسبوعية", wtxt);
        addKv(rows, "نسخة الجدول", data.has("version") ? data.getJSONObject("version").optString("title") : "—");
        addKv(rows, "آخر تحديث", fmtSync(data.optLong("synced_at")));
        addKv(rows, "الحالة", offline ? "بدون اتصال (نسخة محفوظة)" : "متصل");
        LinearLayout.LayoutParams rp2 = UI.lpMargins(-1, -2, 0, 0, 0, UI.dp(this, 14));
        body.addView(rows, rp2);

        TextView refresh = UI.ghostBtn(this, "تحديث البيانات", Fx.TEXT2);
        body.addView(refresh, UI.lpMargins(-1, -2, 0, 0, 0, UI.dp(this, 10)));
        TextView logout = UI.ghostBtn(this, "تسجيل الخروج", UI.RED);
        GradientDrawable dg = UI.round(0x14E2685F, 16, this);
        dg.setStroke(UI.dp(this, 1), 0x47E2685F);
        logout.setBackground(dg);
        body.addView(logout, UI.lp(-1, -2));

        refresh.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { fullLoad(false); } });
        logout.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { sb.clearSession(MainActivity.this); selectedDayId = null; view = "today"; showLogin(); } });
    }

    private void addKv(LinearLayout rows, String k, String v) {
        LinearLayout kv = UI.hrow(this);
        int pv = UI.dp(this, 13);
        kv.setPadding(0, pv, 0, pv);
        View bottom = new View(this);
        kv.addView(UI.tv(this, k, 13, Fx.MUTED, UI.reg()), UI.lpWeight(1));
        kv.addView(UI.tv(this, v, 13, Fx.TEXT2, UI.bold()));
        LinearLayout wrap = UI.vcol(this);
        wrap.addView(kv);
        View line = new View(this);
        line.setBackgroundColor(Fx.LINE);
        wrap.addView(line, UI.lp(-1, 1));
        rows.addView(wrap);
    }
}
