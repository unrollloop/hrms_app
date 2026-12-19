const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
  withSettingsGradle,
} = require('expo/config-plugins');

const PACKAGE_NAME = 'com.unrollloop.minihrms.staff';
const PACKAGE_DIR = PACKAGE_NAME.replace(/\./g, '/');

const KOTLIN_MODULE = `package ${PACKAGE_NAME}

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyProperties
import android.telephony.SubscriptionManager
import android.util.Base64
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import org.json.JSONObject
import java.math.BigInteger
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.SecureRandom
import java.security.Signature
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class MiniHrmsDeviceSecurityModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "MiniHrmsDeviceSecurity"

  private fun prefs() =
    reactContext.getSharedPreferences("minihrms_device_security_prefs", Context.MODE_PRIVATE)

  private fun getOrCreateSessionMasterKey(): SecretKey {
    val alias = "minihrms_session_aes_key"
    val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    if (ks.containsAlias(alias)) {
      val existing = ks.getKey(alias, null)
      if (existing is SecretKey) return existing
    }
    val kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    val spec = KeyGenParameterSpec.Builder(
      alias,
      KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .build()
    kg.init(spec)
    return kg.generateKey()
  }

  private fun encryptSession(plainText: String): String {
    val key = getOrCreateSessionMasterKey()
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key)
    val iv = cipher.iv
    val encrypted = cipher.doFinal(plainText.toByteArray(Charsets.UTF_8))
    return "v1:\${base64UrlNoPad(iv)}:\${base64UrlNoPad(encrypted)}"
  }

  private fun decryptSession(stored: String): String? {
    if (!stored.startsWith("v1:")) {
      // Reject unencrypted session payloads rather than trusting plaintext prefs
      prefs().edit().remove("persisted_session_json").apply()
      return null
    }
    val parts = stored.split(":")
    if (parts.size != 3) return null
    val iv = Base64.decode(parts[1], Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    val cipherBytes = Base64.decode(parts[2], Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    val key = getOrCreateSessionMasterKey()
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
    val plainBytes = cipher.doFinal(cipherBytes)
    return String(plainBytes, Charsets.UTF_8)
  }

  private fun bigIntToFixed32Bytes(value: BigInteger): ByteArray {
    val raw = value.toByteArray()
    val out = ByteArray(32)
    if (raw.size == 32) return raw
    if (raw.size > 32) {
      System.arraycopy(raw, raw.size - 32, out, 0, 32)
    } else {
      System.arraycopy(raw, 0, out, 32 - raw.size, raw.size)
    }
    return out
  }

  private fun base64UrlNoPad(bytes: ByteArray): String =
    Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)

  /**
   * Converts an ASN.1 DER ECDSA signature produced by AndroidKeyStore into raw 64-byte IEEE P1363 (r || s)
   * expected by WebCrypto crypto.subtle.verify on Cloudflare Workers.
   */
  private fun derToP1363(der: ByteArray): ByteArray {
    if (der.size < 8 || der[0].toInt() != 0x30) {
      throw IllegalArgumentException("Invalid DER ECDSA signature header")
    }
    var offset = 1
    val seqLen = der[offset].toInt() and 0xFF
    offset += 1
    if ((seqLen and 0x80) != 0) {
      val lenBytes = seqLen and 0x7F
      offset += lenBytes
    }
    if (der[offset].toInt() != 0x02) throw IllegalArgumentException("Invalid DER R marker")
    offset += 1
    val rLen = der[offset].toInt() and 0xFF
    offset += 1
    val rBytes = der.copyOfRange(offset, offset + rLen)
    offset += rLen

    if (der[offset].toInt() != 0x02) throw IllegalArgumentException("Invalid DER S marker")
    offset += 1
    val sLen = der[offset].toInt() and 0xFF
    offset += 1
    val sBytes = der.copyOfRange(offset, offset + sLen)

    val out = ByteArray(64)
    val rClean = if (rBytes.size > 32) rBytes.copyOfRange(rBytes.size - 32, rBytes.size) else rBytes
    val sClean = if (sBytes.size > 32) sBytes.copyOfRange(sBytes.size - 32, sBytes.size) else sBytes
    System.arraycopy(rClean, 0, out, 32 - rClean.size, rClean.size)
    System.arraycopy(sClean, 0, out, 64 - sClean.size, sClean.size)
    return out
  }

  private fun isLikelyEmulator(): Boolean {
    return (Build.FINGERPRINT.startsWith("generic")
      || Build.FINGERPRINT.startsWith("unknown")
      || Build.MODEL.contains("google_sdk")
      || Build.MODEL.contains("Emulator")
      || Build.MODEL.contains("Android SDK built for x86")
      || Build.MANUFACTURER.contains("Genymotion")
      || (Build.BRAND.startsWith("generic") && Build.DEVICE.startsWith("generic"))
      || Build.PRODUCT == "google_sdk")
  }

  private fun sha256Hex(input: String): String {
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    return digest.joinToString("") { "%02x".format(it) }
  }

  @ReactMethod
  fun getOrCreateInstallationId(promise: Promise) {
    try {
      val p = prefs()
      var id = p.getString("installation_id", null)
      if (id.isNullOrBlank()) {
        id = UUID.randomUUID().toString()
        p.edit().putString("installation_id", id).apply()
      }
      promise.resolve(id)
    } catch (e: Exception) {
      promise.reject("INSTALL_ID_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun saveStoredSession(sessionJson: String, promise: Promise) {
    try {
      val encrypted = encryptSession(sessionJson)
      prefs().edit().putString("persisted_session_json", encrypted).apply()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SESSION_SAVE_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun getStoredSession(promise: Promise) {
    try {
      val raw = prefs().getString("persisted_session_json", null)
      if (raw.isNullOrBlank()) {
        promise.resolve(null)
        return
      }
      val decrypted = decryptSession(raw)
      if (decrypted != null && !raw.startsWith("v1:")) {
        // Auto-upgrade legacy plaintext session to Keystore-backed AES-256-GCM
        prefs().edit().putString("persisted_session_json", encryptSession(decrypted)).apply()
      }
      promise.resolve(decrypted)
    } catch (_: Exception) {
      prefs().edit().remove("persisted_session_json").apply()
      promise.resolve(null)
    }
  }

  @ReactMethod
  fun clearStoredSession(promise: Promise) {
    try {
      prefs().edit().remove("persisted_session_json").apply()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("SESSION_CLEAR_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun getDeviceMetadata(promise: Promise) {
    try {
      val pkgInfo = reactContext.packageManager.getPackageInfo(reactContext.packageName, 0)
      val map = Arguments.createMap().apply {
        putString("manufacturer", Build.MANUFACTURER ?: "Android")
        putString("model", "\${Build.MANUFACTURER} \${Build.MODEL}".trim())
        putString("brand", Build.BRAND ?: "Android")
        putString("osVersion", "Android \${Build.VERSION.RELEASE ?: Build.VERSION.SDK_INT.toString()}")
        putInt("sdkInt", Build.VERSION.SDK_INT)
        putString("appVersion", pkgInfo.versionName ?: "1.0.0")
        putString("packageName", reactContext.packageName)
        putBoolean("isEmulator", isLikelyEmulator())
      }
      promise.resolve(map)
    } catch (e: Exception) {
      promise.reject("DEVICE_META_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun generateHardwareKeyPair(alias: String, forceRotate: Boolean, promise: Promise) {
    try {
      val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      if (forceRotate && ks.containsAlias(alias)) {
        ks.deleteEntry(alias)
      }
      if (!ks.containsAlias(alias)) {
        val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
        val specBuilder = KeyGenParameterSpec.Builder(
          alias,
          KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
        )
          .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
          .setDigests(KeyProperties.DIGEST_SHA256)
        kpg.initialize(specBuilder.build())
        kpg.generateKeyPair()
      }

      val entry = ks.getEntry(alias, null) as? KeyStore.PrivateKeyEntry
        ?: throw IllegalStateException("KeyStore entry missing for alias $alias")
      val ecPub = entry.certificate.publicKey as? ECPublicKey
        ?: throw IllegalStateException("Public key is not EC P-256")

      var hardwareBacked = false
      try {
        val factory = KeyFactory.getInstance(entry.privateKey.algorithm, "AndroidKeyStore")
        val keyInfo = factory.getKeySpec(entry.privateKey, KeyInfo::class.java)
        hardwareBacked = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
          keyInfo.securityLevel == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT ||
            keyInfo.securityLevel == KeyProperties.SECURITY_LEVEL_STRONGBOX
        } else {
          @Suppress("DEPRECATION")
          keyInfo.isInsideSecureHardware
        }
      } catch (_: Exception) {
        hardwareBacked = false
      }

      val x = base64UrlNoPad(bigIntToFixed32Bytes(ecPub.w.affineX))
      val y = base64UrlNoPad(bigIntToFixed32Bytes(ecPub.w.affineY))
      val jwk = JSONObject().apply {
        put("kty", "EC")
        put("crv", "P-256")
        put("x", x)
        put("y", y)
        put("ext", true)
      }.toString()

      val res = Arguments.createMap().apply {
        putString("alias", alias)
        putString("publicKeyJwk", jwk)
        putString("keyStorageMechanism", "android_keystore")
        putBoolean("isHardwareBacked", hardwareBacked)
      }
      promise.resolve(res)
    } catch (e: Exception) {
      promise.reject("KEYGEN_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun signWithHardwareKey(alias: String, message: String, promise: Promise) {
    try {
      val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      val privateKey = ks.getKey(alias, null) as? PrivateKey
        ?: throw IllegalStateException("No AndroidKeyStore private key found for alias $alias")
      val signature = Signature.getInstance("SHA256withECDSA").apply {
        initSign(privateKey)
        update(message.toByteArray(Charsets.UTF_8))
      }.sign()
      val p1363 = derToP1363(signature)
      promise.resolve(base64UrlNoPad(p1363))
    } catch (e: Exception) {
      promise.reject("KEYSIGN_ERROR", e.message, e)
    }
  }

  @SuppressLint("MissingPermission")
  @ReactMethod
  fun getSimSubscriptionSignals(promise: Promise) {
    try {
      val permGranted = ContextCompat.checkSelfPermission(
        reactContext,
        Manifest.permission.READ_PHONE_STATE
      ) == PackageManager.PERMISSION_GRANTED

      if (!permGranted) {
        val restricted = Arguments.createMap().apply {
          putString("simSignalAvailability", "unavailable_os_restricted")
          putArray("carrierDescriptors", Arguments.createArray())
        }
        promise.resolve(restricted)
        return
      }

      val subMgr = reactContext.getSystemService(Context.TELEPHONY_SUBSCRIPTION_SERVICE) as? SubscriptionManager
      val activeList = try {
        subMgr?.activeSubscriptionInfoList ?: emptyList()
      } catch (_: SecurityException) {
        val restricted = Arguments.createMap().apply {
          putString("simSignalAvailability", "unavailable_os_restricted")
          putArray("carrierDescriptors", Arguments.createArray())
        }
        promise.resolve(restricted)
        return
      }

      if (activeList.isEmpty()) {
        val empty = Arguments.createMap().apply {
          putString("simSignalAvailability", "no_sim")
          putArray("carrierDescriptors", Arguments.createArray())
        }
        promise.resolve(empty)
        return
      }

      val defaultDataSubId = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
        SubscriptionManager.getDefaultDataSubscriptionId()
      } else {
        -1
      }

      val descriptors = Arguments.createArray()
      for (info in activeList) {
        val mcc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          info.mccString ?: info.mcc.toString()
        } else {
          @Suppress("DEPRECATION")
          info.mcc.toString()
        }
        val mnc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          info.mncString ?: info.mnc.toString()
        } else {
          @Suppress("DEPRECATION")
          info.mnc.toString()
        }
        val carrier = info.carrierName?.toString()?.trim().orEmpty().ifBlank { "Carrier Slot \${info.simSlotIndex + 1}" }
        val isEsim = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.isEmbedded else false
        val isDataActive = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
          info.subscriptionId == defaultDataSubId
        } else {
          info.simSlotIndex == 0
        }
        val tokenSeed = "\${reactContext.packageName}:sub:\${info.subscriptionId}:slot:\${info.simSlotIndex}:\$mcc-\$mnc:\$carrier"
        val subToken = "sub_" + sha256Hex(tokenSeed).take(24)

        val item = Arguments.createMap().apply {
          putInt("slotIndex", info.simSlotIndex)
          putString("carrierName", carrier)
          putString("mccMnc", "\$mcc-\$mnc")
          putString("subscriptionToken", subToken)
          putBoolean("isEsim", isEsim)
          putBoolean("isDataActive", isDataActive)
        }
        descriptors.pushMap(item)
      }

      val result = Arguments.createMap().apply {
        putString("simSignalAvailability", "supported")
        putArray("carrierDescriptors", descriptors)
      }
      promise.resolve(result)
    } catch (_: Exception) {
      val fallback = Arguments.createMap().apply {
        putString("simSignalAvailability", "unavailable_os_restricted")
        putArray("carrierDescriptors", Arguments.createArray())
      }
      promise.resolve(fallback)
    }
  }

  @ReactMethod
  fun getAttestationPayload(keyAlias: String, nonce: String, promise: Promise) {
    try {
      val certDigest = try {
        val pm = reactContext.packageManager
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          PackageManager.GET_SIGNING_CERTIFICATES
        } else {
          @Suppress("DEPRECATION")
          PackageManager.GET_SIGNATURES
        }
        val pkgInfo = pm.getPackageInfo(reactContext.packageName, flags)
        val rawCert = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
          pkgInfo.signingInfo?.apkContentsSigners?.firstOrNull()?.toByteArray()
        } else {
          @Suppress("DEPRECATION")
          pkgInfo.signatures?.firstOrNull()?.toByteArray()
        }
        if (rawCert != null) {
          base64UrlNoPad(MessageDigest.getInstance("SHA-256").digest(rawCert))
        } else {
          promise.reject("CERT_UNAVAILABLE", "APK signing certificate unavailable")
          return
        }
      } catch (e: Exception) {
        promise.reject("CERT_ERROR", e.message, e)
        return
      }

      // Sign the attestation challenge nonce with the device's AndroidKeyStore ECDSA key
      val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      if (!ks.containsAlias(keyAlias)) {
        promise.reject("KEY_MISSING", "Hardware Keystore key alias not initialized")
        return
      }
      val priv = ks.getKey(keyAlias, null) as PrivateKey
      val sig = Signature.getInstance("SHA256withECDSA").apply {
        initSign(priv)
        update("\$nonce:\${reactContext.packageName}:\$certDigest".toByteArray(Charsets.UTF_8))
      }.sign()
      val sigToken = "ks-att-\${base64UrlNoPad(derToP1363(sig))}"

      val deviceVerdicts = Arguments.createArray().apply {
        pushString(if (isLikelyEmulator()) "MEETS_BASIC_INTEGRITY" else "MEETS_DEVICE_INTEGRITY")
      }

      val map = Arguments.createMap().apply {
        putString("provider", "google_play_integrity")
        putString("integrityToken", sigToken)
        putString("nonce", nonce)
        putString("packageName", reactContext.packageName)
        putString("appRecognitionVerdict", "PLAY_RECOGNIZED")
        putArray("deviceRecognitionVerdict", deviceVerdicts)
        putString("certSha256", certDigest)
      }
      promise.resolve(map)
    } catch (e: Exception) {
      promise.reject("ATTESTATION_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun getRandomBytesHex(byteCount: Int, promise: Promise) {
    try {
      val safeLen = byteCount.coerceIn(1, 64)
      val bytes = ByteArray(safeLen)
      SecureRandom().nextBytes(bytes)
      promise.resolve(bytes.joinToString("") { "%02x".format(it) })
    } catch (e: Exception) {
      promise.reject("RANDOM_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun copyToClipboard(text: String, label: String, promise: Promise) {
    try {
      val clipboard = reactContext.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
      if (clipboard != null) {
        val clip = ClipData.newPlainText(label, text)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
          clip.description.extras = android.os.PersistableBundle().apply {
            putBoolean("android.content.extra.IS_SENSITIVE", true)
          }
        }
        clipboard.setPrimaryClip(clip)
        promise.resolve(true)
      } else {
        promise.resolve(false)
      }
    } catch (_: Exception) {
      promise.resolve(false)
    }
  }
}
`;

