package com.jbrpe.mobile

import android.app.Activity
import android.os.Bundle
import android.graphics.Typeface
import android.view.ViewGroup
import android.widget.*
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import com.google.android.gms.auth.api.phone.SmsRetriever
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Status

class MainActivity : Activity() {
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var server: EditText
    private lateinit var name: EditText
    private lateinit var enrollment: EditText
    private lateinit var otpSender: EditText
    private lateinit var status: TextView
    private val store by lazy { DeviceCredentialStore(this) }
    private var otpConsentStatus = "not_started"
    private var smsReceiverRegistered = false
    private val smsConsentReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != SmsRetriever.SMS_RETRIEVED_ACTION) return
            val smsStatus = intent.extras?.get(SmsRetriever.EXTRA_STATUS) as? Status ?: return
            when (smsStatus.statusCode) {
                CommonStatusCodes.SUCCESS -> {
                    @Suppress("DEPRECATION")
                    val consentIntent = intent.extras?.getParcelable<Intent>(SmsRetriever.EXTRA_CONSENT_INTENT)
                    if (consentIntent != null) {
                        @Suppress("DEPRECATION")
                        startActivityForResult(consentIntent, SMS_CONSENT_REQUEST)
                    } else {
                        otpConsentStatus = "error"
                        show("SMS consent flow returned no confirmation screen.")
                        reportDeviceState()
                    }
                }
                CommonStatusCodes.TIMEOUT -> {
                    otpConsentStatus = "timeout"
                    show("No matching SMS arrived before the consent window expired.")
                    reportDeviceState()
                    unregisterSmsReceiver()
                }
            }
        }
    }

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
        server = field("Server URL", store.serverUrl() ?: "https://jb-rpe.onrender.com")
        name = field("Device name", Build.MANUFACTURER + " " + Build.MODEL)
        enrollment = field("Enrollment token")
        enrollment.inputType = 129
        otpSender = field("Expected OTP sender (required, e.g. service short code)")
        root.addView(server); root.addView(name); root.addView(enrollment)
        root.addView(Button(this).apply { text = "Enroll this device"; setOnClickListener { enroll() } })
        root.addView(Button(this).apply { text = "Send heartbeat"; setOnClickListener { heartbeat() } })
        root.addView(TextView(this).apply {
            text = "OTP testing uses Android's SMS User Consent prompt. No SMS inbox permission is requested."
            textSize = 13f
        })
        root.addView(otpSender)
        root.addView(Button(this).apply {
            text = "Request my OTP (Android consent)"
            setOnClickListener { startOtpConsent() }
        })
        status = TextView(this).apply {
            text = if (store.deviceToken().isNullOrBlank()) "Not enrolled" else "Enrolled locally; send heartbeat to check connection"
        }
        root.addView(status)
        setContentView(ScrollView(this).apply { addView(root, ViewGroup.LayoutParams(-1, -2)) })
        consumePairingIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        consumePairingIntent(intent)
    }

    private fun consumePairingIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme != "jbrpe" || data.host != "enroll") return
        val serverUrl = data.getQueryParameter("server").orEmpty().trim().trimEnd('/')
        val invitation = data.getQueryParameter("token").orEmpty().trim()
        if (!serverUrl.startsWith("https://") || invitation.isBlank()) {
            show("Pairing link is invalid. Use a fresh invitation from JB RPE.")
            return
        }
        server.setText(serverUrl)
        enrollment.setText(invitation)
        show("One-time pairing link loaded. Confirm the server, then tap Enroll this device.")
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
        val deviceName = name.text.toString().ifBlank { Build.MODEL }
        if (token.isEmpty()) { show("Enter the enrollment token from your administrator."); return }
        show("Enrolling…")
        io.execute {
            try {
                val result = request(serverUrl, "/api/agents/enroll", "POST", token, JSONObject()
                    .put("name", deviceName)
                    .put("platform", "android")
                    .put("arch", Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown")
                    .put("agentVersion", "1.0.0"))
                val deviceToken = result.getString("agentToken")
                store.save(result.getString("agentId"), deviceToken, serverUrl)
                runOnUiThread { enrollment.text.clear(); show("Enrolled successfully. Device token stored in Android Keystore.") }
            } catch (e: Exception) { runOnUiThread { show("Enrollment failed: ${e.message}") } }
        }
    }

    private fun permissionSnapshot(): JSONObject = JSONObject()
        .put("camera", checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
        .put("microphone", checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
        .put("location", checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED)
        .put("notifications", Build.VERSION.SDK_INT < 33 || checkSelfPermission("android.permission.POST_NOTIFICATIONS") == PackageManager.PERMISSION_GRANTED)

    private fun reportDeviceState() {
        val token = store.deviceToken() ?: return
        val id = store.agentId() ?: return
        val serverUrl = try { base() } catch (_: Exception) { return }
        io.execute {
            try {
                val permissions = permissionSnapshot()
                val heartbeatMetrics = JSONObject()
                    .put("hostname", Build.MODEL)
                    .put("platform", "android " + Build.VERSION.RELEASE)
                    .put("arch", Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown")
                    .put("uptimeSeconds", android.os.SystemClock.elapsedRealtime() / 1000)
                    .put("totalMemoryBytes", Runtime.getRuntime().maxMemory())
                    .put("freeMemoryBytes", Runtime.getRuntime().freeMemory())
                request(serverUrl, "/api/agents/heartbeat", "POST", token, JSONObject().put("agentId", id).put("metrics", heartbeatMetrics))
                request(serverUrl, "/api/events", "POST", token, JSONObject()
                    .put("type", "test")
                    .put("severity", "info")
                    .put("message", "Android companion permission and OTP-consent status updated")
                    .put("metadata", JSONObject()
                        .put("platform", "android")
                        .put("permissions", permissions)
                        .put("otpConsentStatus", otpConsentStatus)))
            } catch (e: Exception) { runOnUiThread { show("Permission/OTP status report failed: ${e.message}") } }
        }
    }

    private fun startOtpConsent() {
        val sender = otpSender.text.toString().trim()
        if (sender.isEmpty()) { show("Enter the expected sender first. This limits the consent request to that sender."); return }
        if (store.deviceToken().isNullOrBlank()) { show("Enroll this device before requesting OTP consent."); return }
        try {
            if (!smsReceiverRegistered) {
                val filter = IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION)
                if (Build.VERSION.SDK_INT >= 33) registerReceiver(smsConsentReceiver, filter, Context.RECEIVER_EXPORTED)
                else {
                    @Suppress("DEPRECATION")
                    registerReceiver(smsConsentReceiver, filter)
                }
                smsReceiverRegistered = true
            }
            otpConsentStatus = "waiting_for_sms"
            show("Waiting for an SMS from the specified sender. Android will ask you before the message is shared with this app.")
            SmsRetriever.getClient(this).startSmsUserConsent(sender)
                .addOnSuccessListener { reportDeviceState() }
                .addOnFailureListener {
                    otpConsentStatus = "error"
                    show("Could not start Android SMS User Consent: ${it.message}")
                    reportDeviceState()
                    unregisterSmsReceiver()
                }
        } catch (e: Exception) {
            otpConsentStatus = "error"
            show("Could not start OTP consent: ${e.message}")
            reportDeviceState()
            unregisterSmsReceiver()
        }
    }

    @Deprecated("Android SMS User Consent activity result callback")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != SMS_CONSENT_REQUEST) return
        if (resultCode == Activity.RESULT_OK && data != null) {
            val message = data.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE).orEmpty()
            val code = OTP_PATTERN.find(message)?.value
            otpConsentStatus = if (code == null) "consented_no_code" else "user_consented_code_received"
            if (code != null) {
                // The OTP is shown only on this device and is never sent to JB RPE or written to logs/storage.
                show("Your consented OTP is: $code. It remains on this phone; JB RPE receives only the consent status.")
            } else {
                show("You approved the SMS, but no 4–8 digit code was detected. The message was not retained.")
            }
        } else {
            otpConsentStatus = "user_denied"
            show("You declined the Android SMS consent prompt. No message was shared.")
        }
        reportDeviceState()
        unregisterSmsReceiver()
    }

    private fun unregisterSmsReceiver() {
        if (smsReceiverRegistered) {
            try { unregisterReceiver(smsConsentReceiver) } catch (_: Exception) { }
            smsReceiverRegistered = false
        }
    }

    override fun onDestroy() {
        unregisterSmsReceiver()
        io.shutdown()
        super.onDestroy()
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
                    .put("hostname", Build.MODEL)
                    .put("platform", "android " + Build.VERSION.RELEASE)
                    .put("arch", Build.SUPPORTED_ABIS.firstOrNull() ?: "unknown")
                    .put("uptimeSeconds", android.os.SystemClock.elapsedRealtime() / 1000)
                    .put("totalMemoryBytes", Runtime.getRuntime().maxMemory())
                    .put("freeMemoryBytes", Runtime.getRuntime().freeMemory())
                request(serverUrl, "/api/agents/heartbeat", "POST", token, JSONObject().put("agentId", id).put("metrics", metrics))
                request(serverUrl, "/api/events", "POST", token, JSONObject()
                    .put("type", "test")
                    .put("severity", "info")
                    .put("message", "Android companion permission and OTP-consent status updated")
                    .put("metadata", JSONObject()
                        .put("platform", "android")
                        .put("permissions", permissionSnapshot())
                        .put("otpConsentStatus", otpConsentStatus)))
                runOnUiThread { show("Connected. Permission and OTP-consent status reported to JB RPE.") }
            } catch (e: Exception) { runOnUiThread { show("Heartbeat failed: ${e.message}") } }
        }
    }

    private fun show(message: String) { runOnUiThread { status.text = message } }

    companion object {
        private const val SMS_CONSENT_REQUEST = 4207
        private val OTP_PATTERN = Regex("""(?<!\d)\d{4,8}(?!\d)""")
    }
}
