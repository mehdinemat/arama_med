package org.arama.therapist;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.*;
import com.facebook.react.uimanager.ViewManager;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Synthetic debug-only refresh-token slot. Access tokens never leave JS memory. */
public final class AramaIamSession extends ReactContextBaseJavaModule {
    private static final String ALIAS = "arama-fixture-iam-v1";
    private final SharedPreferences storage;
    AramaIamSession(ReactApplicationContext context) {
        super(context);
        storage=context.getSharedPreferences("arama-fixture-iam-encrypted", Context.MODE_PRIVATE);
    }
    @Override public String getName() { return "AramaIamSession"; }
    private boolean debug() {
        return (getReactApplicationContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE)!=0;
    }
    private boolean enabled() {
        if(!debug())return false;
        Activity activity=getCurrentActivity();
        if(activity==null)throw new IllegalStateException("Activity unavailable");
        return activity.getIntent()!=null&&activity.getIntent().getBooleanExtra("aramaSyntheticIam",false);
    }
    private void requireEnabled() {
        if(!enabled())throw new IllegalStateException("Fixture mode disabled");
    }
    private SecretKey key(boolean create) throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(store.containsAlias(ALIAS))return (SecretKey)store.getKey(ALIAS,null);
        if(!create)throw new IllegalStateException("Key unavailable");
        KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).setRandomizedEncryptionRequired(true).build());
        return gen.generateKey();
    }
    private void reject(Promise p){p.reject("IAM_SLOT_FAILED","Secure fixture session unavailable");}
    @ReactMethod public void isEnabled(Promise p){try{p.resolve(enabled());}catch(Exception e){reject(p);}}
    /** Opt-in physical-device fixture through adb reverse; unavailable in release builds. */
    @ReactMethod public void isReverseTunnelEnabled(Promise p){
        try{
            requireEnabled();
            Activity activity=getCurrentActivity();
            if(activity==null||activity.getIntent()==null)throw new IllegalStateException();
            p.resolve(activity.getIntent().getBooleanExtra("aramaSyntheticReverse",false));
        }catch(Exception e){reject(p);}
    }

    @ReactMethod public synchronized void get(Promise p){
        try{
            requireEnabled();String record=storage.getString("ciphertext",null);
            if(record==null){p.resolve(null);return;}
            String[] parts=record.split(":",-1);
            if(parts.length!=2)throw new IllegalStateException("Invalid ciphertext");
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
            String token=new String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
            if(!token.matches("[A-Za-z0-9_-]{43}"))throw new IllegalStateException("Invalid token");
            p.resolve(token);
        }catch(Exception e){reject(p);}
    }
    @ReactMethod public synchronized void put(String token,Promise p){
        try{
            requireEnabled();if(!token.matches("[A-Za-z0-9_-]{43}"))throw new IllegalArgumentException();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key(true));
            String record=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(cipher.doFinal(token.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
            if(!storage.edit().putString("ciphertext",record).commit())throw new IllegalStateException();
            p.resolve(null);
        }catch(Exception e){reject(p);}
    }
    @ReactMethod public synchronized void clear(Promise p){
        try{requireEnabled();if(!storage.edit().remove("ciphertext").commit())throw new IllegalStateException();p.resolve(null);}
        catch(Exception e){reject(p);}
    }
    private String commandKey(String accountId) {
        if(accountId==null||!accountId.matches("[0-9a-fA-F-]{36}"))throw new IllegalArgumentException();
        return "command-v1:"+accountId;
    }
    @ReactMethod public synchronized void readCommand(String accountId,Promise p){
        try {
            requireEnabled();String record=storage.getString(commandKey(accountId),null);
            if(record==null){p.resolve(null);return;}
            String[] parts=record.split(":",-1);
            if(parts.length!=2)throw new IllegalStateException();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,Base64.decode(parts[0],Base64.NO_WRAP)));
            cipher.updateAAD(commandKey(accountId).getBytes(StandardCharsets.UTF_8));
            String value=new String(cipher.doFinal(Base64.decode(parts[1],Base64.NO_WRAP)),StandardCharsets.UTF_8);
            if(value.length()>300)throw new IllegalStateException();
            p.resolve(value);
        }catch(Exception e){reject(p);}
    }
    @ReactMethod public synchronized void writeCommand(String accountId,String value,Promise p){
        try {
            requireEnabled();if(value==null||value.length()>300)throw new IllegalArgumentException();
            String name=commandKey(accountId);
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE,key(true));cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
            String record=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+":"+Base64.encodeToString(cipher.doFinal(value.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
            if(!storage.edit().putString(name,record).commit())throw new IllegalStateException();
            p.resolve(null);
        }catch(Exception e){reject(p);}
    }
    @ReactMethod public synchronized void clearCommand(String accountId,Promise p){
        try{requireEnabled();if(!storage.edit().remove(commandKey(accountId)).commit())throw new IllegalStateException();p.resolve(null);}
        catch(Exception e){reject(p);}
    }
    @ReactMethod public void newKey(Promise p){try{requireEnabled();p.resolve(UUID.randomUUID().toString());}catch(Exception e){reject(p);}}
    public static final class Package implements ReactPackage {
        @Override public List<NativeModule> createNativeModules(ReactApplicationContext context){return Collections.singletonList(new AramaIamSession(context));}
        @Override public List<ViewManager> createViewManagers(ReactApplicationContext context){return Collections.emptyList();}
    }
}
