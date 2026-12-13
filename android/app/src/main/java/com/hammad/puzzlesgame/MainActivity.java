package com.hammad.puzzlesgame;

import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        AdMobManager.initialize(this);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            WebView webView = this.bridge.getWebView();
            webView.addJavascriptInterface(
                new AdMobManager.WebAppAdBridge(this, webView),
                "AndroidAdMobBridge"
            );
        }
    }
}
