package com.restoration.calc;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import androidx.activity.result.ActivityResult;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.ActivityCallback;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "WorkshopQuote")
public class WorkshopQuote extends Plugin {
    private static final String FILE_NAME = "Расчёт стоимости.png";

    @PluginMethod
    public void save(PluginCall call) {
        String data = call.getString("data");
        if (data == null || data.isEmpty()) {
            call.reject("Нет картинки для сохранения");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("image/png");
            intent.putExtra(Intent.EXTRA_TITLE, FILE_NAME);
            startActivityForResult(call, intent, "saveChosenFile");
            return;
        }
        getBridge().execute(() -> {
            ContentResolver resolver = getContext().getContentResolver();
            Uri uri = null;
            try {
                ContentValues entry = new ContentValues();
                entry.put(MediaStore.Images.Media.DISPLAY_NAME, FILE_NAME);
                entry.put(MediaStore.Images.Media.MIME_TYPE, "image/png");
                entry.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Моя мастерская");
                entry.put(MediaStore.Images.Media.IS_PENDING, 1);
                uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, entry);
                if (uri == null) throw new IOException("MediaStore did not create an image");
                writeImage(resolver, uri, data);
                ContentValues ready = new ContentValues();
                ready.put(MediaStore.Images.Media.IS_PENDING, 0);
                if (resolver.update(uri, ready, null, null) != 1) throw new IOException("MediaStore did not publish the image");
                call.resolve();
            } catch (Exception e) {
                if (uri != null) {
                    try { resolver.delete(uri, null, null); }
                    catch (RuntimeException cleanupError) { e.addSuppressed(cleanupError); }
                }
                call.reject("Не удалось сохранить PNG", e);
            }
        });
    }

    @ActivityCallback
    private void saveChosenFile(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.reject("Сохранение отменено", "CANCELLED");
            return;
        }
        getBridge().execute(() -> {
            try {
                writeImage(getContext().getContentResolver(), uri, call.getString("data", ""));
                call.resolve();
            } catch (Exception e) {
                call.reject("Не удалось сохранить PNG", e);
            }
        });
    }

    private void writeImage(ContentResolver resolver, Uri uri, String data) throws IOException {
        byte[] image = Base64.decode(data, Base64.NO_WRAP);
        try (OutputStream out = resolver.openOutputStream(uri, "wt")) {
            if (out == null) throw new IOException("Could not open PNG output");
            out.write(image);
        }
    }

    @PluginMethod
    public void share(PluginCall call) {
        String data = call.getString("data");
        if (data == null || data.isEmpty()) {
            call.reject("Нет картинки для отправки");
            return;
        }
        getBridge().execute(() -> {
            try {
                File root = new File(getContext().getCacheDir(), "quote-images");
                cleanOldFiles(root);
                File folder = new File(root, UUID.randomUUID().toString());
                if (!folder.mkdirs()) throw new IOException("Не удалось создать временную папку");
                File file = new File(folder, FILE_NAME);
                try (FileOutputStream stream = new FileOutputStream(file)) {
                    stream.write(Base64.decode(data, Base64.NO_WRAP));
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("image/png");
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.setClipData(ClipData.newRawUri(FILE_NAME, uri));
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().runOnUiThread(() -> {
                    try {
                        getActivity().startActivity(Intent.createChooser(send, null));
                        call.resolve();
                    } catch (Exception e) {
                        call.reject("Не удалось открыть меню отправки", e);
                    }
                });
            } catch (Exception e) {
                call.reject("Не удалось подготовить файл для отправки", e);
            }
        });
    }

    private void cleanOldFiles(File root) {
        File[] folders = root.listFiles();
        if (folders == null) return;
        long cutoff = System.currentTimeMillis() - TimeUnit.DAYS.toMillis(1);
        for (File folder : folders) {
            if (folder.lastModified() >= cutoff) continue;
            new File(folder, FILE_NAME).delete();
            folder.delete();
        }
    }
}
