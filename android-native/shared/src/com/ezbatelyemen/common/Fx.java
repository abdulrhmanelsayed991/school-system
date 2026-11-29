package com.ezbatelyemen.common;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.view.View;

/** Visual effects matching the web apps: page aura background, gradient cards, gold glow. */
public class Fx {
    public static final int LINE = 0x13FFFFFF;        // rgba(255,255,255,.075)
    public static final int GOLD_LINE = 0x38D9B36C;   // rgba(217,179,108,.22)
    public static final int MUTED = 0xFF8792A8;
    public static final int MUTED2 = 0xFF5E6980;
    public static final int TEXT2 = 0xFFEDF1F9;
    public static final int GOLD2 = 0xFFF4DFAE;
    public static final int DANGER = 0xFFE2685F;

    /** Full-screen page background: vertical gradient + radial gold top glow + aura blobs. */
    public static class BgView extends View {
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        public BgView(Context c) { super(c); }

        @Override
        protected void onDraw(Canvas c) {
            int w = getWidth(), h = getHeight();
            float d = getResources().getDisplayMetrics().density;
            p.setShader(new LinearGradient(0, 0, 0, h,
                    new int[]{0xFF080C15, 0xFF06090F, 0xFF05070C},
                    new float[]{0f, .55f, 1f}, Shader.TileMode.CLAMP));
            c.drawRect(0, 0, w, h, p);
            p.setShader(new RadialGradient(w * .5f, -h * .1f, h * .72f,
                    new int[]{0x1AD9B36C, 0x00D9B36C}, null, Shader.TileMode.CLAMP));
            c.drawRect(0, 0, w, h, p);
            p.setShader(new RadialGradient(w, -40 * d, 190 * d,
                    new int[]{0x38D9B36C, 0x00D9B36C}, null, Shader.TileMode.CLAMP));
            c.drawCircle(w, -40 * d, 190 * d, p);
            p.setShader(new RadialGradient(-60 * d, h + 80 * d, 210 * d,
                    new int[]{0x2E3C66D6, 0x003C66D6}, null, Shader.TileMode.CLAMP));
            c.drawCircle(-60 * d, h + 80 * d, 210 * d, p);
            p.setShader(null);
        }
    }

    /** Hero/ver-card drawable: navy linear gradient + gold radial at top-right + hairline border. */
    public static class HeroDrawable extends Drawable {
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final float radius;
        private final int radialColor, strokeColor;
        private final boolean tintGold;
        private final Path path = new Path();

        public HeroDrawable(float radiusPx, int radialColor, int strokeColor, boolean tintGold) {
            this.radius = radiusPx; this.radialColor = radialColor; this.strokeColor = strokeColor; this.tintGold = tintGold;
        }

        @Override
        public void draw(Canvas c) {
            RectF r = new RectF(getBounds());
            path.reset();
            path.addRoundRect(r, radius, radius, Path.Direction.CW);
            int[] cols = tintGold ? new int[]{0xFF16203A, 0xFF0C1220} : new int[]{0xFF16203A, 0xFF0E1526, 0xFF0C1220};
            p.setShader(new LinearGradient(r.left, r.top, r.right, r.bottom, cols, null, Shader.TileMode.CLAMP));
            p.setStyle(Paint.Style.FILL);
            c.drawPath(path, p);
            p.setShader(new RadialGradient(r.right, r.top, r.width() * 1.05f,
                    new int[]{radialColor, 0x00D9B36C}, null, Shader.TileMode.CLAMP));
            c.drawPath(path, p);
            p.setShader(null);
            p.setStyle(Paint.Style.STROKE);
            p.setStrokeWidth(1f * getBounds().width() / 500f + 0.6f);
            p.setColor(strokeColor);
            c.drawPath(path, p);
            p.setStyle(Paint.Style.FILL);
        }

        @Override public void setAlpha(int a) { p.setAlpha(a); }
        @Override public void setColorFilter(ColorFilter cf) { p.setColorFilter(cf); }
        @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
    }

