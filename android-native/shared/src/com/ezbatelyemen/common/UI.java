package com.ezbatelyemen.common;

import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Design system matching the web apps: dark navy, gold accent, Cairo font, RTL. */
public class UI {
    public static final int BG = 0xFF06090F;
    public static final int BG2 = 0xFF0A0F1B;
    public static final int CARD = 0x0AFFFFFF;
    public static final int CARD2 = 0x0FFFFFFF;
    public static final int STROKE = 0x13FFFFFF;
    public static final int TEXT = 0xFFC9D2E3;
    public static final int TEXT_BRIGHT = 0xFFEDF1F9;
    public static final int TEXT_DIM = 0xFF8792A8;
    public static final int GOLD = 0xFFD9B36C;
    public static final int GOLD_SOFT_BG = 0x14D9B36C;
    public static final int GOLD_SOFT_STROKE = 0x47D9B36C;
    public static final int GREEN = 0xFF3FBF8F;
    public static final int RED = 0xFFF4A9A2;
    public static final int INK = 0xFF20180A;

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

    public static TextView tv(Context c, String text, float sp, int color, Typeface face) {
        TextView t = new TextView(c);
        t.setText(text);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setTypeface(face);
        t.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        t.setTextDirection(View.TEXT_DIRECTION_RTL);
        t.setIncludeFontPadding(true);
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

    public static View hspace(Context c, int wDp) {
        View v = new View(c);
        v.setLayoutParams(new LinearLayout.LayoutParams(dp(c, wDp), 1));
        return v;
    }

    /** .daychip — inactive: ghost; active: gold gradient with ink text + glow. */
    public static TextView chip(Context c, String label, boolean on) {
        TextView t = tv(c, label, 13, on ? INK : Fx.MUTED, on ? bold() : semi());
        applyChip(t, on, c);
        int ph = dp(c, 16), pv = dp(c, 10);
        t.setPadding(ph, pv, ph, pv);
        t.setGravity(Gravity.CENTER);
        return t;
    }

    public static void chipState(TextView t, boolean on, Context c) {
        t.setTextColor(on ? INK : Fx.MUTED);
        t.setTypeface(on ? bold() : semi());
        applyChip(t, on, c);
    }

    private static void applyChip(TextView t, boolean on, Context c) {
        if (on) {
            t.setBackground(Fx.goldGrad(c, 14));
            t.setElevation(dp(c, 4));
        } else {
            GradientDrawable g = round(0x0AFFFFFF, 14, c);
            g.setStroke(dp(c, 1), STROKE);
            t.setBackground(g);
            t.setElevation(0);
        }
    }

    /** .primary — gold gradient button with glow. */
    public static TextView primaryBtn(Context c, String label) {
        TextView t = tv(c, label, 15, INK, bold());
        t.setBackground(Fx.goldGrad(c, 15));
        t.setGravity(Gravity.CENTER);
        int ph = dp(c, 16), pv = dp(c, 15);
        t.setPadding(ph, pv, ph, pv);
        t.setElevation(dp(c, 6));
        return t;
    }

    /** .ghost — dark ghost button. */
    public static TextView ghostBtn(Context c, String label, int color) {
        TextView t = tv(c, label, 14, color, bold());
        GradientDrawable g = round(0x0AFFFFFF, 16, c);
        g.setStroke(dp(c, 1), STROKE);
        t.setBackground(g);
        t.setGravity(Gravity.CENTER);
        int ph = dp(c, 16), pv = dp(c, 14);
        t.setPadding(ph, pv, ph, pv);
        return t;
    }

    /** small pill (counts, status). */
    public static TextView pill(Context c, String label) {
        TextView t = tv(c, label, 11, TEXT_DIM, reg());
        GradientDrawable g = round(0x0DFFFFFF, 999, c);
        g.setStroke(dp(c, 1), STROKE);
        t.setBackground(g);
        int ph = dp(c, 10), pv = dp(c, 4);
        t.setPadding(ph, pv, ph, pv);
        return t;
    }

    /** .chip inside hero/meta rows. */
    public static TextView metaChip(Context c, String label, boolean gold) {
        TextView t = tv(c, label, 12, gold ? Fx.GOLD2 : 0xFFD7DEEC, reg());
        GradientDrawable g = round(gold ? 0x1FD9B36C : 0x0FFFFFFF, 12, c);
        g.setStroke(dp(c, 1), gold ? 0x4DD9B36C : STROKE);
        t.setBackground(g);
        int ph = dp(c, 12), pv = dp(c, 7);
        t.setPadding(ph, pv, ph, pv);
        return t;
    }

    /** tag like "نصف أول" (green). */
    public static TextView tagHalf(Context c, String label) {
        TextView t = tv(c, label, 11, 0xFF8FE3C3, reg());
        GradientDrawable g = round(0x1F3FBF8F, 8, c);
        g.setStroke(dp(c, 1), 0x4D3FBF8F);
        t.setBackground(g);
        int ph = dp(c, 8), pv = dp(c, 2);
        t.setPadding(ph, pv, ph, pv);
        return t;
    }

    /** gold gradient avatar with initial. */
    public static TextView avatar(Context c, String name, int sizeDp, float textSp) {
        String initial = "؟";
        if (name != null) { String s = name.trim(); if (!s.isEmpty()) initial = s.substring(0, 1); }
        TextView t = tv(c, initial, textSp, INK, bold());
        t.setBackground(Fx.goldGrad(c, sizeDp * 0.34f));
        t.setGravity(Gravity.CENTER);
        t.setElevation(dp(c, 5));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(c, sizeDp), dp(c, sizeDp));
        t.setLayoutParams(lp);
        return t;
    }

    /** icon view tinted. */
    public static ImageView icon(Context c, int resId, int sizeDp, int color) {
        ImageView i = new ImageView(c);
        i.setImageResource(resId);
        i.setColorFilter(color);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(c, sizeDp), dp(c, sizeDp));
        i.setLayoutParams(lp);
        return i;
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

    public static int parseColor(String hex, int fallback) {
        try { return Color.parseColor(hex); } catch (Exception e) { return fallback; }
    }
}
