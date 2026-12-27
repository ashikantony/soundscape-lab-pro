package org.soundscapelab.studio;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.nio.file.Files;
import java.util.UUID;

@CapacitorPlugin(name = "StudioSpeech")
public class StudioSpeechPlugin extends Plugin {
    private TextToSpeech tts;
    private boolean ready = false;
    private PluginCall pending;
    private String pendingId;
    private File pendingFile;

    @Override public void load() {
        tts = new TextToSpeech(getContext(), status -> {
            if (status == TextToSpeech.SUCCESS) {
                ready = true;
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String id) {}
                    @Override public void onDone(String id) { finish(id, null); }
                    @Override public void onError(String id) { finish(id, "Speech synthesis failed"); }
                    @Override public void onStop(String id, boolean interrupted) { finish(id, "Speech stopped"); }
                });
            }
        });
    }
    private synchronized void finish(String id, String error) {
        if (pending == null || !id.equals(pendingId)) return;
        PluginCall call = pending; File file = pendingFile;
        pending = null; pendingId = null; pendingFile = null;
        try {
            if (error != null) call.reject(error);
            else {
                JSObject result = new JSObject();
                result.put("data", Base64.encodeToString(Files.readAllBytes(file.toPath()), Base64.NO_WRAP));
                call.resolve(result);
            }
        } catch (Exception e) { call.reject("Could not read speech audio", e); }
        finally { if (file != null) file.delete(); }
    }
    @PluginMethod public void voices(PluginCall call) {
        if (!ready || tts.getVoices() == null) { call.reject("Speech engine starting"); return; }
        JSArray list = new JSArray();
        for (Voice voice : tts.getVoices()) {
            if (voice.isNetworkConnectionRequired()) continue;
            JSObject item = new JSObject();
            item.put("id", voice.getName()); item.put("name", voice.getName());
            item.put("lang", voice.getLocale().toLanguageTag()); list.put(item);
        }
        JSObject result = new JSObject(); result.put("voices", list); call.resolve(result);
    }
    @PluginMethod public synchronized void render(PluginCall call) {
        if (!ready || pending != null) { call.reject("Speech engine unavailable or busy"); return; }
        String text = call.getString("text", ""), id = call.getString("voice", "");
        if (text.isEmpty() || text.length() > 5000) { call.reject("Invalid text"); return; }
        Voice selected = null;
        for (Voice v : tts.getVoices()) if (!v.isNetworkConnectionRequired() && v.getName().equals(id)) { selected = v; break; }
        if (selected == null) { call.reject("Voice unavailable"); return; }
        tts.setVoice(selected);
        tts.setSpeechRate(Math.max(.5f, Math.min(2f, call.getFloat("rate", 1f))));
        pendingId = UUID.randomUUID().toString();
        pendingFile = new File(getContext().getCacheDir(), pendingId + ".wav");
        pending = call;
        int result = tts.synthesizeToFile(text, new Bundle(), pendingFile, pendingId);
        if (result == TextToSpeech.ERROR) finish(pendingId, "Speech synthesis failed");
    }
    @PluginMethod public void stop(PluginCall call) { if (tts != null) tts.stop(); call.resolve(); }
    @Override protected void handleOnDestroy() {
        if (tts != null) tts.shutdown();
        super.handleOnDestroy();
    }
}
