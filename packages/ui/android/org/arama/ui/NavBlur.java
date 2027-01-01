package org.arama.ui;

import android.graphics.*;
import android.view.*;
import android.widget.ScrollView;
import com.facebook.react.uimanager.SimpleViewManager;
import com.facebook.react.uimanager.ThemedReactContext;

/** Sample only the visible strip behind the nav. The bitmap never leaves this view. */
public final class NavBlur extends SimpleViewManager<NavBlur.Glass> {
    @Override public String getName() { return "AramaNavBlur"; }
    @Override protected Glass createViewInstance(ThemedReactContext context) { return new Glass(context); }

    static final class Glass extends View implements ViewTreeObserver.OnScrollChangedListener {
        private final Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
        private final int[] origin = new int[2], pos = new int[2];
        private final Rect dest = new Rect();
        private Bitmap strip;
        private int[] pixels, temp;
        private final float sample;
        private final int margin;

        Glass(ThemedReactContext context) {
            super(context);
            float density = getResources().getDisplayMetrics().density;
            sample = 4 * density;
            margin = Math.round(32 * density);
            ColorMatrix color = new ColorMatrix();
            color.setSaturation(1.95f);
            ColorMatrix light = new ColorMatrix();
            light.setScale(1.03f, 1.03f, 1.03f, 1);
            color.postConcat(light);
            paint.setColorFilter(new ColorMatrixColorFilter(color));
        }
        @Override protected void onAttachedToWindow() {
            super.onAttachedToWindow();
            getViewTreeObserver().addOnScrollChangedListener(this);
        }
        @Override protected void onDetachedFromWindow() {
            getViewTreeObserver().removeOnScrollChangedListener(this);
            strip = null;
            pixels = temp = null;
            super.onDetachedFromWindow();
        }
        @Override public void onScrollChanged() { postInvalidateOnAnimation(); }

        // Both Android shells place their ScrollView beside the floating navigation.
        private ScrollView backgroundScroll() {
            View child = this;
            while (child.getParent() instanceof ViewGroup parent) {
                for (int i = 0; i < parent.getChildCount(); i++) {
                    View sibling = parent.getChildAt(i);
                    if (sibling != child && sibling instanceof ScrollView scroll) return scroll;
                }
                child = parent;
            }
            return null;
        }

        @Override protected void onDraw(Canvas canvas) {
            ScrollView scroll = backgroundScroll();
            if (scroll == null) {
                canvas.drawColor(0xfaf5f8f6);
                return;
            }
            dest.set(-margin, -margin, getWidth() + margin, getHeight() + margin);
            int w = Math.round(dest.width() / sample), h = Math.round(dest.height() / sample);
            if (strip == null || strip.getWidth() != w || strip.getHeight() != h) {
                strip = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                pixels = new int[w * h];
                temp = new int[w * h];
            }
            getLocationInWindow(origin);
            scroll.getLocationInWindow(pos);
            strip.eraseColor(0xfff5f8f6);
            Canvas layer = new Canvas(strip);
            layer.scale((float)w / dest.width(), (float)h / dest.height());
            layer.translate(pos[0] - origin[0] + margin - scroll.getScrollX(),
                            pos[1] - origin[1] + margin - scroll.getScrollY());
            try {
                scroll.draw(layer);
            } catch (IllegalArgumentException | IllegalStateException hardwareOnlyImage) {
                // A hardware-only image cannot be copied to a software canvas.
                canvas.drawColor(0xfaf5f8f6);
                return;
            }
            strip.getPixels(pixels, 0, w, 0, 0, w, h);
            // Three radius-3 box passes at 4dp/sample approximate a 13dp Gaussian.
            for (int i = 0; i < 3; i++) {
                blur(pixels, temp, w, h);
                blur(temp, pixels, h, w);
            }
            strip.setPixels(pixels, 0, w, 0, 0, w, h);
            canvas.drawBitmap(strip, null, dest, paint);
        }

        private static void blur(int[] src, int[] dst, int w, int h) {
            for (int y = 0; y < h; y++) {
                int r = 0, g = 0, b = 0;
                for (int i = -3; i < w + 3; i++) {
                    int c = src[y*w + Math.max(0, Math.min(w-1, i))];
                    r += Color.red(c); g += Color.green(c); b += Color.blue(c);
                    if (i < 3) continue;
                    dst[(i-3)*h+y] = Color.rgb(r/7, g/7, b/7);
                    c = src[y*w + Math.max(0, i-6)];
                    r -= Color.red(c); g -= Color.green(c); b -= Color.blue(c);
                }
            }
        }
    }
}
