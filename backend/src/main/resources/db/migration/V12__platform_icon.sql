ALTER TABLE platform ADD COLUMN icon text
    CHECK (octet_length(icon) <= 200000 AND icon LIKE 'data:image/png;base64,iVBORw0KGgo%');
