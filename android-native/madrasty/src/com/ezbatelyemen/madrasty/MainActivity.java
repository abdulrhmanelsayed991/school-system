package com.ezbatelyemen.madrasty;

import android.app.Activity;
import android.app.AlertDialog;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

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
    private FrameLayout root;
    private JSONObject data;   // {profile, teachers[], teacherSubjects[], subjects[], classes[], days[], periods[], versions[], current, entries[], synced_at}
    private String view = "home"; // home | timetable | teachers | more
    private String classId, dayId;
    private boolean offline = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        UI.initFonts(this);
        sb = new SB(this, "ms.session");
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
        showLoading("جاري تحميل بيانات المدرسة...");
        SB.bg(new SB.Task<JSONObject>() { public JSONObject run() throws Exception { return loadData(); } }, new SB.Cb<JSONObject>() {
            public void ok(JSONObject d) { data = d; offline = false; sb.saveCache(MainActivity.this, d); showApp(); }
            public void err(Exception e) {
                if (e instanceof SB.ApiException && (((SB.ApiException) e).status == 401 || ((SB.ApiException) e).status == 403)) {
                    sb.clearSession(MainActivity.this); showLogin(); return;
                }
                if ("not_admin".equals(e.getMessage())) { showLoginMsg("الحساب ده مش حساب إدارة."); return; }
                JSONObject cached = sb.loadCache(MainActivity.this);
                if (cached != null) { data = cached; offline = true; showApp(); }
                else showError("تعذر تحميل البيانات", SB.arabicError(e));
            }
        });
    }

    private JSONObject loadData() throws Exception {
        String uid = sb.userId();
        JSONArray profiles = sb.rest("/rest/v1/profiles?select=full_name,role,is_active&id=eq." + uid);
        if (profiles.length() == 0) throw new Exception("not_admin");
        JSONObject profile = profiles.getJSONObject(0);
        if (!"admin".equals(profile.optString("role")) || !profile.optBoolean("is_active")) throw new Exception("not_admin");
        JSONArray teachers = sb.rest("/rest/v1/teachers?select=id,full_name,email,weekly_quota,is_active&order=full_name");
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
                ? sb.rest("/rest/v1/timetable_entries?select=id,class_id,subject_id,teacher_id,school_day_id,period_id,half,is_cancelled&version_id=eq." + current.getString("id"))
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

    private void swap(View v) { root.removeAllViews(); root.addView(v); }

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

    /* ================= login ================= */
    private void showLogin() { showLoginMsg(null); }

    private void showLoginMsg(String presetErr) {
        ScrollView sv = new ScrollView(this);
        LinearLayout l = UI.vcol(this);
        int p = UI.dp(this, 24); l.setPadding(p, UI.dp(this, 60), p, p);
        l.setGravity(Gravity.CENTER_HORIZONTAL);

        ImageView logo = new ImageView(this);
        try { logo.setImageResource(getResources().getIdentifier("ic_launcher", "mipmap", getPackageName())); } catch (Exception ignored) {}
        logo.setLayoutParams(UI.lp(UI.dp(this, 84), UI.dp(this, 84)));
        l.addView(logo);
        l.addView(UI.space(this, 18));
        l.addView(UI.tv(this, "مدرستي", 30, UI.TEXT_BRIGHT, UI.bold()));
        l.addView(UI.tv(this, "لوحة إدارة المدرسة", 14, UI.TEXT_DIM, UI.reg()));
        l.addView(UI.space(this, 36));

        final EditText email = new EditText(this);
        email.setHint("إيميل الإدارة");
        email.setInputType(InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS | InputType.TYPE_CLASS_TEXT);
        styleInput(email);
        l.addView(email, UI.lpMargins(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0, 0, 0, UI.dp(this, 12)));

        final EditText pass = new EditText(this);
        pass.setHint("كلمة السر");
        pass.setInputType(InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_CLASS_TEXT);
        styleInput(pass);
        l.addView(pass, UI.lpMargins(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0, 0, 0, UI.dp(this, 8)));

        final TextView err = UI.tv(this, presetErr == null ? "" : presetErr, 13, UI.RED, UI.reg());
        err.setGravity(Gravity.CENTER);
        l.addView(err);
        l.addView(UI.space(this, 8));

        final TextView btn = UI.primaryBtn(this, "دخول");
        l.addView(btn, UI.lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        sv.addView(l);
        swap(sv);

        btn.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
            err.setText("");
            btn.setEnabled(false); btn.setText("جاري الدخول...");
            final String em = email.getText().toString().trim(), pw = pass.getText().toString();
            if (em.isEmpty() || pw.isEmpty()) { err.setText("اكتب الإيميل وكلمة السر."); btn.setEnabled(true); btn.setText("دخول"); return; }
            SB.bg(new SB.Task<JSONObject>() { public JSONObject run() throws Exception { return sb.login(em, pw); } }, new SB.Cb<JSONObject>() {
                public void ok(JSONObject s) { boot(); }
                public void err(Exception e) { btn.setEnabled(true); btn.setText("دخول"); err.setText(SB.arabicError(e)); }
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

        FrameLayout contentBox = new FrameLayout(this);
        LinearLayout content = UI.vcol(this);
        int p = UI.dp(this, 16);
        content.setPadding(p, UI.dp(this, 14), p, UI.dp(this, 10));
        try {
            if ("home".equals(view)) renderHome(content);
            else if ("timetable".equals(view)) renderTimetable(content);
            else if ("teachers".equals(view)) renderTeachers(content);
            else renderMore(content);
        } catch (Exception e) {
            content.addView(UI.tv(this, "حصل خطأ في العرض: " + e.getMessage(), 14, UI.RED, UI.reg()));
        }
        ScrollView sv = new ScrollView(this);
        sv.addView(content);
        contentBox.addView(sv);
        shell.addView(contentBox, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1));

        /* bottom nav */
        LinearLayout nav = UI.hrow(this);
        GradientDrawable navBg = UI.round(UI.BG2, 0, this);
        nav.setBackground(navBg);
        nav.setPadding(0, UI.dp(this, 8), 0, UI.dp(this, 8));
        nav.addView(navBtn("الرئيسية", "home"));
        nav.addView(navBtn("الجدول", "timetable"));
        nav.addView(navBtn("المعلمون", "teachers"));
        nav.addView(navBtn("المزيد", "more"));
        shell.addView(nav);
        swap(shell);
    }

    private TextView navBtn(String label, final String v) {
        boolean on = v.equals(view);
        TextView t = UI.tv(this, label, 13, on ? UI.GOLD : UI.TEXT_DIM, on ? UI.bold() : UI.reg());
        t.setGravity(Gravity.CENTER);
        t.setLayoutParams(UI.lpWeight(1));
        int pv = UI.dp(this, 8);
        t.setPadding(0, pv, 0, pv);
        t.setOnClickListener(new View.OnClickListener() { public void onClick(View x) { view = v; render(); } });
        return t;
    }

    /* ================= home ================= */
    private void renderHome(LinearLayout c) throws Exception {
        JSONObject profile = data.getJSONObject("profile");
        c.addView(UI.tv(this, "أهلاً " + profile.optString("full_name"), 22, UI.TEXT_BRIGHT, UI.bold()));
        c.addView(UI.tv(this, "نظرة سريعة على المدرسة" + (offline ? " · نسخة محفوظة" : ""), 13, offline ? UI.GOLD : UI.TEXT_DIM, UI.reg()));
        c.addView(UI.space(this, 16));

        int activeTeachers = 0;
        JSONArray teachers = data.getJSONArray("teachers");
        for (int i = 0; i < teachers.length(); i++) if (teachers.getJSONObject(i).optBoolean("is_active")) activeTeachers++;
        int activeEntries = 0;
        JSONArray entries = data.getJSONArray("entries");
        for (int i = 0; i < entries.length(); i++) if (!entries.getJSONObject(i).optBoolean("is_cancelled")) activeEntries++;
        int classCount = data.getJSONArray("classes").length();
        String verStatus = data.has("current") ? ("published".equals(data.getJSONObject("current").optString("status")) ? "معتمد" : "مسودة") : "—";

        LinearLayout grid1 = UI.hrow(this);
        grid1.addView(statCard(String.valueOf(activeTeachers), "معلم نشط"), UI.lpWeight(1));
        grid1.addView(spaceH(10));
        grid1.addView(statCard(String.valueOf(activeEntries), "حصة في الجدول"), UI.lpWeight(1));
        c.addView(grid1);
        c.addView(UI.space(this, 10));
        LinearLayout grid2 = UI.hrow(this);
        grid2.addView(statCard(String.valueOf(classCount), "فصل"), UI.lpWeight(1));
        grid2.addView(spaceH(10));
        grid2.addView(statCard(verStatus, "حالة الجدول"), UI.lpWeight(1));
        c.addView(grid2);
        c.addView(UI.space(this, 18));

        if (data.has("current")) {
            JSONObject cur = data.getJSONObject("current");
            LinearLayout card = UI.vcol(this);
            card.setBackground(UI.cardBg(this));
            int cp = UI.dp(this, 16); card.setPadding(cp, cp, cp, cp);
            card.addView(UI.tv(this, "النسخة الحالية", 12, UI.TEXT_DIM, UI.reg()));
            card.addView(UI.tv(this, cur.optString("title"), 17, UI.TEXT_BRIGHT, UI.bold()));
            card.addView(UI.tv(this, "الحالة: " + verStatus, 13, "published".equals(cur.optString("status")) ? UI.GREEN : UI.GOLD, UI.reg()));
            c.addView(card);
        }
    }

    private View spaceH(int dpW) {
        View v = new View(this);
        v.setLayoutParams(new LinearLayout.LayoutParams(UI.dp(this, dpW), 1));
        return v;
    }

    private View statCard(String num, String label) {
        LinearLayout card = UI.vcol(this);
        card.setBackground(UI.cardBg(this));
        int cp = UI.dp(this, 14); card.setPadding(cp, cp, cp, cp);
        TextView n = UI.tv(this, num, 24, UI.GOLD, UI.bold());
        n.setGravity(Gravity.CENTER);
        TextView l = UI.tv(this, label, 12, UI.TEXT_DIM, UI.reg());
        l.setGravity(Gravity.CENTER);
        card.addView(n); card.addView(l);
        return card;
    }

    /* ================= timetable ================= */
    private void renderTimetable(LinearLayout c) throws Exception {
        c.addView(UI.tv(this, "الجدول", 20, UI.TEXT_BRIGHT, UI.bold()));
        c.addView(UI.space(this, 12));

        /* class chips */
        HorizontalScrollView cScroll = new HorizontalScrollView(this);
        cScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout cChips = UI.hrow(this);
        JSONArray classes = data.getJSONArray("classes");
        for (int i = 0; i < classes.length(); i++) {
            JSONObject cls = classes.getJSONObject(i);
            final String id = cls.getString("id");
            TextView chip = UI.chip(this, cls.optString("code"), id.equals(classId));
            chip.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { classId = id; render(); } });
            cChips.addView(chip, UI.lpMargins(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0, 0, UI.dp(this, 8), 0));
        }
        cScroll.addView(cChips);
        c.addView(cScroll);
        c.addView(UI.space(this, 10));

        /* day chips */
        HorizontalScrollView dScroll = new HorizontalScrollView(this);
        dScroll.setHorizontalScrollBarEnabled(false);
        LinearLayout dChips = UI.hrow(this);
        JSONArray days = data.getJSONArray("days");
        for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.getJSONObject(i);
            final String id = d.getString("id");
            TextView chip = UI.chip(this, d.optString("name_ar"), id.equals(dayId));
            chip.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { dayId = id; render(); } });
            dChips.addView(chip, UI.lpMargins(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT, 0, 0, UI.dp(this, 8), 0));
        }
        dScroll.addView(dChips);
        c.addView(dScroll);
        c.addView(UI.space(this, 14));

        /* period rows */
        Map<String, JSONObject> subs = byId(data.getJSONArray("subjects"));
        Map<String, JSONObject> tch = byId(data.getJSONArray("teachers"));
        JSONArray periods = data.getJSONArray("periods");
        JSONArray entries = data.getJSONArray("entries");
        boolean any = false;
        for (int i = 0; i < periods.length(); i++) {
            JSONObject per = periods.getJSONObject(i);
            if (per.optBoolean("is_break")) continue;
            final String periodId = per.getString("id");
            /* entries for this class+day+period, sorted by half */
            JSONArray list = new JSONArray();
            for (int j = 0; j < entries.length(); j++) {
                JSONObject e = entries.getJSONObject(j);
                if (classId.equals(e.optString("class_id")) && dayId.equals(e.optString("school_day_id"))
                        && periodId.equals(e.optString("period_id")) && !e.optBoolean("is_cancelled")) list.put(e);
            }
            if (list.length() == 0) {
                c.addView(addRow(per, periodId));
                any = true;
            } else {
                for (int j = 0; j < list.length(); j++) {
                    JSONObject e = list.getJSONObject(j);
                    c.addView(entryRow(per, e, subs, tch));
                    any = true;
                }
            }
        }
        if (!any) {
            TextView empty = UI.tv(this, "مفيش حصص.", 14, UI.TEXT_DIM, UI.reg());
            empty.setGravity(Gravity.CENTER);
            c.addView(empty);
        }
    }

    private View timeCol(JSONObject per) {
        LinearLayout time = UI.vcol(this);
        String name = per.optString("name_ar").replace("الحصة ", "");
        TextView t0 = UI.tv(this, name, 13, UI.TEXT_BRIGHT, UI.bold());
        TextView t1 = UI.tv(this, hhmm(per.optString("start_time")), 11, UI.TEXT_DIM, UI.reg());
        TextView t2 = UI.tv(this, hhmm(per.optString("end_time")), 11, UI.TEXT_DIM, UI.reg());
        t0.setGravity(Gravity.CENTER); t1.setGravity(Gravity.CENTER); t2.setGravity(Gravity.CENTER);
        time.addView(t0); time.addView(t1); time.addView(t2);
        time.setLayoutParams(UI.lp(UI.dp(this, 64), LinearLayout.LayoutParams.WRAP_CONTENT));
        return time;
    }

    private View addRow(JSONObject per, final String periodId) {
        LinearLayout row = UI.hrow(this);
        row.setBackground(UI.cardBg(this));
        int ph = UI.dp(this, 12), pv = UI.dp(this, 12);
        row.setPadding(ph, pv, ph, pv);
        row.addView(timeCol(per));
        TextView plus = UI.tv(this, "+ إضافة حصة", 14, 0xFF5E6980, UI.semi());
        plus.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(plus, UI.lpWeight(1));
        row.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { openSlot(periodId, null); } });
        LinearLayout wrap = UI.vcol(this);
        wrap.addView(row); wrap.addView(UI.space(this, 8));
        return wrap;
    }

    private View entryRow(JSONObject per, final JSONObject entry, Map<String, JSONObject> subs, Map<String, JSONObject> tch) {
        JSONObject s = subs.get(entry.optString("subject_id"));
        JSONObject t = tch.get(entry.optString("teacher_id"));
        int scol = UI.parseColor(s == null ? null : s.optString("color_hex"), 0xFF3B4A66);
        LinearLayout row = UI.hrow(this);
        row.setBackground(UI.cardBg(this));
        int ph = UI.dp(this, 12), pv = UI.dp(this, 12);
        row.setPadding(ph, pv, ph, pv);
        row.addView(timeCol(per));
        View dot = new View(this);
        dot.setBackground(UI.dot(scol, this));
        row.addView(dot, UI.lpMargins(UI.dp(this, 10), UI.dp(this, 10), UI.dp(this, 6), 0, UI.dp(this, 8), 0));
        LinearLayout mid = UI.vcol(this);
        mid.addView(UI.tv(this, s == null ? "مادة" : s.optString("name_ar"), 15, UI.TEXT_BRIGHT, UI.semi()));
        String meta = t == null ? "—" : t.optString("full_name");
        int half = entry.optInt("half", 0);
        if (half != 0) meta += " · " + (half == 1 ? "نصف أول" : "نصف تاني");
        mid.addView(UI.tv(this, meta, 12, UI.TEXT_DIM, UI.reg()));
        row.addView(mid, UI.lpWeight(1));
        row.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { openSlot(entry.optString("period_id"), entry.optString("id")); } });
        LinearLayout wrap = UI.vcol(this);
        wrap.addView(row); wrap.addView(UI.space(this, 8));
        return wrap;
    }

    /* ================= edit slot dialog ================= */
    private void openSlot(final String periodId, final String entryId) {
        if (offline) { toastDialog("وضع عدم الاتصال", "التعديل محتاج إنترنت. اعمل تحديث لما الشبكة ترجع."); return; }
        try {
            final JSONObject entry;
            JSONObject found = null;
            if (entryId != null) {
                JSONArray entries = data.getJSONArray("entries");
                for (int i = 0; i < entries.length(); i++) {
                    JSONObject e = entries.getJSONObject(i);
                    if (entryId.equals(e.optString("id"))) { found = e; break; }
                }
            }
            entry = found;

            Map<String, JSONObject> subs = byId(data.getJSONArray("subjects"));
            JSONObject per = byId(data.getJSONArray("periods")).get(periodId);
            JSONObject cls = byId(data.getJSONArray("classes")).get(classId);
            JSONObject day = byId(data.getJSONArray("days")).get(dayId);

            final AlertDialog dialog = new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_NoActionBar).create();
            LinearLayout box = UI.vcol(this);
            box.setBackground(UI.round(UI.BG2, 18, this));
            int bp = UI.dp(this, 18); box.setPadding(bp, bp, bp, bp);

            String title = (cls == null ? "" : cls.optString("code")) + " · " + (day == null ? "" : day.optString("name_ar")) + " · " + (per == null ? "" : per.optString("name_ar"));
            box.addView(UI.tv(this, title, 16, UI.TEXT_BRIGHT, UI.bold()));
            box.addView(UI.space(this, 12));

            box.addView(UI.tv(this, "المادة", 13, UI.TEXT_DIM, UI.semi()));
            box.addView(UI.space(this, 6));
            final WrapLayout subjChips = new WrapLayout(this, UI.dp(this, 8), UI.dp(this, 8));
            box.addView(subjChips);
            box.addView(UI.space(this, 10));
            box.addView(UI.tv(this, "المدرس", 13, UI.TEXT_DIM, UI.semi()));
            box.addView(UI.space(this, 6));
            final WrapLayout tchChips = new WrapLayout(this, UI.dp(this, 8), UI.dp(this, 8));
            box.addView(tchChips);

            final String[] chosen = new String[2]; // [0]=subject, [1]=teacher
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

            box.addView(UI.space(this, 8));
            final TextView err = UI.tv(this, "", 13, UI.RED, UI.reg());
            box.addView(err);
            box.addView(UI.space(this, 6));

            final TextView save = UI.primaryBtn(this, "حفظ");
            box.addView(save, UI.lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
            if (entry != null) {
                box.addView(UI.space(this, 8));
                final TextView del = UI.ghostBtn(this, "حذف الحصة", UI.RED);
                box.addView(del, UI.lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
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
                                        public void ok(JSONObject x) { dialog.dismiss(); boot(); }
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
                    public void ok(JSONObject x) { dialog.dismiss(); boot(); }
                    public void err(Exception e) { save.setEnabled(true); save.setText("حفظ"); err.setText(e.getMessage()); }
                });
            }});

            dialog.setView(box);
            dialog.show();
            if (dialog.getWindow() != null) dialog.getWindow().setBackgroundDrawable(UI.round(UI.BG2, 18, this));
        } catch (Exception e) {
            toastDialog("خطأ", String.valueOf(e.getMessage()));
        }
    }

    private void toastDialog(String title, String msg) {
        new AlertDialog.Builder(this).setTitle(title).setMessage(msg).setPositiveButton("تمام", null).show();
    }

    /* ================= teachers ================= */
    private void renderTeachers(LinearLayout c) throws Exception {
        c.addView(UI.tv(this, "المعلمون", 20, UI.TEXT_BRIGHT, UI.bold()));
        c.addView(UI.space(this, 12));
        Map<String, JSONObject> subs = byId(data.getJSONArray("subjects"));
        JSONArray entries = data.getJSONArray("entries");
        JSONArray teachers = data.getJSONArray("teachers");
        JSONArray tsubs = data.getJSONArray("teacherSubjects");
        for (int i = 0; i < teachers.length(); i++) {
            JSONObject t = teachers.getJSONObject(i);
            if (!t.optBoolean("is_active")) continue;
            String tid = t.getString("id");
            int count = 0;
            for (int j = 0; j < entries.length(); j++) {
                JSONObject e = entries.getJSONObject(j);
                if (tid.equals(e.optString("teacher_id")) && !e.optBoolean("is_cancelled")) count++;
            }
            StringBuilder mine = new StringBuilder();
            for (int j = 0; j < tsubs.length(); j++) {
                JSONObject ts = tsubs.getJSONObject(j);
                if (tid.equals(ts.optString("teacher_id"))) {
                    JSONObject s = subs.get(ts.optString("subject_id"));
                    if (s != null) { if (mine.length() > 0) mine.append("، "); mine.append(s.optString("name_ar")); }
                }
            }
            LinearLayout card = UI.vcol(this);
            card.setBackground(UI.cardBg(this));
            int cp = UI.dp(this, 14); card.setPadding(cp, cp, cp, cp);
            LinearLayout top = UI.hrow(this);
            top.addView(UI.tv(this, t.optString("full_name"), 16, UI.TEXT_BRIGHT, UI.bold()), UI.lpWeight(1));
            top.addView(UI.tv(this, count + " / " + t.optInt("weekly_quota", 24), 13, UI.GOLD, UI.semi()));
            card.addView(top);
            card.addView(UI.tv(this, mine.length() > 0 ? mine.toString() : "مفيش مواد", 12, UI.TEXT_DIM, UI.reg()));
            c.addView(card);
            c.addView(UI.space(this, 8));
        }
    }

    /* ================= more ================= */
    private void renderMore(LinearLayout c) throws Exception {
        c.addView(UI.tv(this, "المزيد", 20, UI.TEXT_BRIGHT, UI.bold()));
        c.addView(UI.space(this, 14));

        LinearLayout card = UI.vcol(this);
        card.setBackground(UI.cardBg(this));
        int cp = UI.dp(this, 16); card.setPadding(cp, cp, cp, cp);
        card.addView(UI.tv(this, "الحساب", 12, UI.TEXT_DIM, UI.reg()));
        card.addView(UI.tv(this, data.getJSONObject("profile").optString("full_name"), 16, UI.TEXT_BRIGHT, UI.bold()));
        card.addView(UI.tv(this, sb.userEmail() == null ? "" : sb.userEmail(), 13, UI.TEXT_DIM, UI.reg()));
        c.addView(card);
        c.addView(UI.space(this, 12));

        LinearLayout card2 = UI.vcol(this);
        card2.setBackground(UI.cardBg(this));
        card2.setPadding(cp, cp, cp, cp);
        card2.addView(UI.tv(this, "المزامنة", 12, UI.TEXT_DIM, UI.reg()));
        card2.addView(UI.tv(this, "آخر تحديث: " + fmtSync(data.optLong("synced_at")) + (offline ? " (بدون اتصال)" : ""), 14, UI.TEXT, UI.reg()));
        c.addView(card2);
        c.addView(UI.space(this, 16));

        TextView refresh = UI.primaryBtn(this, "تحديث البيانات");
        c.addView(refresh, UI.lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        c.addView(UI.space(this, 10));
        TextView logout = UI.ghostBtn(this, "تسجيل الخروج", UI.RED);
        c.addView(logout, UI.lp(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        refresh.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { boot(); } });
        logout.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { sb.clearSession(MainActivity.this); classId = null; dayId = null; view = "home"; showLogin(); } });
    }
}
