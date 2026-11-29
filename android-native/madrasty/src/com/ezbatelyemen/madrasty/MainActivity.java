package com.ezbatelyemen.madrasty;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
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
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;

import com.ezbatelyemen.common.Fx;
import com.ezbatelyemen.common.SB;
import com.ezbatelyemen.common.UI;
import com.ezbatelyemen.common.WrapLayout;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {
    private SB sb;
    private FrameLayout content;
    private JSONObject data;
    private String view = "home";     // home | teachers | timetable | more
    private String classId, dayId;
    private boolean offline = false;
    private boolean justUpdated = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        UI.initFonts(this);
        sb = new SB(this, "ms.session");
        Window w = getWindow();
        w.setStatusBarColor(UI.BG);
        w.setNavigationBarColor(UI.BG);
        FrameLayout root = new FrameLayout(this);
        root.addView(new Fx.BgView(this), new FrameLayout.LayoutParams(-1, -1));
        content = new FrameLayout(this);
        root.addView(content, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);

        if (sb.session == null) { showLogin(null); return; }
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
                    sb.clearSession(MainActivity.this); showLogin(null); return;
                }
                if ("not_admin".equals(e.getMessage())) { showLogin("الحساب ده مش حساب إدارة."); return; }
                if (data != null) { offline = true; render(); }
                else showError("تعذر تحميل البيانات", SB.arabicError(e));
            }
        });
    }

    /** Light change check: version + entries + teachers markers. Full reload only on real change. */
    private void syncCheck() {
        SB.bg(new SB.Task<Boolean>() { public Boolean run() throws Exception {
            JSONObject d = data;
            JSONArray versions = sb.rest("/rest/v1/timetable_versions?select=id,title,status,published_at&status=eq.published&limit=1");
            JSONObject version = versions.length() > 0 ? versions.getJSONObject(0) : null;
            String oldV = d.has("current") ? d.getJSONObject("current").optString("id") + "|" + d.getJSONObject("current").optString("published_at") : "none";
            String newV = version != null ? version.optString("id") + "|" + version.optString("published_at") : "none";
            if (!oldV.equals(newV)) return true;
            if (version == null) return false;
            JSONArray entries = sb.rest("/rest/v1/timetable_entries?select=id,updated_at&version_id=eq." + version.getString("id"));
            if (rowsMarker(entries) != rowsMarker(d.getJSONArray("entries"))) return true;
            JSONArray teachers = sb.rest("/rest/v1/teachers?select=id,updated_at");
            return rowsMarker(teachers) != rowsMarker(d.getJSONArray("teachers"));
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
                if (e instanceof SB.ApiException && ((SB.ApiException) e).status == 401) { sb.clearSession(MainActivity.this); showLogin(null); return; }
                offline = true; render();
            }
        });
    }

    private static long rowsMarker(JSONArray rows) {
        long h = rows.length();
        for (int i = 0; i < rows.length(); i++) {
            JSONObject e = rows.optJSONObject(i);
            if (e == null) continue;
            h = h * 31 + e.optString("id").hashCode();
            h = h * 31 + e.optString("updated_at").hashCode();
        }
        return h;
    }

    private JSONObject loadData() throws Exception {
        String uid = sb.userId();
        JSONArray profiles = sb.rest("/rest/v1/profiles?select=full_name,role,is_active&id=eq." + uid);
        if (profiles.length() == 0) throw new Exception("not_admin");
        JSONObject profile = profiles.getJSONObject(0);
        if (!"admin".equals(profile.optString("role")) || !profile.optBoolean("is_active")) throw new Exception("not_admin");
        JSONArray teachers = sb.rest("/rest/v1/teachers?select=id,full_name,email,weekly_quota,is_active,updated_at&order=full_name");
        JSONArray teacherSubjects = sb.rest("/rest/v1/teacher_subjects?select=teacher_id,subject_id");
        JSONArray subjects = sb.rest("/rest/v1/subjects?select=id,name_ar,color_hex&order=name_ar");
        JSONArray classes = sb.rest("/rest/v1/classes?select=id,code,full_name&order=code");
        JSONArray days = sb.rest("/rest/v1/school_days?select=id,name_ar,day_of_week,sort_order&is_school_day=eq.true&order=sort_order");
        JSONArray periods = sb.rest("/rest/v1/periods?select=id,name_ar,start_time,end_time,is_break,sort_order&is_active=eq.true&order=sort_order");
        JSONArray versions = sb.rest("/rest/v1/timetable_versions?select=id,title,status,created_at,published_at&order=created_at.desc&limit=5");
        JSONObject current = null;
        for (int i = 0; i < versions.length(); i++) {
            JSONObject v = versions.getJSONObject(i);
            if ("published".equals(v.optString("status"))) { current = v; break; }
        }
        if (current == null && versions.length() > 0) current = versions.getJSONObject(0);
        JSONArray entries = current != null
                ? sb.rest("/rest/v1/timetable_entries?select=id,class_id,subject_id,teacher_id,school_day_id,period_id,half,is_cancelled,updated_at&version_id=eq." + current.getString("id"))
                : new JSONArray();
        JSONObject d = new JSONObject();
        d.put("profile", profile);
        d.put("teachers", teachers); d.put("teacherSubjects", teacherSubjects); d.put("subjects", subjects);
        d.put("classes", classes); d.put("days", days); d.put("periods", periods);
        d.put("versions", versions);
        if (current != null) d.put("current", current);
        d.put("entries", entries);
        d.put("synced_at", System.currentTimeMillis());
        return d;
    }

    /* ================= helpers ================= */
    private static Map<String, JSONObject> byId(JSONArray arr) throws Exception {
        Map<String, JSONObject> m = new HashMap<>();
        for (int i = 0; i < arr.length(); i++) { JSONObject o = arr.getJSONObject(i); m.put(o.getString("id"), o); }
        return m;
    }
    private static String hhmm(String t) { return t == null ? "" : t.substring(0, Math.min(5, t.length())); }
    private static String fmtSync(long ts) { return new SimpleDateFormat("h:mm a", new Locale("ar")).format(new Date(ts)); }

    private void swap(View v) { content.removeAllViews(); content.addView(v); }

    private void showSplash() {
        LinearLayout l = UI.vcol(this);
        l.setGravity(Gravity.CENTER);
        FrameLayout mark = new FrameLayout(this);
        int hs = UI.dp(this, 140);
        mark.addView(new Fx.HaloView(this, UI.GOLD, .5f), new FrameLayout.LayoutParams(hs, hs, Gravity.CENTER));
        ImageView logo = new ImageView(this);
        logo.setImageResource(getResources().getIdentifier("ic_launcher", "mipmap", getPackageName()));
        int ls = UI.dp(this, 76);
        mark.addView(logo, new FrameLayout.LayoutParams(ls, ls, Gravity.CENTER));
        l.addView(mark, UI.lp(hs, hs));
        l.addView(UI.space(this, 16));
        l.addView(UI.tv(this, "مدرستي", 26, Fx.TEXT2, UI.bold()));
        l.addView(UI.tv(this, "لوحة إدارة المدرسة", 13, Fx.MUTED, UI.reg()));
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
    private void showLogin(String presetErr) {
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
        l.addView(UI.tv(this, "مدرستي", 24, Fx.TEXT2, UI.bold()));
        l.addView(UI.tv(this, "لوحة إدارة المدرسة", 13, Fx.MUTED, UI.reg()));
        l.addView(UI.space(this, 26));

        LinearLayout card = UI.vcol(this);
        card.setBackground(Fx.card(this));
        int cp = UI.dp(this, 20); card.setPadding(cp, cp, cp, cp);
        l.addView(card, UI.lp(-1, -2));

        final FrameLayout emailF = makeField(card, "إيميل الإدارة", R.drawable.ic_mail, false);
        final FrameLayout passF = makeField(card, "كلمة السر", R.drawable.ic_lock, true);
        final EditText email = (EditText) emailF.getTag();
        final EditText pass = (EditText) passF.getTag();

        final TextView err = UI.tv(this, presetErr == null ? "" : presetErr, 13, UI.RED, UI.reg());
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
    }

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
        parent.addView(f, UI.lpMargins(-1, -2, 0, 0, 0, UI.dp(this, 12)));
        return f;
    }

    /* ================= app shell ================= */
    private void showApp() {
        try {
            if (classId == null && data.getJSONArray("classes").length() > 0)
                classId = data.getJSONArray("classes").getJSONObject(0).getString("id");
            if (dayId == null) {
                int dow = java.util.Calendar.getInstance().get(java.util.Calendar.DAY_OF_WEEK) - 1;
                JSONArray days = data.getJSONArray("days");
                for (int i = 0; i < days.length(); i++) {
                    JSONObject d = days.getJSONObject(i);
                    if (d.optInt("day_of_week") == dow) { dayId = d.getString("id"); break; }
                }
                if (dayId == null && days.length() > 0) dayId = days.getJSONObject(0).getString("id");
            }
        } catch (Exception ignored) {}
        render();
    }

    private void render() {
        LinearLayout shell = UI.vcol(this);
        LinearLayout body = UI.vcol(this);
        int p = UI.dp(this, 18);
        body.setPadding(p, UI.dp(this, 14), p, UI.dp(this, 8));

        body.addView(buildTopbar());
        if (offline) body.addView(buildBanner("نسخة محفوظة على الموبايل — بدون اتصال"));
        else if (justUpdated) { body.addView(buildBanner("اتحدثت البيانات للتو ✓")); justUpdated = false; }

        try {
            if ("home".equals(view)) renderHome(body);
            else if ("teachers".equals(view)) renderTeachers(body);
            else if ("timetable".equals(view)) renderTimetable(body);
            else renderMore(body);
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
            String name = data.getJSONObject("profile").optString("full_name");
            bar.addView(UI.avatar(this, name, 42, 16));
            bar.addView(UI.hspace(this, 11));
            LinearLayout t = UI.vcol(this);
            t.addView(UI.tv(this, "لوحة الإدارة", 11, Fx.MUTED2, UI.reg()));
            t.addView(UI.tv(this, name, 15, Fx.TEXT2, UI.bold()));
            bar.addView(t, UI.lpWeight(1));
        } catch (Exception ignored) {}
        ImageView refresh = UI.icon(this, R.drawable.ic_refresh, 20, Fx.MUTED);
        int rp = UI.dp(this, 10); refresh.setPadding(rp, rp, rp, rp);
        refresh.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { fullLoad(false); } });
        bar.addView(refresh, UI.lp(UI.dp(this, 40), UI.dp(this, 40)));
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
        bar.setPadding(UI.dp(this, 10), UI.dp(this, 10), UI.dp(this, 10), UI.dp(this, 12));
        bar.addView(tabItem("لوحة", "home", R.drawable.ic_home));
        bar.addView(UI.hspace(this, 6));
        bar.addView(tabItem("المدرسون", "teachers", R.drawable.ic_users));
        bar.addView(UI.hspace(this, 6));
        bar.addView(tabItem("الجدول", "timetable", R.drawable.ic_cal));
        bar.addView(UI.hspace(this, 6));
        bar.addView(tabItem("المزيد", "more", R.drawable.ic_dots));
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
        TextView tl = UI.tv(this, label, 10, on ? UI.GOLD : Fx.MUTED2, on ? UI.bold() : UI.semi());
        tl.setLayoutParams(new LinearLayout.LayoutParams(-1, -2));
        tl.setGravity(Gravity.CENTER);
        tl.setSingleLine(true);
        item.addView(tl);
        item.setLayoutParams(UI.lpWeight(1));
        item.setOnClickListener(new View.OnClickListener() { public void onClick(View x) { view = v; render(); } });
        return item;
    }

    /* ================= home ================= */
    private void renderHome(LinearLayout body) throws Exception {
        int activeTeachers = 0;
        JSONArray teachers = data.getJSONArray("teachers");
        for (int i = 0; i < teachers.length(); i++) if (teachers.getJSONObject(i).optBoolean("is_active")) activeTeachers++;
        int activeEntries = 0;
        JSONArray entries = data.getJSONArray("entries");
        for (int i = 0; i < entries.length(); i++) if (!entries.getJSONObject(i).optBoolean("is_cancelled")) activeEntries++;
        int classCount = data.getJSONArray("classes").length();
        String verStatus = data.has("current") ? ("published".equals(data.getJSONObject("current").optString("status")) ? "معتمد" : "مسودة") : "—";

        LinearLayout g1 = UI.hrow(this);
        g1.addView(statCard(String.valueOf(activeTeachers), "معلم نشط", R.drawable.ic_users, true), UI.lpWeight(1));
        g1.addView(UI.hspace(this, 10));
        g1.addView(statCard(String.valueOf(activeEntries), "حصة في الجدول", R.drawable.ic_cal, false), UI.lpWeight(1));
        body.addView(g1, UI.lpMargins(-1, -2, 0, UI.dp(this, 6), 0, 0));
        body.addView(UI.space(this, 10));
        LinearLayout g2 = UI.hrow(this);
        g2.addView(statCard(String.valueOf(classCount), "فصل", R.drawable.ic_home, false), UI.lpWeight(1));
        g2.addView(UI.hspace(this, 10));
        g2.addView(statCard(verStatus, "حالة الجدول", R.drawable.ic_list, true), UI.lpWeight(1));
        body.addView(g2);
        body.addView(UI.space(this, 16));

        if (data.has("current")) {
            JSONObject cur = data.getJSONObject("current");
            LinearLayout card = UI.vcol(this);
            card.setBackground(Fx.verCard(this));
            int cp = UI.dp(this, 18); card.setPadding(cp, cp, cp, cp);
            card.addView(UI.tv(this, "النسخة الحالية", 11, UI.GOLD, UI.bold()));
            card.addView(UI.space(this, 6));
            card.addView(UI.tv(this, cur.optString("title"), 17, Fx.TEXT2, UI.bold()));
            card.addView(UI.space(this, 6));
            card.addView(UI.metaChip(this, "الحالة: " + verStatus, "published".equals(cur.optString("status"))));
            body.addView(card);
        }
    }

    private View statCard(String num, String label, int iconRes, boolean gold) {
        LinearLayout card = UI.vcol(this);
        GradientDrawable bg = (GradientDrawable) Fx.grad(new int[]{0x0DFFFFFF, 0x04FFFFFF}, GradientDrawable.Orientation.TL_BR, 20, this);
        bg.setStroke(UI.dp(this, 1), Fx.LINE);
        card.setBackground(bg);
        int cp = UI.dp(this, 16); card.setPadding(cp, cp, cp, cp);
        LinearLayout top = UI.hrow(this);
        LinearLayout ic = UI.vcol(this);
        ic.setBackground(UI.round(0x1FD9B36C, 10, this));
        int ip = UI.dp(this, 6); ic.setPadding(ip, ip, ip, ip);
        ic.addView(UI.icon(this, iconRes, 17, UI.GOLD));
        top.addView(ic);
        top.addView(UI.hspace(this, 4), UI.lpWeight(1));
        card.addView(top);
        card.addView(UI.space(this, 10));
        card.addView(UI.tv(this, num, 24, gold ? UI.GOLD : Fx.TEXT2, UI.bold()));
        card.addView(UI.space(this, 2));
        card.addView(UI.tv(this, label, 12, Fx.MUTED, UI.reg()));
        return card;
    }

    /* ================= timetable ================= */
    private void renderTimetable(LinearLayout body) throws Exception {
        LinearLayout st = UI.hrow(this);
        st.addView(UI.tv(this, "الجدول", 15, Fx.TEXT2, UI.bold()), UI.lpWeight(1));
        body.addView(st, UI.lpMargins(-1, -2, 0, UI.dp(this, 8), 0, UI.dp(this, 10)));

        HorizontalScrollView cScroll = new HorizontalScrollView(this);
        cScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout cChips = UI.hrow(this);
        JSONArray classes = data.getJSONArray("classes");
        for (int i = 0; i < classes.length(); i++) {
            JSONObject cls = classes.getJSONObject(i);
            final String id = cls.getString("id");
            TextView chip = UI.chip(this, cls.optString("code"), id.equals(classId));
            chip.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { classId = id; render(); } });
            cChips.addView(chip, UI.lpMargins(-2, -2, 0, 0, UI.dp(this, 8), 0));
        }
        cScroll.addView(cChips);
        body.addView(cScroll);
        body.addView(UI.space(this, 10));

        HorizontalScrollView dScroll = new HorizontalScrollView(this);
        dScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout dChips = UI.hrow(this);
        JSONArray days = data.getJSONArray("days");
        for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.getJSONObject(i);
            final String id = d.getString("id");
            TextView chip = UI.chip(this, d.optString("name_ar"), id.equals(dayId));
            chip.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { dayId = id; render(); } });
            dChips.addView(chip, UI.lpMargins(-2, -2, 0, 0, UI.dp(this, 8), 0));
        }
        dScroll.addView(dChips);
        body.addView(dScroll);
        body.addView(UI.space(this, 14));

        Map<String, JSONObject> subs = byId(data.getJSONArray("subjects"));
        Map<String, JSONObject> tch = byId(data.getJSONArray("teachers"));
        JSONArray periods = data.getJSONArray("periods");
        JSONArray entries = data.getJSONArray("entries");
        boolean any = false;
        for (int i = 0; i < periods.length(); i++) {
            JSONObject per = periods.getJSONObject(i);
            if (per.optBoolean("is_break")) continue;
            final String periodId = per.getString("id");
            JSONArray list = new JSONArray();
            for (int j = 0; j < entries.length(); j++) {
                JSONObject e = entries.getJSONObject(j);
                if (classId.equals(e.optString("class_id")) && dayId.equals(e.optString("school_day_id"))
                        && periodId.equals(e.optString("period_id")) && !e.optBoolean("is_cancelled")) list.put(e);
            }
            if (list.length() == 0) { body.addView(addRow(per, periodId)); any = true; }
            else {
                for (int j = 0; j < list.length(); j++) { body.addView(entryRow(per, list.getJSONObject(j), subs, tch)); any = true; }
            }
        }
        if (!any) {
            TextView empty = UI.tv(this, "مفيش حصص.", 13, Fx.MUTED2, UI.reg());
            empty.setGravity(Gravity.CENTER);
            body.addView(empty);
        }
        body.addView(UI.space(this, 8));
    }

    private View timeCol(JSONObject per) {
        LinearLayout time = UI.vcol(this);
        time.setGravity(Gravity.CENTER);
        time.addView(UI.tv(this, per.optString("name_ar").replace("الحصة ", ""), 11, Fx.MUTED2, UI.bold()));
        TextView t1 = UI.tv(this, hhmm(per.optString("start_time")), 12, 0xFFC9D2E3, UI.bold());
        t1.setTextDirection(View.TEXT_DIRECTION_LTR);
        TextView t2 = UI.tv(this, hhmm(per.optString("end_time")), 10, Fx.MUTED2, UI.reg());
        t2.setTextDirection(View.TEXT_DIRECTION_LTR);
        time.addView(t1); time.addView(t2);
        time.setLayoutParams(UI.lp(UI.dp(this, 58), -2));
        return time;
    }

    private View addRow(JSONObject per, final String periodId) {
        LinearLayout row = UI.hrow(this);
        row.setBackground(Fx.row(this, false));
        int pv = UI.dp(this, 14);
        row.setPadding(0, pv, UI.dp(this, 14), pv);
        View bar = new View(this);
        bar.setBackground(UI.round(0xFF2A3550, 3, this));
        row.addView(bar, UI.lpMargins(UI.dp(this, 3), -1, 0, UI.dp(this, 10), UI.dp(this, 12), UI.dp(this, 10)));
        row.addView(timeCol(per));
        View div = new View(this);
        div.setBackgroundColor(Fx.LINE);
        row.addView(div, UI.lpMargins(1, -1, 0, UI.dp(this, 6), UI.dp(this, 12), UI.dp(this, 6)));
        TextView plus = UI.tv(this, "+ إضافة حصة", 14, Fx.MUTED2, UI.semi());
        plus.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(plus, UI.lpWeight(1));
        row.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { openSlot(periodId, null); } });
        LinearLayout wrap = UI.vcol(this);
        wrap.addView(row); wrap.addView(UI.space(this, 10));
        return wrap;
    }

    private View entryRow(JSONObject per, final JSONObject entry, Map<String, JSONObject> subs, Map<String, JSONObject> tch) {
        JSONObject s = subs.get(entry.optString("subject_id"));
        JSONObject t = tch.get(entry.optString("teacher_id"));
        int scol = UI.parseColor(s == null ? null : s.optString("color_hex"), 0xFF3B4A66);
        LinearLayout row = UI.hrow(this);
        row.setBackground(Fx.row(this, false));
        int pv = UI.dp(this, 14);
        row.setPadding(0, pv, UI.dp(this, 14), pv);
        View bar = new View(this);
        bar.setBackground(UI.round(scol, 3, this));
        row.addView(bar, UI.lpMargins(UI.dp(this, 3), -1, 0, UI.dp(this, 10), UI.dp(this, 12), UI.dp(this, 10)));
        row.addView(timeCol(per));
        View div = new View(this);
        div.setBackgroundColor(Fx.LINE);
        row.addView(div, UI.lpMargins(1, -1, 0, UI.dp(this, 6), UI.dp(this, 12), UI.dp(this, 6)));
        Fx.DotView dot = new Fx.DotView(this, scol);
        row.addView(dot, UI.lpMargins(UI.dp(this, 20), UI.dp(this, 20), 0, 0, UI.dp(this, 10), 0));
        LinearLayout mid = UI.vcol(this);
        mid.addView(UI.tv(this, s == null ? "مادة" : s.optString("name_ar"), 15, Fx.TEXT2, UI.bold()));
        LinearLayout meta = UI.hrow(this);
        meta.addView(UI.tv(this, t == null ? "—" : t.optString("full_name"), 12, Fx.MUTED, UI.reg()));
        int half = entry.optInt("half", 0);
        if (half != 0) {
            meta.addView(UI.hspace(this, 8));
            meta.addView(UI.tagHalf(this, half == 1 ? "نصف أول" : "نصف تاني"));
        }
        mid.addView(meta);
        row.addView(mid, UI.lpWeight(1));
        row.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { openSlot(entry.optString("period_id"), entry.optString("id")); } });
        LinearLayout wrap = UI.vcol(this);
        wrap.addView(row); wrap.addView(UI.space(this, 10));
        return wrap;
    }

    /* ================= edit slot bottom sheet ================= */
    private void openSlot(final String periodId, final String entryId) {
        if (offline) { toastDialog("وضع عدم الاتصال", "التعديل محتاج إنترنت. اعمل تحديث لما الشبكة ترجع."); return; }
        try {
            JSONObject found = null;
            if (entryId != null) {
                JSONArray entries = data.getJSONArray("entries");
                for (int i = 0; i < entries.length(); i++) {
                    JSONObject e = entries.getJSONObject(i);
                    if (entryId.equals(e.optString("id"))) { found = e; break; }
                }
            }
            final JSONObject entry = found;

            JSONObject per = byId(data.getJSONArray("periods")).get(periodId);
            JSONObject cls = byId(data.getJSONArray("classes")).get(classId);
            JSONObject day = byId(data.getJSONArray("days")).get(dayId);

            final Dialog dialog = new Dialog(this, android.R.style.Theme_Translucent_NoTitleBar);
            LinearLayout box = UI.vcol(this);
            box.setBackground(Fx.sheetBg(this));
            int bp = UI.dp(this, 18);
            box.setPadding(bp, UI.dp(this, 10), bp, bp);

            View handle = new View(this);
            handle.setBackground(UI.round(0x33FFFFFF, 999, this));
            LinearLayout.LayoutParams hp = UI.lp(UI.dp(this, 40), UI.dp(this, 4));
            hp.gravity = Gravity.CENTER_HORIZONTAL;
            box.addView(handle, hp);
            box.addView(UI.space(this, 12));

            String title = (cls == null ? "" : cls.optString("code")) + " · " + (day == null ? "" : day.optString("name_ar")) + " · " + (per == null ? "" : per.optString("name_ar"));
            box.addView(UI.tv(this, title, 16, Fx.TEXT2, UI.bold()));
            box.addView(UI.space(this, 12));

            box.addView(UI.tv(this, "المادة", 13, Fx.MUTED, UI.bold()));
            box.addView(UI.space(this, 6));
            final WrapLayout subjChips = new WrapLayout(this, UI.dp(this, 8), UI.dp(this, 8));
            box.addView(subjChips);
            box.addView(UI.space(this, 10));
            box.addView(UI.tv(this, "المدرس", 13, Fx.MUTED, UI.bold()));
            box.addView(UI.space(this, 6));
            final WrapLayout tchChips = new WrapLayout(this, UI.dp(this, 8), UI.dp(this, 8));
            box.addView(tchChips);

            final String[] chosen = new String[2];
            if (entry != null) { chosen[0] = entry.optString("subject_id"); chosen[1] = entry.optString("teacher_id"); }

            JSONArray subjects = data.getJSONArray("subjects");
            for (int i = 0; i < subjects.length(); i++) {
                JSONObject s = subjects.getJSONObject(i);
                final String id = s.getString("id");
                final TextView chip = UI.chip(this, s.optString("name_ar"), id.equals(chosen[0]));
                chip.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
                    chosen[0] = id;
                    for (int k = 0; k < subjChips.getChildCount(); k++) UI.chipState((TextView) subjChips.getChildAt(k), subjChips.getChildAt(k) == v, MainActivity.this);
                }});
                subjChips.addView(chip);
            }
            JSONArray teachers = data.getJSONArray("teachers");
            for (int i = 0; i < teachers.length(); i++) {
                JSONObject t = teachers.getJSONObject(i);
                if (!t.optBoolean("is_active")) continue;
                final String id = t.getString("id");
                final TextView chip = UI.chip(this, t.optString("full_name"), id.equals(chosen[1]));
                chip.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
                    chosen[1] = id;
                    for (int k = 0; k < tchChips.getChildCount(); k++) UI.chipState((TextView) tchChips.getChildAt(k), tchChips.getChildAt(k) == v, MainActivity.this);
                }});
                tchChips.addView(chip);
            }

            box.addView(UI.space(this, 10));
            final TextView err = UI.tv(this, "", 13, UI.RED, UI.reg());
            box.addView(err);
            box.addView(UI.space(this, 6));
            final TextView save = UI.primaryBtn(this, "حفظ");
            box.addView(save, UI.lp(-1, -2));
            if (entry != null) {
                box.addView(UI.space(this, 8));
                final TextView del = UI.ghostBtn(this, "حذف الحصة", UI.RED);
                GradientDrawable dg = UI.round(0x14E2685F, 16, this);
                dg.setStroke(UI.dp(this, 1), 0x47E2685F);
                del.setBackground(dg);
                box.addView(del, UI.lp(-1, -2));
                del.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
                    new AlertDialog.Builder(MainActivity.this)
                            .setMessage("تحذف الحصة؟")
                            .setPositiveButton("احذف", new android.content.DialogInterface.OnClickListener() {
                                public void onClick(android.content.DialogInterface dd, int w) {
                                    del.setEnabled(false); del.setText("جاري الحذف...");
                                    SB.bg(new SB.Task<JSONObject>() { public JSONObject run() throws Exception {
                                        sb.api("/api/timetable/entry?id=" + entry.getString("id"), "DELETE", null);
                                        return null;
                                    }}, new SB.Cb<JSONObject>() {
                                        public void ok(JSONObject x) { dialog.dismiss(); fullLoad(false); }
                                        public void err(Exception e) { del.setEnabled(true); del.setText("حذف الحصة"); err.setText(e.getMessage()); }
                                    });
                                }
                            })
                            .setNegativeButton("إلغاء", null)
                            .show();
                }});
            }

            save.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
                err.setText("");
                if (chosen[0] == null || chosen[1] == null) { err.setText("اختر المادة والمدرس."); return; }
                save.setEnabled(false); save.setText("جاري الحفظ...");
                final JSONObject body = new JSONObject();
                try {
                    body.put("version_id", data.getJSONObject("current").getString("id"));
                    body.put("class_id", classId);
                    body.put("subject_id", chosen[0]);
                    body.put("teacher_id", chosen[1]);
                    body.put("school_day_id", dayId);
                    body.put("period_id", periodId);
                } catch (Exception ex) { return; }
                SB.bg(new SB.Task<JSONObject>() { public JSONObject run() throws Exception {
                    if (entry != null) sb.api("/api/timetable/entry?id=" + entry.getString("id"), "DELETE", null);
                    sb.api("/api/timetable/entry", "POST", body);
                    return null;
                }}, new SB.Cb<JSONObject>() {
                    public void ok(JSONObject x) { dialog.dismiss(); fullLoad(false); }
                    public void err(Exception e) { save.setEnabled(true); save.setText("حفظ"); err.setText(e.getMessage()); }
                });
            }});

            box.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            dialog.setContentView(box);
            dialog.show();
            Window w = dialog.getWindow();
            if (w != null) {
                w.setLayout(-1, -2);
                w.setGravity(Gravity.BOTTOM);
                w.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0x00000000));
                w.setDimAmount(0.55f);
            }
        } catch (Exception e) {
            toastDialog("خطأ", String.valueOf(e.getMessage()));
        }
    }

    private void toastDialog(String title, String msg) {
        new AlertDialog.Builder(this).setTitle(title).setMessage(msg).setPositiveButton("تمام", null).show();
    }

    /* ================= teachers ================= */
    private void renderTeachers(LinearLayout body) throws Exception {
        LinearLayout st = UI.hrow(this);
        st.addView(UI.tv(this, "المدرسون", 15, Fx.TEXT2, UI.bold()), UI.lpWeight(1));
        st.addView(UI.pill(this, countActiveTeachers() + " معلم"));
        body.addView(st, UI.lpMargins(-1, -2, 0, UI.dp(this, 8), 0, UI.dp(this, 10)));

        Map<String, JSONObject> subs = byId(data.getJSONArray("subjects"));
        JSONArray entries = data.getJSONArray("entries");
        JSONArray teachers = data.getJSONArray("teachers");
        JSONArray tsubs = data.getJSONArray("teacherSubjects");
        for (int i = 0; i < teachers.length(); i++) {
            JSONObject t = teachers.getJSONObject(i);
            if (!t.optBoolean("is_active")) continue;
            String tid = t.getString("id");
            double count = 0;
            for (int j = 0; j < entries.length(); j++) {
                JSONObject e = entries.getJSONObject(j);
                if (tid.equals(e.optString("teacher_id")) && !e.optBoolean("is_cancelled"))
                    count += e.optInt("half", 0) == 0 ? 1 : 0.5;
            }
            StringBuilder mine = new StringBuilder();
            for (int j = 0; j < tsubs.length(); j++) {
                JSONObject ts = tsubs.getJSONObject(j);
                if (tid.equals(ts.optString("teacher_id"))) {
                    JSONObject s = subs.get(ts.optString("subject_id"));
                    if (s != null) { if (mine.length() > 0) mine.append("، "); mine.append(s.optString("name_ar")); }
                }
            }
            String ctxt = (count == Math.floor(count)) ? String.valueOf((int) count) : String.valueOf(count);
            LinearLayout card = UI.vcol(this);
            card.setBackground(Fx.card(this, 18));
            int cp = UI.dp(this, 14); card.setPadding(cp, cp, cp, cp);
            LinearLayout top = UI.hrow(this);
            top.addView(UI.avatar(this, t.optString("full_name"), 40, 15));
            top.addView(UI.hspace(this, 10));
            LinearLayout nm = UI.vcol(this);
            nm.addView(UI.tv(this, t.optString("full_name"), 15, Fx.TEXT2, UI.bold()));
            nm.addView(UI.tv(this, mine.length() > 0 ? mine.toString() : "مفيش مواد", 12, Fx.MUTED, UI.reg()));
            top.addView(nm, UI.lpWeight(1));
            top.addView(UI.metaChip(this, ctxt + " / " + t.optInt("weekly_quota", 24), true));
            card.addView(top);
            body.addView(card);
            body.addView(UI.space(this, 10));
        }
    }

    private int countActiveTeachers() throws Exception {
        int n = 0;
        JSONArray teachers = data.getJSONArray("teachers");
        for (int i = 0; i < teachers.length(); i++) if (teachers.getJSONObject(i).optBoolean("is_active")) n++;
        return n;
    }

    /* ================= more ================= */
    private void renderMore(LinearLayout body) throws Exception {
        JSONObject profile = data.getJSONObject("profile");
        LinearLayout card = UI.vcol(this);
        card.setBackground(Fx.card(this));
        int cp = UI.dp(this, 24); card.setPadding(cp, cp, cp, cp);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.addView(UI.avatar(this, profile.optString("full_name"), 76, 28));
        card.addView(UI.space(this, 12));
        card.addView(UI.tv(this, profile.optString("full_name"), 18, Fx.TEXT2, UI.bold()));
        TextView em = UI.tv(this, sb.userEmail() == null ? "" : sb.userEmail(), 12, Fx.MUTED, UI.reg());
        em.setTextDirection(View.TEXT_DIRECTION_LTR);
        card.addView(em);
        body.addView(card, UI.lpMargins(-1, -2, 0, UI.dp(this, 8), 0, UI.dp(this, 14)));

        LinearLayout rows = UI.vcol(this);
        rows.setBackground(Fx.card(this));
        int rp = UI.dp(this, 16); rows.setPadding(rp, UI.dp(this, 6), rp, UI.dp(this, 6));
        addKv(rows, "نسخة الجدول", data.has("current") ? data.getJSONObject("current").optString("title") : "—");
        addKv(rows, "حالة النسخة", data.has("current") && "published".equals(data.getJSONObject("current").optString("status")) ? "معتمد" : "مسودة");
        addKv(rows, "آخر تحديث", fmtSync(data.optLong("synced_at")));
        addKv(rows, "الحالة", offline ? "بدون اتصال (نسخة محفوظة)" : "متصل");
        body.addView(rows, UI.lpMargins(-1, -2, 0, 0, 0, UI.dp(this, 14)));

        TextView refresh = UI.ghostBtn(this, "تحديث البيانات", Fx.TEXT2);
        body.addView(refresh, UI.lpMargins(-1, -2, 0, 0, 0, UI.dp(this, 10)));
        TextView logout = UI.ghostBtn(this, "تسجيل الخروج", UI.RED);
        GradientDrawable dg = UI.round(0x14E2685F, 16, this);
        dg.setStroke(UI.dp(this, 1), 0x47E2685F);
        logout.setBackground(dg);
        body.addView(logout, UI.lp(-1, -2));

        refresh.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { fullLoad(false); } });
        logout.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { sb.clearSession(MainActivity.this); classId = null; dayId = null; view = "home"; showLogin(null); } });
    }

    private void addKv(LinearLayout rows, String k, String v) {
        LinearLayout kv = UI.hrow(this);
        int pv = UI.dp(this, 13);
        kv.setPadding(0, pv, 0, pv);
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
