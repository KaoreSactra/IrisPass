package com.irispass.app;

import android.app.Activity;
import android.service.autofill.Dataset;
import android.view.autofill.AutofillId;
import android.view.autofill.AutofillManager;
import android.view.autofill.AutofillValue;
import android.widget.RemoteViews;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "Secure")
public class SecurePlugin extends Plugin {
    private static final String ALIAS = "irispass-data";
    private static final int IV = 12;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable clear;

    /** Chave AES que nunca sai do Android Keystore. */
    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build());
        return generator.generateKey();
    }

    @PluginMethod
    public void encrypt(PluginCall call) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] body = cipher.doFinal(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            byte[] out = new byte[IV + body.length];
            System.arraycopy(cipher.getIV(), 0, out, 0, IV);
            System.arraycopy(body, 0, out, IV, body.length);
            call.resolve(new JSObject().put("data", Base64.encodeToString(out, Base64.NO_WRAP)));
        } catch (Exception error) {
            call.reject("Falha ao cifrar", error);
        }
    }

    @PluginMethod
    public void decrypt(PluginCall call) {
        try {
            byte[] data = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, data, 0, IV));
            byte[] out = cipher.doFinal(data, IV, data.length - IV);
            call.resolve(new JSObject().put("data", Base64.encodeToString(out, Base64.NO_WRAP)));
        } catch (Exception error) {
            call.reject("Falha ao decifrar", error);
        }
    }

    /** Baixa o APK do release e abre o instalador; o Android confere a assinatura. */
    @PluginMethod
    public void install(PluginCall call) {
        try {
            String url = call.getString("url", "");
            if (!url.startsWith("https://api.github.com/")) throw new Exception("Endereço inesperado");
            Context context = getContext();
            if (Build.VERSION.SDK_INT >= 26 && !context.getPackageManager().canRequestPackageInstalls()) {
                context.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName())).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                call.reject("Permita instalar apps do Iris-Pass e toque em atualizar de novo");
                return;
            }
            HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(60000);
            connection.setRequestProperty("Accept", "application/octet-stream");
            String token = call.getString("token", "");
            if (!token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
            // O redirecionamento vai para outro servidor: o token não segue junto.
            String location = connection.getHeaderField("Location");
            if (location != null) {
                if (!location.startsWith("https://")) throw new Exception("Redirecionamento inseguro");
                connection = (HttpURLConnection) new URL(location).openConnection();
                connection.setConnectTimeout(20000);
                connection.setReadTimeout(60000);
            }
            if (connection.getResponseCode() != 200) throw new Exception("HTTP " + connection.getResponseCode());
            File apk = new File(context.getCacheDir(), "update.apk");
            try (InputStream body = connection.getInputStream()) {
                Files.copy(body, apk.toPath(), StandardCopyOption.REPLACE_EXISTING);
            }
            Uri uri = FileProvider.getUriForFile(context, context.getPackageName() + ".fileprovider", apk);
            context.startActivity(new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (Exception error) {
            call.reject("Não foi possível atualizar: " + error.getMessage(), error);
        }
    }

    /** Diz se esta tela foi aberta pelo preenchimento automático, e para qual login. */
    @PluginMethod
    public void autofillRequest(PluginCall call) {
        Activity activity = getActivity();
        Intent intent = activity.getIntent();
        String url = intent.getStringExtra("url");
        String app = intent.getStringExtra("app");
        call.resolve(new JSObject()
            .put("active", activity instanceof AutofillActivity)
            .put("url", url == null ? "" : url)
            .put("app", app == null ? "" : app));
    }

    @PluginMethod
    public void autofillFill(PluginCall call) {
        Activity activity = getActivity();
        if (!(activity instanceof AutofillActivity)) {
            call.reject("Não há login esperando");
            return;
        }
        AutofillId user = activity.getIntent().getParcelableExtra("username");
        AutofillId pass = activity.getIntent().getParcelableExtra("password");
        String username = call.getString("username", "");
        String password = call.getString("password", "");
        RemoteViews view = new RemoteViews(activity.getPackageName(), android.R.layout.simple_list_item_1);
        view.setTextViewText(android.R.id.text1, "Iris-Pass");
        Dataset.Builder dataset = new Dataset.Builder(view);
        boolean any = false;
        if (user != null && !username.isEmpty()) {
            dataset.setValue(user, AutofillValue.forText(username));
            any = true;
        }
        if (pass != null && !password.isEmpty()) {
            dataset.setValue(pass, AutofillValue.forText(password));
            any = true;
        }
        if (!any) {
            call.reject("Esta conta não tem o dado que o campo pede");
            return;
        }
        activity.setResult(Activity.RESULT_OK, new Intent().putExtra(AutofillManager.EXTRA_AUTHENTICATION_RESULT, dataset.build()));
        call.resolve();
        activity.finish();
    }

    @PluginMethod
    public void autofillCancel(PluginCall call) {
        call.resolve();
        if (getActivity() instanceof AutofillActivity) getActivity().finish();
    }

    @PluginMethod
    public void autofillStatus(PluginCall call) {
        AutofillManager manager = getContext().getSystemService(AutofillManager.class);
        call.resolve(new JSObject().put("enabled", manager != null && manager.hasEnabledAutofillServices()));
    }

    /** Abre a tela do Android que escolhe o serviço de preenchimento. */
    @PluginMethod
    public void autofillSettings(PluginCall call) {
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_SET_AUTOFILL_SERVICE, Uri.parse("package:" + getContext().getPackageName())));
            call.resolve();
        } catch (Exception error) {
            call.reject("Este aparelho não oferece o preenchimento automático", error);
        }
    }

    /** Copia marcando como sensível e limpa depois. */
    @PluginMethod
    public void copy(PluginCall call) {
        ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData clip = ClipData.newPlainText("Iris-Pass", call.getString("text", ""));
        if (Build.VERSION.SDK_INT >= 24) {
            PersistableBundle extras = new PersistableBundle();
            extras.putBoolean(Build.VERSION.SDK_INT >= 33 ? ClipDescription.EXTRA_IS_SENSITIVE : "android.content.extra.IS_SENSITIVE", true);
            clip.getDescription().setExtras(extras);
        }
        clipboard.setPrimaryClip(clip);
        if (clear != null) handler.removeCallbacks(clear);
        clear = () -> {
            if (Build.VERSION.SDK_INT >= 28) clipboard.clearPrimaryClip();
            else clipboard.setPrimaryClip(ClipData.newPlainText("", ""));
        };
        handler.postDelayed(clear, call.getInt("seconds", 20) * 1000L);
        call.resolve();
    }
}
