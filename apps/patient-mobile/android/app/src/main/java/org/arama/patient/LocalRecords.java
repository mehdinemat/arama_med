package org.arama.patient;

import android.content.Context;
import android.content.SharedPreferences;
import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.ViewManager;
import java.util.Arrays;
import java.util.List;

public final class LocalRecords extends ReactContextBaseJavaModule {
    private final SharedPreferences storage;
    LocalRecords(ReactApplicationContext context) {
        super(context);
        storage=context.getSharedPreferences("arama-patient-demo-v1",Context.MODE_PRIVATE);
    }
    @Override public String getName() { return "AramaPatientRecords"; }
    @ReactMethod public void read(Promise promise) {
        try {promise.resolve(storage.getString("records",null));}
        catch(RuntimeException e){promise.reject("READ_FAILED",e);}
    }
    @ReactMethod public void write(String json,Promise promise) {
        try {
            if(storage.edit().putString("records",json).commit())promise.resolve(null);
            else promise.reject("WRITE_FAILED","Could not persist records");
        } catch(RuntimeException e){promise.reject("WRITE_FAILED",e);}
    }
    @ReactMethod public void readTimers(Promise promise) {
        promise.resolve(getReactApplicationContext().getSharedPreferences("arama-timers",Context.MODE_PRIVATE)
            .getString("timers","[]"));
    }
    @ReactMethod public void writeTimers(String value) {
        getReactApplicationContext().getSharedPreferences("arama-timers",Context.MODE_PRIVATE)
            .edit().putString("timers",value).apply();
    }
    public static final class Package implements ReactPackage {
        @Override public List<NativeModule> createNativeModules(ReactApplicationContext context) {
            return Arrays.asList(new LocalRecords(context), new PatientMedia(context));
        }
        @Override public List<ViewManager> createViewManagers(ReactApplicationContext context) {
            return Arrays.asList(new MotionManager(), new TimerRing(), new org.arama.ui.NavBlur());
        }
    }
}
