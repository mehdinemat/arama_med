package org.arama.therapist;

import android.app.Application;
import com.facebook.react.*;
import com.facebook.react.defaults.DefaultReactNativeHost;
import com.facebook.react.shell.MainReactPackage;
import com.facebook.react.soloader.OpenSourceMergedSoMapping;
import com.facebook.soloader.SoLoader;
import java.util.Arrays;
import java.util.List;
import java.io.IOException;

public final class MainApplication extends Application implements ReactApplication {
    private final ReactNativeHost host = new DefaultReactNativeHost(this) {
        @Override public boolean getUseDeveloperSupport() { return false; }
        @Override protected String getJSMainModuleName() { return "index"; }
        @Override protected Boolean isHermesEnabled() { return true; }
        @Override protected List<ReactPackage> getPackages() {
            return Arrays.asList(new MainReactPackage(),new LocalRecords.Package(),new AramaIamSession.Package());
        }
    };
    @Override public ReactNativeHost getReactNativeHost() { return host; }
    @Override public ReactHost getReactHost() { return null; }
    @Override public void onCreate() {
        super.onCreate();
        try { SoLoader.init(this, OpenSourceMergedSoMapping.INSTANCE); }
        catch(IOException e) { throw new IllegalStateException(e); }
    }
}
