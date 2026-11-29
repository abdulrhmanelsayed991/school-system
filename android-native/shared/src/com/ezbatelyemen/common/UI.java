package com.ezbatelyemen.common;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Design system matching the web apps: dark navy, gold accent, Cairo font, RTL. */
public class UI {
    public static final int BG = 0xFF06090F;
    public static final int BG2 = 0xFF0C1220;
    public static final int CARD = 0x0AFFFFFF;      // rgba(255,255,255,.04)
    public static final int CARD2 = 0x0FFFFFFF;     // rgba(255,255,255,.06)
    public static final int STROKE = 0x14FFFFFF;    // rgba(255,255,255,.08)
    public static final int TEXT = 0xFFC9D2E3;
    public static final int TEXT_BRIGHT = 0xFFEEF2FA;
    public static final int TEXT_DIM = 0xFF7C8698;
    public static final int GOLD = 0xFFD9B36C;
    public static final int GOLD_SOFT_BG = 0x1FD9B36C;
    public static final int GOLD_SOFT_STROKE = 0x66D9B36C;
    public static final int GREEN = 0xFF3FBF8F;
    public static final int GREEN_SOFT_BG = 0x1F3FBF8F;
    public static final int RED = 0xFFF4A9A2;
    public static final int INK = 0xFF20180A;       // text on gold

    private static Typeface fReg, fSemi, fBold;
    public static void initFonts(Context ctx) {
        if (fReg == null) {
            try {
                fReg = Typeface.createFromAsset(ctx.getAssets(), "fonts/cairo_regular.ttf");
                fSemi = Typeface.createFromAsset(ctx.getAssets(), "fonts/cairo_semibold.ttf");
                fBold = Typeface.createFromAsset(ctx.getAssets(), "fonts/cairo_bold.ttf");
            } catch (Exception e) {
                fReg = Typeface.DEFAULT; fSemi = Typeface.DEFAULT; fBold = Typeface.DEFAULT_BOLD;
            }
        }
    }
    public static Typeface reg() { return fReg; }
    public static Typeface semi() { return fSemi; }
    public static Typeface bold() { return fBold; }

    public static int dp(Context c, float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, c.getResources().getDisplayMetrics()); }

    public static GradientDrawable round(int color, float radiusDp, Context c) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(c, radiusDp));
        return g;
    }

    public static GradientDrawable cardBg(Context c) {
        GradientDrawable g = round(CARD, 16, c);
        g.setStroke(dp(c, 1), STROKE);
        return g;
    }

    public static TextView tv(Context c, String text, float sp, int color, Typeface face) {
        TextView t = new TextView(c);
        t.setText(text);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setTypeface(face);
        t.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        t.setTextDirection(View.TEXT_DIRECTION_RTL);
        return t;
    }

    public static LinearLayout vcol(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.VERTICAL);
        return l;
    }

    public static LinearLayout hrow(Context c) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }

    public static View space(Context c, int hDp) {
        View v = new View(c);
        v.setLayoutParams(new LinearLayout.LayoutParams(1, dp(c, hDp)));
        return v;
    }

    /** Selectable chip (day/class/subject/teacher pickers). */
    public static TextView chip(Context c, String label, boolean on) {
        TextView t = tv(c, label, 13, on ? GOLD : TEXT, on ? semi() : reg());
        GradientDrawable g = round(on ? GOLD_SOFT_BG : CARD, 999, c);
        g.setStroke(dp(c, 1), on ? GOLD_SOFT_STROKE : STROKE);
        t.setBackground(g);
        int ph = dp(c, 14), pv = dp(c, 8);
        t.setPadding(ph, pv, ph, pv);
        t.setGravity(Gravity.CENTER);
        return t;
    }

    public static void chipState(TextView t, boolean on, Context c) {
        t.setTextColor(on ? GOLD : TEXT);
        t.setTypeface(on ? semi() : reg());
        GradientDrawable g = round(on ? GOLD_SOFT_BG : CARD, 999, c);
        g.setStroke(dp(c, 1), on ? GOLD_SOFT_STROKE : STROKE);
        t.setBackground(g);
    }

    /** Primary gold button. */
    public static TextView primaryBtn(Context c, String label) {
        TextView t = tv(c, label, 15, INK, bold());
        t.setBackground(round(GOLD, 14, c));
        t.setGravity(Gravity.CENTER);
        int ph = dp(c, 16), pv = dp(c, 13);
        t.setPadding(ph, pv, ph, pv);
        return t;
    }

    /** Secondary ghost button. */
    public static TextView ghostBtn(Context c, String label, int color) {
        TextView t = tv(c, label, 14, color, semi());
        GradientDrawable g = round(CARD, 14, c);
        g.setStroke(dp(c, 1), STROKE);
        t.setBackground(g);
        t.setGravity(Gravity.CENTER);
        int ph = dp(c, 16), pv = dp(c, 11);
        t.setPadding(ph, pv, ph, pv);
        return t;
    }

    public static LinearLayout.LayoutParams lp(int w, int h) { return new LinearLayout.LayoutParams(w, h); }
    public static LinearLayout.LayoutParams lpMargins(int w, int h, int l, int t, int r, int b) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(w, h);
        p.setMargins(l, t, r, b);
        return p;
    }
    public static LinearLayout.LayoutParams lpWeight(float w) {
        return new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, w);
    }

    public static void ripple(View v, Context c) {
        int[][] states = new int[][]{new int[]{}};
        v.setForeground(new android.graphics.drawable.RippleDrawable(
                ColorStateList.valueOf(0x22FFFFFF), null, round(0xFFFFFFFF, 0, c)));
    }

    public static int colorWithAlpha(int color, float alpha) {
        int a = Math.round(Color.alpha(color) * alpha);
        return Color.argb(a, Color.red(color), Color.green(color), Color.blue(color));
    }

    /** Subject color dot drawable. */
    public static GradientDrawable dot(int color, Context c) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(color);
        g.setSize(dp(c, 10), dp(c, 10));
        return g;
    }

    public static int parseColor(String hex, int fallback) {
        try { return Color.parseColor(hex); } catch (Exception e) { return fallback; }
    }
}
