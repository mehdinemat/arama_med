package org.arama.patient;

import android.graphics.*;
import android.view.View;
import com.facebook.react.uimanager.SimpleViewManager;
import com.facebook.react.uimanager.ThemedReactContext;
import com.facebook.react.uimanager.annotations.ReactProp;

public final class TimerRing extends SimpleViewManager<TimerRing.Ring> {
    @Override public String getName() {return "AramaTimerRing";}
    @Override protected Ring createViewInstance(ThemedReactContext context) {return new Ring(context);}
    @ReactProp(name="fraction")
    public void setFraction(Ring view,float value) {view.fraction=value;view.invalidate();}
    static final class Ring extends View {
        float fraction=1;
        final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
        Ring(ThemedReactContext context) { super(context);paint.setStyle(Paint.Style.STROKE); }
        @Override protected void onDraw(Canvas canvas) {
            float size=getWidth(),r=size*.0225f;
            paint.setStrokeWidth(2*r);
            paint.setColor(0xffe3eee9);
            canvas.drawCircle(size/2,size/2,size/2-r,paint);
            paint.setColor(0xff096a5c);
            canvas.drawArc(r,r,size-r,size-r,-90,360*fraction,false,paint);
        }
    }
}
