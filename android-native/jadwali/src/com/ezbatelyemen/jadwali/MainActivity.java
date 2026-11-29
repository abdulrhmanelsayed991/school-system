package com.ezbatelyemen.jadwali;

import android.app.Activity;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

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
    private FrameLayout root;
    private JSONObject data;          // {teacher, version, entries[], days[], periods[], classes[], subjects[], synced_at}
    private String selectedDayId;
    private boolean offline = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        UI.initFonts(this);
        sb = new SB(this, "tt.session");
        Window w = getWindow();
        w.setStatusBarColor(UI.BG);
        w.setNavigationBarColor(UI.BG);
        root = new FrameLayout(this);
        root.setBackgroundColor(UI.BG);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        setContentView(root);
        if (sb.session != null) boot();
        else showLogin();
    }

    /* ================= data ================= */
    private void boot() {
        showLoading("جاري تحميل جدولك...");
        SB.bg(new SB.Task<JSONObject>() { public JSONObject run() throws Exception { return loadData(); } }, new SB.Cb<JSONObject>() {
            public void ok(JSONObject d) { data = d; offline = false; sb.saveCache(MainActivity.this, d); showMain(); }
            public void err(Exception e) {
                if (e instanceof SB.ApiException && (((SB.ApiException) e).status == 401 || ((SB.ApiException) e).status == 403)) {
                    sb.clearSession(MainActivity.this); showLogin(); return;
                }
                if ("no_teacher".equals(e.getMessage())) { sb.clearSession(MainActivity.this); showLogin(); return; }
                JSONObject cached = sb.loadCache(MainActivity.this);
                if (cached != null) { data = cached; offline = true; showMain(); }
                else showError("تعذر تحميل الجدول", SB.arabicError(e));
            }
        });
    }

    private JSONObject loadData() throws Exception {
        String uid = sb.userId();
        JSONArray teachers = sb.rest("/rest/v1/teachers?select=id,full_name&profile_id=eq." + uid);
        if (teachers.length() == 0) throw new Exception("no_teacher");
        JSONObject teacher = teachers.getJSONObject(0);
        JSONArray versions = sb.rest("/rest/v1/timetable_versions?select=id,title,status,published_at&status=eq.published&limit=1");
        JSONObject version = versions.length() > 0 ? versions.getJSONObject(0) : null;
        JSONArray entries = version != null
                ? sb.rest("/rest/v1/timetable_entries?select=id,class_id,subject_id,school_day_id,period_id,half&version_id=eq." + version.getString("id") + "&teacher_id=eq." + teacher.getString("id") + "&is_cancelled=eq.false")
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

    private List<JSONObject> dayEntries(String dayId) throws Exception {
        Map<String, JSONObject> periods = byId(data.getJSONArray("periods"));
        List<JSONObject> out = new ArrayList<>();
        JSONArray arr = data.getJSONArray("entries");
        for (int i = 0; i < arr.length(); i++) {
            JSONObject e = arr.getJSONObject(i);
            if (dayId.equals(e.optString("school_day_id"))) out.add(e);
        }
        final Map<String, JSONObject> periodsF = periods;
        java.util.Collections.sort(out, new java.util.Comparator<JSONObject>() {
            public int compare(JSONObject a, JSONObject b) {
                JSONObject pa = periodsF.get(a.optString("period_id")), pb = periodsF.get(b.optString("period_id"));
                int sa = pa == null ? 0 : pa.optInt("sort_order"), sb2 = pb == null ? 0 : pb.optInt("sort_order");
                if (sa != sb2) return sa - sb2;
                return a.optInt("half", 0) - b.optInt("half", 0);
            }
        });
        return out;
    }

    private String todayDayId() throws Exception {
        int dow = Calendar.getInstance().get(Calendar.DAY_OF_WEEK) - 1; // 0=Sunday
        JSONArray days = data.getJSONArray("days");
        for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.getJSONObject(i);
            if (d.optInt("day_of_week") == dow) return d.getString("id");
        }
        return null;
    }

    private static String fmtSync(long ts) {
        return new SimpleDateFormat("h:mm a", new Locale("ar")).format(new Date(ts));
    }

    /* ================= views ================= */
    private void showLoading(String msg) {
        LinearLayout l = UI.vcol(this);
        l.setGravity(Gravity.CENTER);
        TextView t = UI.tv(this, msg, 15, UI.TEXT_DIM, UI.reg());
        t.setGravity(Gravity.CENTER);
        l.addView(t);
        swap(l);
    }

    private void showError(String title, String msg) {
        LinearLayout l = UI.vcol(this);
        l.setGravity(Gravity.CENTER);
        int p = UI.dp(this, 24); l.setPadding(p, p, p, p);
        TextView t1 = UI.tv(this, title, 18, UI.TEXT_BRIGHT, UI.bold());
        t1.setGravity(Gravity.CENTER);
        TextView t2 = UI.tv(this, msg, 14, UI.TEXT_DIM, UI.reg());
        t2.setGravity(Gravity.CENTER);
        TextView retry = UI.primaryBtn(this, "حاول تاني");
        retry.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { boot(); } });
        LinearLayout.LayoutParams rp = UI.lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        rp.topMargin = UI.dp(this, 20);
        retry.setLayoutParams(rp);
        l.addView(t1); l.addView(UI.space(this, 10)); l.addView(t2); l.addView(retry);
        swap(l);
    }

    private void showLogin() {
        ScrollView sv = new ScrollView(this);
        LinearLayout l = UI.vcol(this);
        int p = UI.dp(this, 24); l.setPadding(p, UI.dp(this, 60), p, p);
        l.setGravity(Gravity.CENTER_HORIZONTAL);

        ImageView logo = new ImageView(this);
        try { logo.setImageResource(getResources().getIdentifier("ic_launcher", "mipmap", getPackageName())); } catch (Exception ignored) {}
        LinearLayout.LayoutParams lp = UI.lp(UI.dp(this, 84), UI.dp(this, 84));
        logo.setLayoutParams(lp);
        l.addView(logo);
        l.addView(UI.space(this, 18));

        TextView title = UI.tv(this, "جدولي", 30, UI.TEXT_BRIGHT, UI.bold());
        l.addView(title);
        TextView sub = UI.tv(this, "جدول حصصك الأسبوعي", 14, UI.TEXT_DIM, UI.reg());
        l.addView(sub);
        l.addView(UI.space(this, 36));

        EditText email = new EditText(this);
        email.setHint("الإيميل");
        email.setInputType(InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS | InputType.TYPE_CLASS_TEXT);
        styleInput(email);
        l.addView(email, UI.lpMargins(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0, 0, 0, UI.dp(this, 12)));

        EditText pass = new EditText(this);
        pass.setHint("كلمة السر");
        pass.setInputType(InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_CLASS_TEXT);
        styleInput(pass);
        l.addView(pass, UI.lpMargins(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0, 0, 0, UI.dp(this, 8)));

        TextView err = UI.tv(this, "", 13, UI.RED, UI.reg());
        err.setGravity(Gravity.CENTER);
        l.addView(err);
        l.addView(UI.space(this, 8));

        TextView btn = UI.primaryBtn(this, "دخول");
        l.addView(btn, UI.lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        sv.addView(l);
        swap(sv);

        final EditText emailF = email, passF = pass;
        final TextView btnF = btn, errF = err;
        btn.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
            errF.setText("");
            btnF.setEnabled(false); btnF.setText("جاري الدخول...");
            final String em = emailF.getText().toString().trim(), pw = passF.getText().toString();
            if (em.isEmpty() || pw.isEmpty()) { errF.setText("اكتب الإيميل وكلمة السر."); btnF.setEnabled(true); btnF.setText("دخول"); return; }
            SB.bg(new SB.Task<JSONObject>() { public JSONObject run() throws Exception { return sb.login(em, pw); } }, new SB.Cb<JSONObject>() {
                public void ok(JSONObject s) { boot(); }
                public void err(Exception e) { btnF.setEnabled(true); btnF.setText("دخول"); errF.setText(SB.arabicError(e)); }
            });
        }});
    }

    private void styleInput(EditText e) {
        e.setTextColor(UI.TEXT_BRIGHT);
        e.setHintTextColor(UI.TEXT_DIM);
        e.setTypeface(UI.reg());
        e.setTextSize(15);
        e.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        e.setTextDirection(View.TEXT_DIRECTION_RTL);
        GradientDrawable g = UI.round(UI.CARD, 14, this);
        g.setStroke(UI.dp(this, 1), UI.STROKE);
        e.setBackground(g);
        int ph = UI.dp(this, 16), pv = UI.dp(this, 13);
        e.setPadding(ph, pv, ph, pv);
        e.setSingleLine(true);
    }

    private void showMain() {
        try {
            if (selectedDayId == null) {
                selectedDayId = todayDayId();
                if (selectedDayId == null) selectedDayId = data.getJSONArray("days").getJSONObject(0).getString("id");
            }
        } catch (Exception ignored) {}
        renderMain();
    }

    private void renderMain() {
        try {
            JSONObject teacher = data.getJSONObject("teacher");
            JSONArray days = data.getJSONArray("days");
            Map<String, JSONObject> periods = byId(data.getJSONArray("periods"));
            Map<String, JSONObject> classes = byId(data.getJSONArray("classes"));
            Map<String, JSONObject> subjects = byId(data.getJSONArray("subjects"));

            LinearLayout content = UI.vcol(this);
            int p = UI.dp(this, 16);
            content.setPadding(p, UI.dp(this, 14), p, UI.dp(this, 24));

            /* header */
            LinearLayout header = UI.hrow(this);
            LinearLayout htext = UI.vcol(this);
            TextView hello = UI.tv(this, "أهلاً " + teacher.optString("full_name"), 20, UI.TEXT_BRIGHT, UI.bold());
            String weekTitle = data.has("version") ? data.getJSONObject("version").optString("title") : "الجدول الأسبوعي";
            TextView wk = UI.tv(this, weekTitle + (offline ? " · نسخة محفوظة" : ""), 12, offline ? UI.GOLD : UI.TEXT_DIM, UI.reg());
            htext.addView(hello); htext.addView(wk);
            header.addView(htext, UI.lpWeight(1));
            TextView refresh = UI.ghostBtn(this, "تحديث", UI.TEXT);
            TextView logout = UI.ghostBtn(this, "خروج", UI.RED);
            header.addView(refresh);
            LinearLayout.LayoutParams lo = UI.lpMargins(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, UI.dp(this, 8), 0, 0, 0);
            header.addView(logout, lo);
            content.addView(header);
            content.addView(UI.space(this, 14));

            /* hero: current/next class today */
            content.addView(buildHero(periods, classes, subjects));
            content.addView(UI.space(this, 16));

            /* day chips */
            HorizontalScrollView hsv = new HorizontalScrollView(this);
            hsv.setHorizontalScrollBarEnabled(false);
            LinearLayout chips = UI.hrow(this);
            Map<String, TextView> chipViews = new HashMap<>();
            for (int i = 0; i < days.length(); i++) {
                JSONObject d = days.getJSONObject(i);
                final String id = d.getString("id");
                TextView c = UI.chip(this, d.optString("name_ar"), id.equals(selectedDayId));
                c.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { selectedDayId = id; renderMain(); } });
                LinearLayout.LayoutParams cp = UI.lpMargins(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0, 0, UI.dp(this, 8), 0);
                chips.addView(c, cp);
                chipViews.put(id, c);
            }
            hsv.addView(chips);
            content.addView(hsv);
            content.addView(UI.space(this, 14));

            /* rows */
            List<JSONObject> rows = dayEntries(selectedDayId);
            String todayId = todayDayId();
            if (rows.isEmpty()) {
                TextView empty = UI.tv(this, "مفيش حصص ليك في اليوم ده 🌙", 14, UI.TEXT_DIM, UI.reg());
                empty.setGravity(Gravity.CENTER);
                empty.setPadding(0, UI.dp(this, 30), 0, UI.dp(this, 30));
                content.addView(empty);
            } else {
                for (JSONObject e : rows) content.addView(buildRow(e, periods, classes, subjects, selectedDayId.equals(todayId)));
            }

            /* footer: weekly count */
            content.addView(UI.space(this, 8));
            double weekly = 0;
            JSONArray all = data.getJSONArray("entries");
            for (int i = 0; i < all.length(); i++) weekly += all.getJSONObject(i).optInt("half", 0) == 0 ? 1 : 0.5;
            String wtxt = (weekly == Math.floor(weekly)) ? String.valueOf((int) weekly) : String.valueOf(weekly);
            TextView foot = UI.tv(this, "عدد حصصك الأسبوعية: " + wtxt, 13, UI.TEXT_DIM, UI.reg());
            foot.setGravity(Gravity.CENTER);
            content.addView(foot);
            TextView sync = UI.tv(this, "آخر تحديث: " + fmtSync(data.optLong("synced_at")) + (offline ? " (بدون اتصال)" : ""), 11, UI.TEXT_DIM, UI.reg());
            sync.setGravity(Gravity.CENTER);
            content.addView(sync);

            ScrollView sv = new ScrollView(this);
            sv.addView(content);
            swap(sv);

            refresh.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { boot(); } });
            logout.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { sb.clearSession(MainActivity.this); selectedDayId = null; showLogin(); } });
        } catch (Exception e) {
            showError("حصل خطأ في العرض", String.valueOf(e.getMessage()));
        }
    }

    private View buildHero(Map<String, JSONObject> periods, Map<String, JSONObject> classes, Map<String, JSONObject> subjects) throws Exception {
        LinearLayout card = UI.vcol(this);
        card.setBackground(UI.cardBg(this));
        int p = UI.dp(this, 16); card.setPadding(p, p, p, p);

        TextView label = UI.tv(this, "الحصة القادمة", 12, UI.TEXT_DIM, UI.reg());
        card.addView(label);
        card.addView(UI.space(this, 6));

        String todayId = todayDayId();
        Calendar cal = Calendar.getInstance();
        int nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);

        JSONObject current = null, next = null;
        JSONObject curP = null, nextP = null;
        if (todayId != null) {
            List<JSONObject> today = dayEntries(todayId);
            for (JSONObject e : today) {
                JSONObject per = periods.get(e.optString("period_id"));
                if (per == null) continue;
                int s = hhmmToMin(per.optString("start_time")), en = hhmmToMin(per.optString("end_time"));
                if (nowMin >= s && nowMin < en) { current = e; curP = per; break; }
                if (nowMin < s && next == null) { next = e; nextP = per; }
            }
        }

        if (current == null && next == null) {
            TextView t = UI.tv(this, "مفيش حصص النهاردة", 20, UI.TEXT_BRIGHT, UI.bold());
            card.addView(t);
            TextView s2 = UI.tv(this, "أقرب حصة في أول يوم دراسي", 13, UI.TEXT_DIM, UI.reg());
            card.addView(s2);
        } else {
            JSONObject e = current != null ? current : next;
            JSONObject per = current != null ? curP : nextP;
            JSONObject subj = subjects.get(e.optString("subject_id"));
            JSONObject cls = classes.get(e.optString("class_id"));
            String sname = subj == null ? "—" : subj.optString("name_ar");
            int scol = UI.parseColor(subj == null ? null : subj.optString("color_hex"), UI.GOLD);
            TextView t = UI.tv(this, sname, 24, scol, UI.bold());
            card.addView(t);
            String meta = "فصل " + (cls == null ? "—" : cls.optString("code")) + " · " + per.optString("name_ar") + " · " + hhmm(per.optString("start_time")) + " - " + hhmm(per.optString("end_time"));
            card.addView(UI.tv(this, meta, 13, UI.TEXT, UI.reg()));
            String tag;
            if (current != null) tag = "دلوقتي";
            else {
                int diff = hhmmToMin(per.optString("start_time")) - nowMin;
                tag = diff >= 60 ? "بعد " + (diff / 60) + " ساعة" + (diff % 60 > 0 ? " و" + (diff % 60) + " دقيقة" : "") : "بعد " + diff + " دقيقة";
            }
            TextView chip = UI.chip(this, tag, true);
            LinearLayout.LayoutParams cp = UI.lpMargins(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0, UI.dp(this, 10), 0, 0);
            card.addView(chip, cp);
        }
        return card;
    }

    private View buildRow(JSONObject e, Map<String, JSONObject> periods, Map<String, JSONObject> classes, Map<String, JSONObject> subjects, boolean isToday) throws Exception {
        JSONObject per = periods.get(e.optString("period_id"));
        JSONObject subj = subjects.get(e.optString("subject_id"));
        JSONObject cls = classes.get(e.optString("class_id"));
        int scol = UI.parseColor(subj == null ? null : subj.optString("color_hex"), UI.GOLD);

        boolean isNow = false;
        if (isToday && per != null) {
            Calendar cal = Calendar.getInstance();
            int nowMin = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
            isNow = nowMin >= hhmmToMin(per.optString("start_time")) && nowMin < hhmmToMin(per.optString("end_time"));
        }

        LinearLayout row = UI.hrow(this);
        row.setBackground(UI.cardBg(this));
        int ph = UI.dp(this, 14), pv = UI.dp(this, 12);
        row.setPadding(ph, pv, ph, pv);

        /* time column */
        LinearLayout time = UI.vcol(this);
        TextView t1 = UI.tv(this, hhmm(per == null ? "" : per.optString("start_time")), 13, UI.TEXT_BRIGHT, UI.semi());
        TextView t2 = UI.tv(this, hhmm(per == null ? "" : per.optString("end_time")), 11, UI.TEXT_DIM, UI.reg());
        t1.setGravity(Gravity.CENTER); t2.setGravity(Gravity.CENTER);
        time.addView(t1); time.addView(t2);
        row.addView(time, UI.lp(UI.dp(this, 56), LinearLayout.LayoutParams.WRAP_CONTENT));

        View dot = new View(this);
        dot.setBackground(UI.dot(scol, this));
        LinearLayout.LayoutParams dp2 = UI.lpMargins(UI.dp(this, 10), UI.dp(this, 10), UI.dp(this, 10), 0, UI.dp(this, 10), 0);
        row.addView(dot, dp2);

        LinearLayout mid = UI.vcol(this);
        TextView sn = UI.tv(this, subj == null ? "—" : subj.optString("name_ar"), 15, UI.TEXT_BRIGHT, UI.semi());
        mid.addView(sn);
        LinearLayout meta = UI.hrow(this);
        meta.addView(UI.tv(this, "فصل " + (cls == null ? "—" : cls.optString("code")), 12, UI.TEXT_DIM, UI.reg()));
        int half = e.optInt("half", 0);
        if (half != 0) {
            TextView h = UI.tv(this, "  ·  " + (half == 1 ? "النصف الأول" : "النصف الثاني"), 12, UI.GOLD, UI.reg());
            meta.addView(h);
        }
        meta.addView(UI.tv(this, "  ·  " + (per == null ? "" : per.optString("name_ar")), 12, UI.TEXT_DIM, UI.reg()));
        mid.addView(meta);
        row.addView(mid, UI.lpWeight(1));

        if (isNow) {
            TextView now = UI.chip(this, "الآن", true);
            row.addView(now);
        }

        LinearLayout wrap = UI.vcol(this);
        wrap.addView(row);
        wrap.addView(UI.space(this, 8));
        return wrap;
    }

    private void swap(View v) {
        root.removeAllViews();
        root.addView(v);
    }
}
