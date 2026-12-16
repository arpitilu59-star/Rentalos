package com.rentalos.updates

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.net.URL
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext

class UpdateFiles : FileProvider()

@Suppress("DEPRECATION")
class RentalUpdaterModule : Module() {
  private val context: Context get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()
  private val downloading = AtomicBoolean()
  private fun version(info: PackageInfo): Long =
    if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else info.versionCode.toLong()

  private fun installed(ctx: Context) = ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.GET_SIGNATURES)
  private fun permission(ctx: Context) = Build.VERSION.SDK_INT < 26 || ctx.packageManager.canRequestPackageInstalls()
  private fun file(ctx: Context, code: Int) = File(File(ctx.cacheDir, "rental-updates"), "release-$code.apk")

  // Validate again when returning from Settings. No release metadata can redirect us to a different app.
  private fun valid(ctx: Context, apk: File, code: Int, digest: String): Boolean {
    if (!apk.isFile || apk.length() !in 1..300_000_000L) return false
    val sha = MessageDigest.getInstance("SHA-256")
    val buffer = ByteArray(65536)
    apk.inputStream().use { input ->
      while (true) {
        val n = input.read(buffer)
        if (n == -1) break
        sha.update(buffer, 0, n)
      }
    }
    if (sha.digest().joinToString("") { "%02x".format(it) } != digest) return false
    val app = installed(ctx)
    val next = ctx.packageManager.getPackageArchiveInfo(apk.absolutePath, PackageManager.GET_SIGNATURES) ?: return false
    val signers = app.signatures?.toSet().orEmpty()
    return app.packageName == next.packageName && version(app) < code &&
      version(next) == code.toLong() && signers.isNotEmpty() && signers == next.signatures?.toSet()
  }

  private fun connection(ctx: Context): HttpsURLConnection {
    val role = when (ctx.packageName) {
      "in.rentalos.app" -> "tenant"
      "in.rentalos.rentdesk" -> "landlord"
      else -> error("Unsupported application")
    }
    var url = URL("https://www.rentalos.in/downloads/$role.apk")
    repeat(6) {
      check(url.protocol == "https" && url.host in setOf("www.rentalos.in", "github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"))
      val c = url.openConnection() as HttpsURLConnection
      c.instanceFollowRedirects = false
      c.connectTimeout = 15000
      c.readTimeout = 45000
      c.useCaches = false
      c.setRequestProperty("Accept-Encoding", "identity")
      try {
        if (c.responseCode == 200) return c
        check(c.responseCode in listOf(301, 302, 303, 307, 308))
        url = URL(url, requireNotNull(c.getHeaderField("Location")))
      } catch (e: Exception) {
        c.disconnect()
        throw e
      }
      c.disconnect()
    }
    error("Too many redirects")
  }

  override fun definition() = ModuleDefinition {
    Name("RentalUpdater")
    Constant("packageName") { context.packageName }
    Constant("versionCode") { version(installed(context)).toInt() }
    Constant("versionName") { installed(context).versionName ?: "" }
    Events("progress")
    AsyncFunction("openForm") Coroutine { url: String ->
      withContext(Dispatchers.Main) {
        val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
        activity.startActivity(Intent(activity, CommunityActivity::class.java).setData(Uri.parse(url)))
      }
    }

    AsyncFunction("clean") Coroutine { ->
      val ctx = context
      withContext(Dispatchers.IO) {
        val current = version(installed(ctx))
        file(ctx,0).parentFile?.listFiles()?.forEach { old ->
          val code = old.name.removePrefix("release-").removeSuffix(".apk").toLongOrNull()
          if (code != null && code <= current) old.delete()
        }
      }
    }
    AsyncFunction("download") Coroutine { code: Int, sha: String, size: Int ->
      val ctx = context
      check(code > version(installed(ctx)) && size in 1..300_000_000 && sha.matches(Regex("[0-9a-f]{64}")))
      check(downloading.compareAndSet(false,true))
      try {
        withContext(Dispatchers.IO) {
          val apk = file(ctx,code)
          if (valid(ctx, apk, code, sha)) return@withContext true
          apk.parentFile!!.mkdirs()
          val tmp = File(apk.parentFile, "download.apk")
          val c = connection(ctx)
          try {
            var total = 0
            var previous = -1
            val buffer = ByteArray(65536)
            c.inputStream.use { input ->
              tmp.outputStream().use { out ->
                while (true) {
                  ensureActive()
                  val n = input.read(buffer)
                  if (n == -1) break
                  total += n
                  check(total <= size)
                  out.write(buffer, 0, n)
                  val percent = (100L * total / size).toInt()
                  if (percent != previous) {
                    previous = percent
                    sendEvent("progress", mapOf("percent" to percent))
                  }
                }
              }
            }
            check(total == size && valid(ctx,tmp,code,sha))
            check(tmp.renameTo(apk))
            true
          } finally {
            c.disconnect()
            tmp.delete()
          }
        }
      } finally {
        downloading.set(false)
      }
    }
    AsyncFunction("canInstall") { permission(context) }
    AsyncFunction("settings") {
      val ctx = context
      if (Build.VERSION.SDK_INT >= 26) ctx.startActivity(
        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.packageName))
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    AsyncFunction("install") Coroutine { code: Int, sha: String ->
      val ctx = context
      val apk = file(ctx,code)
      withContext(Dispatchers.IO) { check(valid(ctx,apk,code,sha)) }
      withContext(Dispatchers.Main) {
        check(permission(ctx))
        val uri = FileProvider.getUriForFile(ctx, ctx.packageName + ".updates", apk)
        val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
        activity.startActivity(Intent(Intent.ACTION_VIEW)
          .setDataAndType(uri, "application/vnd.android.package-archive")
          .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
      }
    }
  }
}
