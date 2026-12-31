package com.irispass.app;

import android.app.PendingIntent;
import android.app.assist.AssistStructure;
import android.content.Intent;
import android.os.Build;
import android.os.CancellationSignal;
import android.service.autofill.AutofillService;
import android.service.autofill.Dataset;
import android.service.autofill.FillCallback;
import android.service.autofill.FillContext;
import android.service.autofill.FillRequest;
import android.service.autofill.FillResponse;
import android.service.autofill.SaveCallback;
import android.service.autofill.SaveRequest;
import android.text.InputType;
import android.util.Pair;
import android.view.View;
import android.view.ViewStructure;
import android.view.autofill.AutofillId;
import android.widget.RemoteViews;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Objects;

/**
 * Acha os campos de login e oferece "Iris-Pass". Nenhum dado do cofre passa por aqui:
 * o toque abre a AutofillActivity, onde o usuário desbloqueia e escolhe a conta.
 */
public class IrisAutofillService extends AutofillService {
    /** Só o domínio informado por um navegador conhecido é confiável: um app qualquer pode inventar o dele. */
    private static final List<String> BROWSERS = Arrays.asList(
        "com.android.chrome", "com.chrome.beta", "com.chrome.dev", "com.chrome.canary",
        "org.mozilla.firefox", "org.mozilla.firefox_beta", "org.mozilla.fenix", "org.mozilla.focus",
        "com.brave.browser", "com.microsoft.emmx", "com.sec.android.app.sbrowser",
        "com.opera.browser", "com.vivaldi.browser", "com.duckduckgo.mobile.android");

    private static int requests = 0;

    private static final class Field {
        final AutofillId id;
        final String domain;
        final String scheme;

        Field(AutofillId id, String domain, String scheme) {
            this.id = id;
            this.domain = domain;
            this.scheme = scheme;
        }
    }

    private static final class Form {
        Field username;
        Field password;
        /** Último campo de texto comum, para telas em que o usuário não se identifica. */
        Field plain;
    }

    @Override
    public void onFillRequest(FillRequest request, CancellationSignal cancel, FillCallback callback) {
        List<FillContext> contexts = request.getFillContexts();
        AssistStructure structure = contexts.get(contexts.size() - 1).getStructure();
        String app = structure.getActivityComponent().getPackageName();
        if (app.equals(getPackageName())) {
            callback.onSuccess(null);
            return;
        }
        Form form = new Form();
        for (int i = 0; i < structure.getWindowNodeCount(); i++)
            visit(structure.getWindowNodeAt(i).getRootViewNode(), null, null, form);
        if (form.username == null && form.password != null) form.username = form.plain;
        Field main = form.password != null ? form.password : form.username;
        if (main == null) {
            callback.onSuccess(null);
            return;
        }
        // Campos de outro quadro da página ficam de fora.
        if (form.username != null && !Objects.equals(form.username.domain, main.domain)) form.username = null;

        Intent intent = new Intent(this, AutofillActivity.class).putExtra("app", app);
        if (main.domain != null && BROWSERS.contains(app))
            intent.putExtra("url", (main.scheme == null ? "https" : main.scheme) + "://" + main.domain);
        if (form.username != null) intent.putExtra("username", form.username.id);
        if (form.password != null) intent.putExtra("password", form.password.id);
        int flags = PendingIntent.FLAG_CANCEL_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
        PendingIntent open = PendingIntent.getActivity(this, ++requests, intent, flags);

        RemoteViews view = new RemoteViews(getPackageName(), android.R.layout.simple_list_item_1);
        view.setTextViewText(android.R.id.text1, "Iris-Pass");
        Dataset.Builder dataset = new Dataset.Builder();
        if (form.username != null) dataset.setValue(form.username.id, null, view);
        if (form.password != null) dataset.setValue(form.password.id, null, view);
        dataset.setAuthentication(open.getIntentSender());
        callback.onSuccess(new FillResponse.Builder().addDataset(dataset.build()).build());
    }

    @Override
    public void onSaveRequest(SaveRequest request, SaveCallback callback) {
        callback.onSuccess();
    }

    private void visit(AssistStructure.ViewNode node, String domain, String scheme, Form form) {
        if (node.getWebDomain() != null && !node.getWebDomain().isEmpty()) {
            domain = node.getWebDomain();
            scheme = Build.VERSION.SDK_INT >= 28 ? node.getWebScheme() : null;
        }
        if (node.getAutofillId() != null && node.getAutofillType() == View.AUTOFILL_TYPE_TEXT && node.getVisibility() == View.VISIBLE) {
            Field field = new Field(node.getAutofillId(), domain, scheme);
            String words = describe(node);
            int type = node.getInputType() & (InputType.TYPE_MASK_CLASS | InputType.TYPE_MASK_VARIATION);
            boolean secret = words.contains("password")
                || type == (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD)
                || type == (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD)
                || type == (InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
            boolean user = words.matches("(?s).*(user|e-?mail|login|usu[aá]rio|cpf).*")
                || type == (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
                || type == (InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS);
            if (secret) {
                if (form.password == null) form.password = field;
            } else if (user) {
                if (form.username == null) form.username = field;
            } else if (form.password == null) {
                form.plain = field;
            }
        }
        for (int i = 0; i < node.getChildCount(); i++) visit(node.getChildAt(i), domain, scheme, form);
    }

    /** Tudo que o app ou a página dizem sobre o campo, em minúsculas. */
    private String describe(AssistStructure.ViewNode node) {
        List<String> parts = new ArrayList<>();
        if (node.getAutofillHints() != null) parts.addAll(Arrays.asList(node.getAutofillHints()));
        parts.add(node.getIdEntry());
        parts.add(node.getHint());
        ViewStructure.HtmlInfo html = node.getHtmlInfo();
        if (html != null && html.getAttributes() != null)
            for (Pair<String, String> attribute : html.getAttributes())
                if (Arrays.asList("type", "name", "id", "autocomplete").contains(attribute.first)) parts.add(attribute.second);
        StringBuilder text = new StringBuilder();
        for (String part : parts) if (part != null) text.append(part).append(' ');
        return text.toString().toLowerCase(Locale.ROOT);
    }
}
