package com.example.orbit.attachment;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;

import com.example.orbit.activity.Activity;
import com.example.orbit.shared.ApiProblem;
import org.springframework.http.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/subscriptions/{subscription}/files")
@Transactional
class AttachmentController {
    record Info(String id, String name, long size, String type) {}
    record Owner(String provider, long account) {}

    private final JdbcTemplate jdbc;
    private final Activity activity;

    AttachmentController(JdbcTemplate jdbc, Activity activity) {
        this.jdbc = jdbc;
        this.activity = activity;
    }

    private Owner owner(String subscription) {
        var rows = jdbc.query("""
                SELECT a.provider, a.id FROM subscription s JOIN managed_account a ON s.account_id = a.id
                WHERE s.id = ? FOR KEY SHARE OF a
                """, (row, i) -> new Owner(row.getString("provider"), row.getLong("id")), subscription);
        if (rows.isEmpty()) throw new ApiProblem(HttpStatus.NOT_FOUND, "NOT_FOUND", "구독이 없습니다.");
        return rows.getFirst();
    }

    @GetMapping
    List<Info> list(@PathVariable String subscription) {
        owner(subscription);
        return jdbc.query("""
                SELECT id, name, octet_length(content), media_type FROM attachment
                WHERE subscription_id = ? ORDER BY created_at, id
                """, (row, i) -> new Info(row.getString(1), row.getString(2), row.getLong(3), row.getString(4)), subscription);
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    ResponseEntity<Info> upload(@PathVariable String subscription, @RequestParam("file") List<MultipartFile> files) throws IOException {
        var owner = owner(subscription);
        if (files.size() != 1) throw Evidence.invalid();
        var file = Evidence.read(files.getFirst());
        var ids = jdbc.queryForList("""
                INSERT INTO attachment (subscription_id, account_id, name, media_type, content)
                VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id
                """, String.class, subscription, owner.account(), file.name(), file.type(), file.content());
        if (ids.isEmpty()) {
            var id = jdbc.queryForObject("""
                    SELECT id FROM attachment WHERE subscription_id = ? AND name = ? AND content = ?
                    """, String.class, subscription, file.name(), file.content());
            return ResponseEntity.ok(new Info(id, file.name(), file.content().length, file.type()));
        }
        var id = ids.getFirst();
        activity.record(owner.provider(), id, "증빙 파일", "업로드");
        return ResponseEntity.status(HttpStatus.CREATED).body(new Info(id, file.name(), file.content().length, file.type()));
    }

    @GetMapping("/{id}/{mode:preview|download}")
    ResponseEntity<byte[]> open(@PathVariable String subscription, @PathVariable String id, @PathVariable String mode) {
        var owner = owner(subscription);
        boolean preview = mode.equals("preview");
        var rows = jdbc.query("""
                SELECT name, media_type, content FROM attachment WHERE subscription_id = ? AND id = ?
                """, (row, i) -> {
            var disposition = preview ? ContentDisposition.inline() : ContentDisposition.attachment();
            return ResponseEntity.ok().contentType(MediaType.parseMediaType(row.getString("media_type")))
                    .cacheControl(CacheControl.noStore())
                    .header(HttpHeaders.CONTENT_DISPOSITION, disposition.filename(row.getString("name"), StandardCharsets.UTF_8).build().toString())
                    .body(row.getBytes("content"));
        }, subscription, id);
        if (rows.isEmpty()) throw new ApiProblem(HttpStatus.NOT_FOUND, "NOT_FOUND", "파일이 없습니다.");
        activity.record(owner.provider(), id, "증빙 파일", preview ? "미리보기" : "다운로드");
        return rows.getFirst();
    }
}
