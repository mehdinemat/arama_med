package org.arama.patient;

import android.webkit.*;
import android.graphics.Color;
import android.widget.FrameLayout;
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
        view.runScript("if(document.body)document.body.style.fontSize='"+view.fontSize+"px'");
    }
    @Override public void onDropViewInstance(Stage view) {
        view.dispose();
        super.onDropViewInstance(view);
    }
    static final class Stage extends FrameLayout implements LifecycleEventListener {
        private final ThemedReactContext context;
        private boolean closed;
        private WebView player;
        private int fontSize = 15;
        @SuppressLint("SetJavaScriptEnabled")
        Stage(ThemedReactContext ctx) {
            super(ctx);
            context=ctx;
            ctx.addLifecycleEventListener(this);
            setBackgroundColor(Color.WHITE);
            player = new WebView(ctx);
            addView(player, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
            player.setVerticalScrollBarEnabled(false);
            player.setHorizontalScrollBarEnabled(false);
            player.setOverScrollMode(OVER_SCROLL_NEVER);
            WebSettings settings=player.getSettings();
            settings.setBlockNetworkLoads(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setJavaScriptEnabled(true);
            settings.setTextZoom(100);
            player.setWebViewClient(new WebViewClient() {
                @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {return true;}

                @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                    if (view == player) {
                        clearPlayer();
                        emit(-1);
                    }
                    return true;
                }
            });
            player.addJavascriptInterface(new Object() {
                @JavascriptInterface public void height(int value) {
                    if(value>150 && value<1800) emit(value);
                }
                @JavascriptInterface public void started() { emit(0); }
            }, "Arama");
        }
        void emit(int value) {
            post(()->{
                if (!closed && (player != null || value < 0) && context.hasActiveReactInstance())
                    context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
                        .emit("AramaMotionEvent",value);
            });
        }
        void load(String id) {
            if (player == null) return;
            if(!"buttons".equals(id) && !"table".equals(id)) return;
            try(InputStream input=context.getAssets().open("motion.html");
                ByteArrayOutputStream buffer=new ByteArrayOutputStream()) {
                byte[] data=new byte[16384];
                int n;
                while((n=input.read(data))!=-1) buffer.write(data,0,n);
                String html=buffer.toString(StandardCharsets.UTF_8.name())
                    .replace("__CLIP__",id).replace("__SIZE__",String.valueOf(fontSize));
                player.loadDataWithBaseURL("https://appassets.androidplatform.net/",html,"text/html","UTF-8",null);
            } catch(IOException e) { emit(-1); }
        }
        void runScript(String script) {
            if (player != null) player.evaluateJavascript(script, null);
        }

        void stopSound() {
            runScript("window.dispatchEvent(new Event('quiet'))");
        }

        @Override public void onHostPause() {
            if (player != null) {
                stopSound();
                player.onPause();
            }
        }

        @Override public void onHostResume() {
            if (player != null) player.onResume();
        }

        @Override public void onHostDestroy() { stopSound(); }

        private void clearPlayer() {
            if (player == null) return;
            WebView oldPlayer = player;
            player = null;
            removeView(oldPlayer);
            oldPlayer.destroy();
        }

        void dispose() {
            closed = true;
            context.removeLifecycleEventListener(this);
            clearPlayer();
        }
    }
}
