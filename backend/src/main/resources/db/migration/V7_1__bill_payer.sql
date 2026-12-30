ALTER TABLE bill ADD expected_payer text;

-- 이전 청구에는 예정 입금자명이 없어 확인된 입금자명, 구매자 기본값 순으로 채운다.
UPDATE bill b
SET expected_payer = coalesce((SELECT payer FROM payment WHERE bill_id = b.id), u.payer)
FROM buyer u WHERE u.id = b.buyer_id;

ALTER TABLE bill ALTER COLUMN expected_payer SET NOT NULL, ADD CHECK (btrim(expected_payer) <> '');
