package com.rentalos.proof

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.UUID

class RentalProofModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RentalProof")
    AsyncFunction("attest") { nonce: String ->
      require(Regex("[a-f0-9]{64}").matches(nonce))
      val challenge = nonce.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
      val alias = "rentalos.pair." + UUID.randomUUID()
      val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      try {
        val gen = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore")
        gen.initialize(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN)
          .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
          .setDigests(KeyProperties.DIGEST_SHA256)
          .setAttestationChallenge(challenge)
          .build())
        val pair = gen.generateKeyPair()
        val signed = Signature.getInstance("SHA256withECDSA").run {
          initSign(pair.private)
          update(challenge)
          sign()
        }
        val chain = ks.getCertificateChain(alias).map { Base64.encodeToString(it.encoded, Base64.NO_WRAP) }
        mapOf("chain" to chain, "signature" to Base64.encodeToString(signed, Base64.NO_WRAP), "nonce" to nonce)
      } finally {
        if (ks.containsAlias(alias)) ks.deleteEntry(alias)
      }
    }
  }
}
