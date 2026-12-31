package com.example.orbit.platform;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.Base64;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;

import com.example.orbit.shared.ApiProblem;
import org.springframework.http.HttpStatus;

final class PlatformIcon {
    private static final String PNG = "data:image/png;base64,";
    private static final String JPEG = "data:image/jpeg;base64,";
    private static final int MAX_BYTES = 1024 * 1024;

    private static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_ICON", "1 MB 이하의 PNG 또는 JPG 이미지를 선택하세요. 가로와 세로는 각각 2048px까지 가능합니다.");
    }

    static String read(String value) {
        if (value == null || value.isEmpty()) return null;
        String prefix = value.startsWith(PNG) ? PNG : JPEG;
        if (!value.startsWith(prefix) || value.length() - prefix.length() > 4 * Math.ceilDiv(MAX_BYTES, 3)) throw invalid();
        try {
            var bytes = Base64.getDecoder().decode(value.substring(prefix.length()));
            byte[] end = prefix.equals(PNG) ? new byte[]{73, 69, 78, 68, -82, 66, 96, -126} : new byte[]{-1, -39};
            if (bytes.length > MAX_BYTES || bytes.length < end.length
                    || !Arrays.equals(bytes, bytes.length - end.length, bytes.length, end, 0, end.length)) throw invalid();
            try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
                var reader = ImageIO.getImageReadersByFormatName(prefix.equals(PNG) ? "png" : "jpeg").next();
                try {
                    reader.addIIOReadWarningListener((source, warning) -> { throw invalid(); });
                    reader.setInput(input, true, true);
                    int size = Math.max(reader.getWidth(0), reader.getHeight(0));
                    if (size > 2048) throw invalid();
                    // 목록에 사용할 작은 PNG만 남기고 원본과 메타데이터는 저장하지 않는다.
                    int step = Math.ceilDiv(size, 128);
                    var params = reader.getDefaultReadParam();
                    params.setSourceSubsampling(step, step, 0, 0);
                    var out = new ByteArrayOutputStream();
                    if (!ImageIO.write(reader.read(0, params), "png", out)) throw invalid();
                    return PNG + Base64.getEncoder().encodeToString(out.toByteArray());
                } finally {
                    reader.dispose();
                }
            }
        } catch (IOException | RuntimeException error) {
            throw invalid();
        }
    }
}
