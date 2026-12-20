package org.arama.patient;

import android.app.Activity;
import android.app.TimePickerDialog;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.MediaRecorder;
import android.net.Uri;
import android.provider.CalendarContract;
import com.facebook.react.bridge.*;
import java.io.File;
import java.util.Locale;
import java.util.UUID;

public final class PatientMedia extends ReactContextBaseJavaModule implements LifecycleEventListener {
    private MediaPlayer player;
    private MediaRecorder recorder;
    private File recording;
    private Promise playing, pick;
    private static final int PICK = 803;
    PatientMedia(ReactApplicationContext context) {
        super(context);
        context.addLifecycleEventListener(this);
        context.addActivityEventListener(new BaseActivityEventListener() {
            @Override public void onActivityResult(Activity activity,int code,int result,Intent data) {
                if(code!=PICK || pick==null) return;
                Promise response=pick;
                pick=null;
                if(result!=Activity.RESULT_OK || data==null || data.getData()==null) {
                    response.resolve(null);
                    return;
                }
                Uri uri=data.getData();
                try {
                    if(!"content".equals(uri.getScheme())) throw new IllegalArgumentException();
                    context.getContentResolver().takePersistableUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    WritableMap attachment=Arguments.createMap();
                    attachment.putString("uri",uri.toString());
                    attachment.putString("type",context.getContentResolver().getType(uri));
                    response.resolve(attachment);
                } catch(Exception e) {response.reject("PICK",e);}
            }
        });
    }
    @Override public String getName() { return "AramaMedia"; }

    @ReactMethod public synchronized void play(String id,Promise result) {
        stop();
        if(recorder!=null) {result.reject("BUSY","Microphone in use");return;}
        playing=result;
        try {
            MediaPlayer next=new MediaPlayer();
            player=next;
            next.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
            if(id.matches("[a-zA-Z0-9]+")) {
                try(AssetFileDescriptor fd=getReactApplicationContext().getAssets().openFd("voice/"+id+".mp3")) {
                    next.setDataSource(fd.getFileDescriptor(),fd.getStartOffset(),fd.getLength());
                }
            } else if(id.matches("voice-[0-9a-f-]+\\.m4a")) {
                next.setDataSource(new File(getReactApplicationContext().getFilesDir(),id).getAbsolutePath());
            } else throw new IllegalArgumentException();
            next.setOnPreparedListener(p->{
                synchronized(PatientMedia.this){
                    if(p==player) try {p.start();} catch(Exception e) {finish(p,true);}
                }
            });
            next.setOnCompletionListener(p->finish(p,false));
            next.setOnErrorListener((p,what,extra)->{finish(p,true);return true;});
            next.prepareAsync();
        } catch(Exception e) {finish(player,true);}
    }
    private synchronized void finish(MediaPlayer p,boolean failed) {
        if(p!=player) return;
        if(p!=null) p.release();
        player=null;
        if(playing!=null){
            if(failed) playing.reject("AUDIO","Playback unavailable");
            else playing.resolve(null);
        }
        playing=null;
    }
    @ReactMethod public synchronized void stop() {finish(player,false);}

    @ReactMethod public synchronized void record(Promise result) {
        stop();
        cancelRecording();
        try {
            recording=new File(getReactApplicationContext().getFilesDir(),"voice-"+UUID.randomUUID()+".m4a");
            recorder=new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setAudioSamplingRate(44100);
            recorder.setOutputFile(recording.getAbsolutePath());
            recorder.prepare();
            recorder.start();
            result.resolve(null);
        } catch(Exception e){cancelRecording();result.reject("RECORD",e);}
    }
    @ReactMethod public synchronized void finishRecording(Promise result) {
        try {
            if(recorder==null) throw new IllegalStateException();
            recorder.stop();
            result.resolve(recording.getName());
            recording=null;
        } catch(Exception e) {result.reject("RECORD",e);}
        finally {cancelRecording();}
    }
    @ReactMethod public synchronized void cancelRecording() {
        if(recorder!=null) recorder.release();
        recorder=null;
        if(recording!=null) recording.delete();
        recording=null;
    }
    @ReactMethod public void discard(String name) {
        if(name.matches("voice-[0-9a-f-]+\\.m4a")) new File(getReactApplicationContext().getFilesDir(),name).delete();
    }
    @ReactMethod public void attach(Promise result) {
        UiThreadUtil.runOnUiThread(()->{
            Activity activity=getCurrentActivity();
            if(activity==null || pick!=null){result.reject("PICK","Unavailable");return;}
            pick=result;
            try {
                Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/*","audio/*","video/*","application/pdf"})
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
                activity.startActivityForResult(intent,PICK);
            } catch(Exception e){pick=null;result.reject("PICK",e);}
        });
    }
    @ReactMethod public void open(String url,Promise result) {
        try {
            Uri uri=Uri.parse(url);
            if(!"content".equals(uri.getScheme())) throw new IllegalArgumentException();
            Intent intent=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,getReactApplicationContext().getContentResolver().getType(uri))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getCurrentActivity().startActivity(intent);
            result.resolve(null);
        } catch(Exception e){result.reject("OPEN",e);}
    }
    @ReactMethod public void chooseTime(int hour,int minute,Promise result) {
        UiThreadUtil.runOnUiThread(()->{
            try {
                TimePickerDialog dialog=new TimePickerDialog(getCurrentActivity(),(v,h,m)->
                    result.resolve(String.format(Locale.US,"%02d:%02d",h,m)),hour,minute,true);
                dialog.setOnCancelListener(d->result.resolve(null));
                dialog.show();
            } catch(Exception e){result.reject("TIME",e);}
        });
    }
    @ReactMethod public void calendar(String title,double start,int duration,boolean daily,Promise result) {
        try {
            Intent event=new Intent(Intent.ACTION_INSERT).setData(CalendarContract.Events.CONTENT_URI)
                .putExtra(CalendarContract.Events.TITLE,title)
                .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME,(long)start)
                .putExtra(CalendarContract.EXTRA_EVENT_END_TIME,(long)start+duration*60000L);
            if(daily)event.putExtra(CalendarContract.Events.RRULE,"FREQ=DAILY");
            getCurrentActivity().startActivity(event);
            result.resolve(null);
        } catch(Exception e){result.reject("CALENDAR",e);}
    }
    @Override public void onHostPause(){stop();cancelRecording();}
    @Override public void onHostResume(){}
    @Override public void onHostDestroy(){onHostPause();}
}
