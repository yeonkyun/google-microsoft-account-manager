package com.example.orbit.attachment;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.Locale;

import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;

import com.example.orbit.shared.ApiProblem;
import org.apache.pdfbox.io.RandomAccessReadBuffer;
import org.apache.pdfbox.pdfparser.PDFParser;
import org.springframework.http.HttpStatus;
import org.springframework.web.multipart.MultipartFile;

record Evidence(String name, String type, byte[] content) {
    static ApiProblem invalid() {
        return new ApiProblem(HttpStatus.BAD_REQUEST, "INVALID_FILE", "파일 이름과 형식, 크기를 확인하세요.");
    }

    static Evidence read(MultipartFile file) throws IOException {
        if (file.isEmpty() || file.getSize() > 10 * 1024 * 1024 || file.getOriginalFilename() == null || file.getContentType() == null) {
            throw invalid();
        }
        var name = Normalizer.normalize(file.getOriginalFilename(), Normalizer.Form.NFC);
        if (name.length() > 255 || !name.equals(name.strip()) || name.startsWith(".")
                || !name.matches("[^/\\\\:\\p{Cc}\\p{Cf}]+")) throw invalid();
        var lower = name.toLowerCase(Locale.ROOT);
        byte[] bytes = file.getBytes();
        try {
            boolean valid = switch (file.getContentType()) {
                case "application/pdf" -> lower.endsWith(".pdf") && pdf(bytes);
                case "image/png" -> lower.endsWith(".png") && image(bytes, "png");
                case "image/jpeg" -> (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) && image(bytes, "jpeg");
                default -> false;
            };
            if (valid) return new Evidence(name, file.getContentType(), bytes);
        } catch (IOException | RuntimeException error) {
            throw invalid();
        }
        throw invalid();
    }

    private static boolean pdf(byte[] bytes) throws IOException {
        if (bytes.length < 8 || !new String(bytes, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-")) return false;
        try (var input = new RandomAccessReadBuffer(bytes); var document = new PDFParser(input).parse(false)) {
            return document.getNumberOfPages() > 0 && document.getPage(0) != null;
        }
    }

    private static boolean image(byte[] bytes, String format) throws IOException {
        byte[] end = format.equals("png") ? new byte[]{73, 69, 78, 68, -82, 66, 96, -126} : new byte[]{-1, -39};
        if (bytes.length < end.length || !Arrays.equals(bytes, bytes.length - end.length, bytes.length, end, 0, end.length)) return false;
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            var reader = ImageIO.getImageReadersByFormatName(format).next();
            try {
                reader.addIIOReadWarningListener((source, warning) -> { throw invalid(); });
                reader.setInput(input, true, true);
                var width = reader.getWidth(0);
                var height = reader.getHeight(0);
                // 원본 해상도만큼 메모리를 잡지 않고 압축된 이미지 본문을 읽는다.
                if (width > 65535 || height > 65535 || (long) width * height > 64_000_000) return false;
                int step = Math.ceilDiv(Math.max(width, height), 256);
                var params = reader.getDefaultReadParam();
                params.setSourceSubsampling(step, step, 0, 0);
                return reader.read(0, params) != null;
            } finally {
                reader.dispose();
            }
        }
    }
}
