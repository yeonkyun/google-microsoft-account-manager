package com.example.orbit.operator;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URLEncoder;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.InstantSource;
import java.util.Base64;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import com.eatthepath.otp.TimeBasedOneTimePasswordGenerator;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.WriterException;
import com.google.zxing.client.j2se.MatrixToImageWriter;
import com.google.zxing.qrcode.QRCodeWriter;
import org.apache.commons.codec.binary.Base32;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import static java.nio.charset.StandardCharsets.UTF_8;

@Service
class Authenticator {
    record Challenge(String operatorId, String email, byte[] sealed, boolean enroll, Instant expires) {}
    record Setup(String key, String qrPng) {}

    private final JdbcTemplate jdbc;
    private final InstantSource time;
    private final SecretKeySpec master;
    private final SecureRandom random = new SecureRandom();
    private final TimeBasedOneTimePasswordGenerator totp = new TimeBasedOneTimePasswordGenerator();
    private final Attempts attempts = new Attempts();

    Authenticator(JdbcTemplate jdbc, InstantSource time, @Value("${ORBIT_MASTER_KEY:}") String encoded) {
        this.jdbc = jdbc;
        this.time = time;
        byte[] key = Base64.getDecoder().decode(encoded);
        if (key.length != 32) throw new IllegalStateException("ORBIT_MASTER_KEY에 Base64로 인코딩한 32바이트 키를 지정하세요.");
        master = new SecretKeySpec(key, "AES");
    }

    Challenge begin() throws GeneralSecurityException {
        var operator = jdbc.queryForMap("SELECT id::text, email, totp_key FROM operator_user");
        byte[] sealed = (byte[]) operator.get("totp_key");
        return new Challenge((String) operator.get("id"), (String) operator.get("email"),
                sealed == null ? newKey() : sealed, sealed == null, time.instant().plusSeconds(300));
    }

    boolean current(Challenge challenge) {
        return challenge != null && time.instant().isBefore(challenge.expires())
                && (!challenge.enroll() || jdbc.queryForObject("SELECT totp_key IS NULL FROM operator_user", Boolean.class));
    }

    Setup setup(Challenge challenge) throws GeneralSecurityException, WriterException, IOException {
        if (!challenge.enroll()) return null;
        String key = Base32.builder().get().encodeToString(open(challenge.sealed()));
        String uri = "otpauth://totp/Orbit:" + URLEncoder.encode(challenge.email(), UTF_8).replace("+", "%20")
                + "?secret=" + key + "&issuer=Orbit";
        var png = new ByteArrayOutputStream();
        MatrixToImageWriter.writeToStream(new QRCodeWriter().encode(uri, BarcodeFormat.QR_CODE, 256, 256), "PNG", png);
        return new Setup(key, Base64.getEncoder().encodeToString(png.toByteArray()));
    }

    boolean verify(Challenge challenge, String code) throws GeneralSecurityException {
        var key = new SecretKeySpec(open(challenge.sealed()), totp.getAlgorithm());
        Instant now = time.instant();
        return attempts.check(now, () -> {
            long current = now.getEpochSecond() / 30;
            for (long step = current; step >= current - 1; step--) {
                String expected;
                try {
                    expected = totp.generateOneTimePasswordString(key, Instant.ofEpochSecond(step * 30));
                } catch (GeneralSecurityException ex) {
                    throw new IllegalStateException("인증 코드를 확인할 수 없습니다.", ex);
                }
                if (MessageDigest.isEqual(expected.getBytes(UTF_8), code.getBytes(UTF_8))) {
                    // First enrollment and later code reuse are decided by one database write.
                    return challenge.enroll()
                            ? jdbc.update("UPDATE operator_user SET totp_key = ?, last_totp_step = ? WHERE totp_key IS NULL",
                                    challenge.sealed(), step) == 1
                            : jdbc.update("UPDATE operator_user SET last_totp_step = ? WHERE totp_key = ? AND last_totp_step < ?",
                                    step, challenge.sealed(), step) == 1;
                }
            }
            return false;
        });
    }

    private byte[] newKey() throws GeneralSecurityException {
        byte[] secret = new byte[20];
        byte[] iv = new byte[12];
        random.nextBytes(secret);
        random.nextBytes(iv);
        var cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, master, new GCMParameterSpec(128, iv));
        return ByteBuffer.allocate(iv.length + cipher.getOutputSize(secret.length)).put(iv).put(cipher.doFinal(secret)).array();
    }

    private byte[] open(byte[] sealed) throws GeneralSecurityException {
        var cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, master, new GCMParameterSpec(128, sealed, 0, 12));
        return cipher.doFinal(sealed, 12, sealed.length - 12);
    }
}
