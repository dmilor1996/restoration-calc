package com.restoration.calc;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

@CapacitorPlugin(name = "WorkshopQuote")
public class WorkshopQuote extends Plugin {
    private static final String FILE_NAME = "Расчёт стоимости.png";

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
