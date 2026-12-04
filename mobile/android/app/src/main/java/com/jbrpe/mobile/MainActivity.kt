package com.jbrpe.mobile

import android.app.Activity
import android.os.Bundle
import android.graphics.Typeface
import android.view.ViewGroup
import android.widget.*
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class MainActivity : Activity() {
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var server: EditText
    private lateinit var name: EditText
    private lateinit var enrollment: EditText
    private lateinit var status: TextView
    private val store by lazy { DeviceCredentialStore(this) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(28, 36, 28, 24)
        }
        fun field(hint: String, value: String = "") = EditText(this).apply {
            this.hint = hint; setSingleLine(true); setText(value)
        }
        root.addView(TextView(this).apply {
            text = "JB RPE Companion"; textSize = 24f; typeface = Typeface.DEFAULT_BOLD
        })
        root.addView(TextView(this).apply {
            text = "Pair this device with your JB RPE server. Enrollment requires your operator-issued enrollment token."
            textSize = 14f
        })
        server = field("Server URL", "https://jb-rpe.onrender.com")
        name = field("Device name", android.os.Build.MANUFACTURER + " " + android.os.Build.MODEL)
        enrollment = field("Enrollment token")
        enrollment.inputType = 129
        root.addView(server); root.addView(name); root.addView(enrollment)
        val pair = Button(this).apply { text = "Enroll this device"; setOnClickListener { enroll() } }
        root.addView(pair)
        val ping = Button(this).apply { text = "Send heartbeat"; setOnClickListener { heartbeat() } }
        root.addView(ping)
        status = TextView(this).apply { text = if (store.deviceToken().isNullOrBlank()) "Not enrolled" else "Enrolled locally; send heartbeat to check connection" }
        root.addView(status)
        setContentView(ScrollView(this).apply { addView(root, ViewGroup.LayoutParams(-1, -2)) })
    }

    private fun base(): String = server.text.toString().trim().trimEnd('/').also {
        require(it.startsWith("https://")) { "Use an HTTPS server URL." }
    }

    private fun request(serverBase: String, path: String, method: String, bearer: String?, payload: JSONObject): JSONObject {
        val conn = URL(serverBase + path).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = method
            conn.connectTimeout = 12000; conn.readTimeout = 12000
            conn.setRequestProperty("Accept", "application/json")
            if (bearer != null) conn.setRequestProperty("Authorization", "Bearer $bearer")
            if (method == "POST") {
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(payload.toString().toByteArray(Charsets.UTF_8)) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader()?.use { it.readText() } ?: "{}"
            val json = JSONObject(text)
            if (code !in 200..299) throw IllegalStateException(json.optString("error", "HTTP $code"))
            return json
        } finally { conn.disconnect() }
    }

    private fun enroll() {
        val token = enrollment.text.toString().trim()
        val serverUrl = try { base() } catch (e: Exception) { show(e.message ?: "Invalid server URL"); return }
        val deviceName = name.text.toString().ifBlank { android.os.Build.MODEL }
        if (token.isEmpty()) { show("Enter the enrollment token from your administrator."); return }
        show("Enrolling…")
        io.execute {
            try {
                val result = request(serverUrl, "/api/agents/enroll", "POST", token, JSONObject()
                    .put("name", deviceName)
                    .put("platform", "android")
                    .put("arch", android.os.Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown")
                    .put("agentVersion", "1.0.0"))
                val deviceToken = result.getString("agentToken")
                store.save(result.getString("agentId"), deviceToken, serverUrl)
                runOnUiThread { enrollment.text.clear(); show("Enrolled successfully. Device token stored in Android Keystore.") }
            } catch (e: Exception) { runOnUiThread { show("Enrollment failed: ${e.message}") } }
        }
    }

    private fun heartbeat() {
        val token = store.deviceToken()
        val id = store.agentId()
        val serverUrl = try { base() } catch (e: Exception) { show(e.message ?: "Invalid server URL"); return }
        if (token.isNullOrBlank() || id.isNullOrBlank()) { show("Enroll this device first."); return }
        show("Sending heartbeat…")
        io.execute {
            try {
                val metrics = JSONObject()
                    .put("hostname", android.os.Build.MODEL)
                    .put("platform", "android " + android.os.Build.VERSION.RELEASE)
                    .put("arch", android.os.Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown")
                    .put("uptimeSeconds", android.os.SystemClock.elapsedRealtime() / 1000)
                    .put("totalMemoryBytes", Runtime.getRuntime().maxMemory())
                    .put("freeMemoryBytes", Runtime.getRuntime().freeMemory())
                request(serverUrl, "/api/agents/heartbeat", "POST", token, JSONObject().put("agentId", id).put("metrics", metrics))
                runOnUiThread { show("Connected. Last heartbeat accepted by JB RPE.") }
            } catch (e: Exception) { runOnUiThread { show("Heartbeat failed: ${e.message}") } }
        }
    }

    private fun show(message: String) { runOnUiThread { status.text = message } }
}
