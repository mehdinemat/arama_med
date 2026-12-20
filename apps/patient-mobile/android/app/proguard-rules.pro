# Properties, bridge methods and local SVG player callbacks are called by name.
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keepclassmembers class org.arama.patient.** {
    @com.facebook.react.bridge.ReactMethod <methods>;
    @com.facebook.react.uimanager.annotations.ReactProp <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keep class com.facebook.react.bridge.** implements com.facebook.react.bridge.JavaScriptModule { *; }
-keep class com.facebook.react.modules.core.DeviceEventManagerModule$RCTDeviceEventEmitter { *; }
