package expo.modules.smsnative

import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Telephony
import android.telephony.SmsManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

// Sem confirmação do Android em 30 s, o envio é dado como falho.
private const val SENT_TIMEOUT_MS = 30_000L

class ExpoSmsNativeModule : Module() {
    private var receiver: BroadcastReceiver? = null

    override fun definition() = ModuleDefinition {
        Name("ExpoSmsNative")

        Events("onSmsReceived")

        // Só resolve depois que o Android confirma que o SMS saiu do
        // aparelho (sentIntent). Antes o envio era "dispara e esquece":
        // qualquer falha (sem sinal, sem crédito, número inválido) só
        // aparecia como "tempo esgotado" esperando a resposta.
        AsyncFunction("sendSms") { phoneNumber: String, message: String, promise: Promise ->
            sendSms(phoneNumber, message, promise)
        }

        Function("startListening") {
            startListening()
        }

        Function("stopListening") {
            stopListening()
        }

        OnDestroy {
            stopListening()
        }
    }

    // getDefault() está obsoleto desde o Android 12. O chip é o escolhido
    // no Android para SMS; com dois chips em "Perguntar sempre" o envio
    // falha com RESULT_NO_DEFAULT_SMS_APP (32) e o app avisa o usuário.
    private fun smsManagerFor(context: Context): SmsManager =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            context.getSystemService(SmsManager::class.java)
        } else {
            @Suppress("DEPRECATION")
            SmsManager.getDefault()
        }

    private fun sentErrorMessage(resultCode: Int): String = when (resultCode) {
        SmsManager.RESULT_ERROR_NO_SERVICE ->
            "Sem serviço de celular. Verifique o sinal do chip deste aparelho."
        SmsManager.RESULT_ERROR_RADIO_OFF ->
            "O rádio do celular está desligado (modo avião?)."
        SmsManager.RESULT_ERROR_NULL_PDU ->
            "Não foi possível montar o SMS."
        SmsManager.RESULT_ERROR_GENERIC_FAILURE ->
            "A operadora recusou o SMS. Verifique o crédito do chip deste aparelho e o número do rastreador."
        SmsManager.RESULT_NO_DEFAULT_SMS_APP ->
            "Este celular tem dois chips e o SMS está em \"Perguntar sempre\". Em Configurações › Rede e internet › SIMs › SMS, escolha o chip que vai mandar os SMS ao rastreador."
        else ->
            "Falha ao enviar o SMS (código $resultCode)."
    }

    private fun sendSms(phoneNumber: String, message: String, promise: Promise) {
        val context = appContext.reactContext

        if (context == null) {
            promise.reject("ERR_SMS_CONTEXT", "Aplicativo não está pronto para enviar SMS.", null)
            return
        }

        val smsManager = smsManagerFor(context)
        val parts = smsManager.divideMessage(message)

        // Ação única por envio: as confirmações de um SMS não se
        // misturam com as de outro.
        val action = "${context.packageName}.SMS_SENT.${UUID.randomUUID()}"
        val handler = Handler(Looper.getMainLooper())

        var pending = parts.size
        // finish() pode vir da thread do módulo (exceção no envio) ou da
        // principal (confirmação/tempo esgotado): resolve uma vez só.
        val finished = AtomicBoolean(false)
        var sentReceiver: BroadcastReceiver? = null

        fun finish(error: String?, code: String = "ERR_SMS_SEND") {
            if (!finished.compareAndSet(false, true)) return

            handler.removeCallbacksAndMessages(null)

            try {
                sentReceiver?.let { context.unregisterReceiver(it) }
            } catch (e: Exception) {
                // já estava desregistrado
            }

            if (error == null) {
                promise.resolve(true)
            } else {
                promise.reject(code, error, null)
            }
        }

        sentReceiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context?, intent: Intent?) {
                if (resultCode != Activity.RESULT_OK) {
                    // ERR_SMS_NO_SIM: a tela oferece abrir as configurações de SIM.
                    val code = if (resultCode == SmsManager.RESULT_NO_DEFAULT_SMS_APP) {
                        "ERR_SMS_NO_SIM"
                    } else {
                        "ERR_SMS_SEND"
                    }

                    finish(sentErrorMessage(resultCode), code)
                    return
                }

                pending -= 1

                if (pending <= 0) {
                    finish(null)
                }
            }
        }

        val filter = IntentFilter(action)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.registerReceiver(sentReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            context.registerReceiver(sentReceiver, filter)
        }

        val sentIntents = ArrayList<PendingIntent>()

        for (index in parts.indices) {
            val intent = Intent(action).setPackage(context.packageName)

            sentIntents.add(
                PendingIntent.getBroadcast(
                    context,
                    index,
                    intent,
                    PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE
                )
            )
        }

        handler.postDelayed({
            finish("O Android não confirmou o envio do SMS em 30 segundos.")
        }, SENT_TIMEOUT_MS)

        try {
            if (parts.size > 1) {
                smsManager.sendMultipartTextMessage(phoneNumber, null, parts, sentIntents, null)
            } else {
                smsManager.sendTextMessage(phoneNumber, null, message, sentIntents[0], null)
            }
        } catch (e: Exception) {
            finish("Não foi possível enviar o SMS: ${e.message ?: e.javaClass.simpleName}")
        }
    }

    private fun startListening() {
        if (receiver != null) return

        val context = appContext.reactContext ?: return

        receiver = object : BroadcastReceiver() {
            override fun onReceive(ctx: Context?, intent: Intent?) {
                if (intent?.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return

                val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent)
                if (messages.isNullOrEmpty()) return

                val originatingAddress = messages[0].originatingAddress ?: ""
                val body = messages.joinToString(separator = "") { it.messageBody ?: "" }

                sendEvent(
                    "onSmsReceived",
                    mapOf(
                        "originatingAddress" to originatingAddress,
                        "body" to body,
                        "timestamp" to System.currentTimeMillis()
                    )
                )
            }
        }

        context.registerReceiver(receiver, IntentFilter(Telephony.Sms.Intents.SMS_RECEIVED_ACTION))
    }

    private fun stopListening() {
        val context = appContext.reactContext ?: return

        receiver?.let {
            try {
                context.unregisterReceiver(it)
            } catch (e: Exception) {
                // já estava desregistrado
            }
        }
        receiver = null
    }
}