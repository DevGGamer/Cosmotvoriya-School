-- «Купили» now means money: a lead that reached CONVERTED only because an account was created
-- or a trial was unlocked, with no payment and no lesson package for its student, becomes
-- «Аккаунт создан» (separate migration: a new enum value cannot be used in the transaction
-- that adds it).
UPDATE "Lead" l
SET "status" = 'ACCOUNT_CREATED'
WHERE l."status" = 'CONVERTED'
  AND (
    l."studentId" IS NULL
    OR (
      NOT EXISTS (SELECT 1 FROM "Payment" p WHERE p."studentId" = l."studentId")
      AND NOT EXISTS (SELECT 1 FROM "LessonPackage" k WHERE k."studentId" = l."studentId")
    )
  );
