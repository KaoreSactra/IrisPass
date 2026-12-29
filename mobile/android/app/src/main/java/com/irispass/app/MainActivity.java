package com.irispass.app;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(SecurePlugin.class);
        super.onCreate(state);
        // Sem capturas, gravação de tela nem miniatura nos apps recentes.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
}