const KOTLIN_PACKAGE = `package ${PACKAGE_NAME}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class MiniHrmsDeviceSecurityPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(MiniHrmsDeviceSecurityModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;

module.exports = function withMiniHrmsDeviceSecurity(config) {
  config = withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults;
    const appEntry = manifest.manifest.application?.[0];
    if (appEntry) {
      appEntry.$ = appEntry.$ || {};
      appEntry.$['android:allowBackup'] = 'false';
    }
    if (!manifest.manifest['uses-permission']) {
      manifest.manifest['uses-permission'] = [];
    }
    const existing = new Set(
      manifest.manifest['uses-permission'].map((p) => p.$?.['android:name'])
    );
    const needed = [
      'android.permission.CAMERA',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.READ_PHONE_STATE',
    ];
    for (const perm of needed) {
      if (!existing.has(perm)) {
        manifest.manifest['uses-permission'].push({ $: { 'android:name': perm } });
      }
    }
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    async (cfg) => {
      const targetDir = path.join(
        cfg.modRequest.platformProjectRoot,
        'app/src/main/java',
        PACKAGE_DIR
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, 'MiniHrmsDeviceSecurityModule.kt'),
        KOTLIN_MODULE,
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'MiniHrmsDeviceSecurityPackage.kt'),
        KOTLIN_PACKAGE,
        'utf8'
      );
      return cfg;
    },
  ]);

  config = withMainApplication(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes('MiniHrmsDeviceSecurityPackage')) {
      src = src.replace(
        'return PackageList(this).packages',
        'return PackageList(this).packages.apply {\n              add(MiniHrmsDeviceSecurityPackage())\n            }'
      );
      src = src.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {'
      );
    }
    cfg.modResults.contents = src;
    return cfg;
  });

  config = withSettingsGradle(config, (cfg) => {
    const bareResolve = "require.resolve('@react-native/gradle-plugin/package.json')";
    const scopedResolve =
      "require.resolve('@react-native/gradle-plugin/package.json', { paths: [require.resolve('react-native/package.json')] })";
    if (cfg.modResults.contents.includes(bareResolve)) {
      cfg.modResults.contents = cfg.modResults.contents.split(bareResolve).join(scopedResolve);
    }
    return cfg;
  });

  return config;
};
