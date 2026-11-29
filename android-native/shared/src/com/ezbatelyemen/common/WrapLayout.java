package com.ezbatelyemen.common;

import android.content.Context;
import android.view.View;
import android.view.ViewGroup;

/** Simple flow/wrap layout: lays children left-to-right (RTL-aware), wrapping to new lines. */
public class WrapLayout extends ViewGroup {
    private final int hSpace, vSpace;

    public WrapLayout(Context c, int hSpacePx, int vSpacePx) {
        super(c);
        this.hSpace = hSpacePx;
        this.vSpace = vSpacePx;
    }

    @Override
    protected void onMeasure(int widthMeasureSpec, int heightMeasureSpec) {
        int width = MeasureSpec.getSize(widthMeasureSpec) - getPaddingLeft() - getPaddingRight();
        int x = 0, y = 0, lineH = 0;
        int count = getChildCount();
        for (int i = 0; i < count; i++) {
            View child = getChildAt(i);
            if (child.getVisibility() == GONE) continue;
            measureChild(child, widthMeasureSpec, MeasureSpec.UNSPECIFIED);
            int cw = child.getMeasuredWidth(), ch = child.getMeasuredHeight();
            if (x + cw > width && x > 0) { x = 0; y += lineH + vSpace; lineH = 0; }
            x += cw + hSpace;
            lineH = Math.max(lineH, ch);
        }
        int totalH = y + lineH + getPaddingTop() + getPaddingBottom();
        setMeasuredDimension(MeasureSpec.getSize(widthMeasureSpec), resolveSize(totalH, heightMeasureSpec));
    }

    @Override
    protected void onLayout(boolean changed, int l, int t, int r, int b) {
        boolean rtl = getLayoutDirection() == LAYOUT_DIRECTION_RTL;
        int width = r - l - getPaddingLeft() - getPaddingRight();
        int x = 0, y = getPaddingTop(), lineH = 0;
        int count = getChildCount();
        for (int i = 0; i < count; i++) {
            View child = getChildAt(i);
            if (child.getVisibility() == GONE) continue;
            int cw = child.getMeasuredWidth(), ch = child.getMeasuredHeight();
            if (x + cw > width && x > 0) { x = 0; y += lineH + vSpace; lineH = 0; }
            int left = rtl ? getPaddingLeft() + width - x - cw : getPaddingLeft() + x;
            child.layout(left, y, left + cw, y + ch);
            x += cw + hSpace;
            lineH = Math.max(lineH, ch);
        }
    }
}
