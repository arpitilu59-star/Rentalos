package com.rentalos.updates

import android.app.Activity
import android.os.Bundle
import android.view.View
import android.view.Gravity
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.widget.*
import android.webkit.*

/** A private, read-only bridge to the two public feedback pages. No JS interface or auth token. */
class CommunityActivity : Activity() {
  private var page: WebView? = null

  private fun publicForm(uri: Uri) =
    uri.scheme == "https" && uri.authority == "www.rentalos.in" &&
      (uri.path == "/survey" || uri.path == "/review")

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val start = intent.data
    if (start == null || !publicForm(start)) { finish(); return }
    val hindi = start.getQueryParameter("lang") == "hi"
    val title = if (start.path == "/review") {
      if (hindi) "अपनी राय दें" else "Review"
    } else if (hindi) "सर्वेक्षण" else "Survey"
    val container = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(Color.rgb(255,249,245))
      setOnApplyWindowInsetsListener { v, ins ->
        @Suppress("DEPRECATION")
        v.setPadding(ins.systemWindowInsetLeft, ins.systemWindowInsetTop, ins.systemWindowInsetRight, ins.systemWindowInsetBottom)
        ins
      }
    }
    val bar = LinearLayout(this).apply {
      gravity = Gravity.CENTER_VERTICAL
      setBackgroundColor(Color.rgb(16,60,48))
    }
    fun action(label: String, run: () -> Unit) = Button(this).apply {
      text = label
      isAllCaps = false
      setTextColor(Color.WHITE)
      setBackgroundColor(Color.TRANSPARENT)
      setOnClickListener { run() }
    }
    fun openBrowser(uri: Uri) {
      try { startActivity(Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)) }
      catch (_: Exception) { Toast.makeText(this,uri.toString(),Toast.LENGTH_LONG).show() }
    }
    bar.addView(action(if(hindi) "बंद करें" else "Close") { finish() })
    val heading = TextView(this).apply {
      text = title
      gravity = Gravity.CENTER
      textSize = 17f
      setTextColor(Color.WHITE)
    }
    bar.addView(heading, LinearLayout.LayoutParams(0,-2,1f))
    bar.addView(action(if(hindi) "ब्राउज़र" else "Browser") {
      openBrowser(page?.url?.let { Uri.parse(it) }?.takeIf { publicForm(it) } ?: start)
    })
    container.addView(bar)
    val loading = ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal)
    container.addView(loading, LinearLayout.LayoutParams(-1,-2))
    setContentView(container)
    try {
      val browser = WebView(this)
      page = browser
      browser.settings.apply {
        javaScriptEnabled = true
        domStorageEnabled = true
        allowFileAccess = false
        allowContentAccess = false
        mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        javaScriptCanOpenWindowsAutomatically = false
      }
      CookieManager.getInstance().setAcceptThirdPartyCookies(browser,false)
      browser.webChromeClient = object : WebChromeClient() {
        override fun onProgressChanged(view: WebView, p: Int) {
          loading.progress = p
          loading.visibility = if(p < 100) View.VISIBLE else View.GONE
        }
      }
      browser.webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
          val target = request.url
          if (request.isForMainFrame && publicForm(target)) return false
          if (request.isForMainFrame && target.scheme == "https" &&
            target.authority in setOf("www.rentalos.in","wa.me") && request.hasGesture()) openBrowser(target)
          return true
        }
        override fun onPageFinished(view: WebView, url: String) {
          heading.text = if (Uri.parse(url).path == "/review") {
            if(hindi) "अपनी राय दें" else "Review"
          } else if(hindi) "सर्वेक्षण" else "Survey"
        }
        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
          if(request.isForMainFrame) {
            Toast.makeText(this@CommunityActivity, if(hindi) "कनेक्शन जाँचें या ब्राउज़र में खोलें।" else "Check your connection or open in the browser.",Toast.LENGTH_LONG).show()
          }
        }
      }
      container.addView(browser, LinearLayout.LayoutParams(-1,0,1f))
      browser.loadUrl(start.toString())
    } catch (_: Exception) {
      openBrowser(start)
      finish()
    }
  }
  override fun onDestroy() {
    page?.let { (it.parent as? LinearLayout)?.removeView(it); it.destroy() }
    page = null
    super.onDestroy()
  }
}