    public static Drawable hero(Context c) { return new HeroDrawable(UI.dp(c, 26), 0x33D9B36C, GOLD_LINE, false); }
    public static Drawable verCard(Context c) { return new HeroDrawable(UI.dp(c, 22), 0x29D9B36C, 0x40D9B36C, true); }

    public static GradientDrawable grad(int[] colors, GradientDrawable.Orientation o, float radiusDp, Context c) {
        GradientDrawable g = new GradientDrawable(o, colors);
        g.setCornerRadius(UI.dp(c, radiusDp));
        return g;
    }

    /** .card — subtle vertical white gradient + hairline border. */
    public static Drawable card(Context c) { return card(c, 22); }
    public static Drawable card(Context c, float radiusDp) {
        GradientDrawable g = grad(new int[]{0x09FFFFFF, 0x03FFFFFF}, GradientDrawable.Orientation.TOP_BOTTOM, radiusDp, c);
        g.setStroke(UI.dp(c, 1), LINE);
        return g;
    }

    /** gold gradient (135deg): primary buttons, active chips, avatar. */
    public static Drawable goldGrad(Context c, float radiusDp) {
        return grad(new int[]{0xFFF4DFAE, 0xFFD9B36C}, GradientDrawable.Orientation.TL_BR, radiusDp, c);
    }

    /** .row background; now=true gives the gold-tinted "current" look. */
    public static Drawable row(Context c, boolean now) {
        GradientDrawable g = grad(
                now ? new int[]{0x1AD9B36C, 0x08D9B36C} : new int[]{0x0AFFFFFF, 0x04FFFFFF},
                GradientDrawable.Orientation.TOP_BOTTOM, 18, c);
        g.setStroke(UI.dp(c, 1), now ? 0x73D9B36C : LINE);
        return g;
    }

    /** View painting a soft radial halo (glow behind logos/buttons). */
    public static class HaloView extends View {
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final int color; private final float alpha;
        public HaloView(Context c, int color, float alpha) { super(c); this.color = color; this.alpha = alpha; }
        @Override protected void onDraw(Canvas c) {
            float cx = getWidth() / 2f, cy = getHeight() / 2f, r = Math.min(cx, cy);
            int core = Color.argb(Math.round(255 * alpha), Color.red(color), Color.green(color), Color.blue(color));
            p.setShader(new RadialGradient(cx, cy, r, new int[]{core, 0x00000000}, null, Shader.TileMode.CLAMP));
            c.drawCircle(cx, cy, r, p);
            p.setShader(null);
        }
    }

    /** View painting the glowing subject dot (halo + solid core). */
    public static class DotView extends View {
        private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final int color;
        public DotView(Context c, int color) { super(c); this.color = color; }
        @Override protected void onDraw(Canvas c) {
            float cx = getWidth() / 2f, cy = getHeight() / 2f;
            int soft = Color.argb(110, Color.red(color), Color.green(color), Color.blue(color));
            p.setShader(new RadialGradient(cx, cy, Math.min(cx, cy), new int[]{soft, 0x00000000}, null, Shader.TileMode.CLAMP));
            c.drawCircle(cx, cy, Math.min(cx, cy), p);
            p.setShader(null);
            p.setColor(color);
            float core = getResources().getDisplayMetrics().density * 4;
            c.drawCircle(cx, cy, core, p);
        }
    }

    /** tabbar translucent background. */
    public static Drawable tabbarBg() {
        return new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{0x8C06090F, 0xF506090F});
    }

    /** top-rounded sheet background for bottom dialogs. */
    public static Drawable sheetBg(Context c) {
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{0xFF101827, 0xFF0A0F1B});
        float r = UI.dp(c, 24);
        g.setCornerRadii(new float[]{r, r, r, r, 0, 0, 0, 0});
        g.setStroke(UI.dp(c, 1), LINE);
        return g;
    }
}
