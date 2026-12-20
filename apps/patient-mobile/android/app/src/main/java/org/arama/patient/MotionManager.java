package org.arama.patient;

import android.webkit.*;
import android.graphics.Color;
import android.annotation.SuppressLint;
import com.facebook.react.bridge.*;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import com.facebook.react.uimanager.SimpleViewManager;
import com.facebook.react.uimanager.ThemedReactContext;
import com.facebook.react.uimanager.annotations.ReactProp;
import java.io.*;
import java.nio.charset.StandardCharsets;

// Only accepts a bundled exercise ID. No page navigation, remote requests, file access
// or patient data is permitted in the embedded SVG player.
public final class MotionManager extends SimpleViewManager<MotionManager.Stage> {
    @Override public String getName() { return "AramaMotion"; }
    @Override protected Stage createViewInstance(ThemedReactContext context) {
        return new Stage(context);
    }
    @ReactProp(name="clip")
    public void setClip(Stage view, String id) { view.load(id); }
    @ReactProp(name="quiet")
    public void setQuiet(Stage view, int count) { view.stopSound(); }
    @ReactProp(name="textSize")
    public void setTextSize(Stage view, int size) {
        view.fontSize = Math.min(26,Math.max(15,size));
        view.evaluateJavascript("if(document.body)document.body.style.fontSize='"+view.fontSize+"px'",null);
    }
    @Override public void onDropViewInstance(Stage view) {
        view.dispose();
        super.onDropViewInstance(view);
    }
    static final class Stage extends WebView implements LifecycleEventListener {
        private final ThemedReactContext context;
        private boolean closed;
        private int fontSize = 15;
        @SuppressLint("SetJavaScriptEnabled")
        Stage(ThemedReactContext ctx) {
            super(ctx);
            context=ctx;
            ctx.addLifecycleEventListener(this);
            setBackgroundColor(Color.WHITE);
            setVerticalScrollBarEnabled(false);
            setHorizontalScrollBarEnabled(false);
            setOverScrollMode(OVER_SCROLL_NEVER);
            WebSettings settings=getSettings();
            settings.setBlockNetworkLoads(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setJavaScriptEnabled(true);
            settings.setTextZoom(100);
            setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {return true;}
            });
            addJavascriptInterface(new Object() {
                @JavascriptInterface public void height(int value) {
                    if(value>150 && value<1800) emit(value);
                }
                @JavascriptInterface public void started() { emit(0); }
            }, "Arama");
        }
        void emit(int value) {
            post(()->{
                if(!closed && context.hasActiveReactInstance())
                    context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
                        .emit("AramaMotionEvent",value);
            });
        }
        void load(String id) {
            if(!"buttons".equals(id) && !"table".equals(id)) return;
            try(InputStream input=context.getAssets().open("motion.html");
                ByteArrayOutputStream buffer=new ByteArrayOutputStream()) {
                byte[] data=new byte[16384];
                int n;
                while((n=input.read(data))!=-1) buffer.write(data,0,n);
                String html=buffer.toString(StandardCharsets.UTF_8.name())
                    .replace("__CLIP__",id).replace("__SIZE__",String.valueOf(fontSize));
                loadDataWithBaseURL("https://appassets.androidplatform.net/",html,"text/html","UTF-8",null);
            } catch(IOException e) { emit(-1); }
        }
        void stopSound() {
            if(!closed) evaluateJavascript("window.dispatchEvent(new Event('quiet'))",null);
        }
        @Override public void onHostPause() { if(!closed){ stopSound(); onPause(); } }
        @Override public void onHostResume() { if(!closed) onResume(); }
        @Override public void onHostDestroy() { stopSound(); }
        void dispose() {
            closed=true;
            context.removeLifecycleEventListener(this);
            removeJavascriptInterface("Arama");
            stopLoading();
            destroy();
        }
    }
}
