package app.vaultite.android;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.widget.Toolbar;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import java.util.ArrayList;
import java.util.List;

/**
 * A server's sign-in proxy, in a screen of its own (SECURITY.md, "A sign-in proxy"): a web view with no bridge, sharing
 * the app's cookies, so the proxy's session is the app's. Its bar names the site being signed in at, which the page
 * can't change. The iPhone's is ios/App/App/SignIn.swift; the rules are electron/remotesignin.ts', whose tests walk them.
 */
public class SignInActivity extends AppCompatActivity {

    static final String SERVER = "server";
    static final String WHY = "why";
    static final int STOPPED = RESULT_FIRST_USER;

    /** Which top-level navigations the sign-in follows: only https sites, a few at most, until the server's app answers. */
    static final class Flow {

        static final int MAX_SITES = 4;
        final String server;
        private final List<String> sites = new ArrayList<>();

        Flow(String server) {
            this.server = Servers.origin(Uri.parse(server));
        }

        /** Null to follow it, else why not. */
        String refusal(Uri url) {
            String origin = Servers.origin(url);
            if (origin != null && origin.equals(server)) return null;
            if (origin == null || !"https".equals(url.getScheme()) || url.getUserInfo() != null) {
                return "The sign-in went to " + url.getScheme() + "://" + url.getHost() + ", which isn't a plain https address";
            }
            if (!sites.contains(origin)) {
                if (sites.size() >= MAX_SITES) return "The sign-in went through more than " + MAX_SITES + " sites (" + url.getHost() + " was one more)";
                sites.add(origin);
            }
            return null;
        }

        /** The server's app itself, loaded. */
        boolean done(Uri url) {
            String path = url.getPath() == null ? "" : url.getPath();
            return server.equals(Servers.origin(url)) && (path.isEmpty() || path.equals("/") || path.equals("/index.html"));
        }
    }

    private Flow flow;
    private Toolbar bar;
    private boolean over;
    private String failed;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        String server = getIntent().getStringExtra(SERVER);
        if (server == null || Servers.origin(Uri.parse(server)) == null) {
            finish();
            return;
        }
        flow = new Flow(server);
        bar = new Toolbar(this);
        bar.setSubtitle("Signing in to " + Uri.parse(server).getHost());
        bar.setNavigationIcon(android.R.drawable.ic_menu_close_clear_cancel);
        bar.setNavigationContentDescription("Cancel");
        bar.setNavigationOnClickListener((v) -> end(RESULT_CANCELED, null));
        WebView web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.setWebViewClient(new Client());
        LinearLayout page = new LinearLayout(this);
        page.setOrientation(LinearLayout.VERTICAL);
        page.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        page.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        ViewCompat.setOnApplyWindowInsetsListener(page, (view, insets) -> {
            androidx.core.graphics.Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(page);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (web.canGoBack()) web.goBack();
                else end(RESULT_CANCELED, null);
            }
        });
        shown(Uri.parse(server));
        web.loadUrl(server);
    }

    private void shown(Uri url) {
        bar.setTitle(url.getHost());
    }

    private void end(int result, String why) {
        if (over) return;
        over = true;
        Intent data = new Intent().putExtra(SERVER, getIntent().getStringExtra(SERVER));
        if (why != null) data.putExtra(WHY, why);
        CookieManager.getInstance().flush();
        setResult(result, data);
        finish();
    }

    private class Client extends WebViewClient {

        // Not asked for a POST, nor for a load the page didn't start: onPageStarted looks at every page too.
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (!request.isForMainFrame()) return false;
            String why = flow.refusal(request.getUrl());
            if (why == null) return false;
            end(STOPPED, why);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            Uri u = Uri.parse(url);
            failed = null;
            String why = flow.refusal(u);
            if (why != null) {
                view.stopLoading();
                end(STOPPED, why);
                return;
            }
            shown(u);
        }

        @Override
        public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame()) failed = request.getUrl().toString();
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!url.equals(failed) && flow.done(Uri.parse(url))) end(RESULT_OK, null);
        }
    }
}
