-- Links are rendered as <a href>: anything that is not http(s) (e.g. javascript:) is dropped.
UPDATE "Project" SET "linkUrl" = NULL WHERE "linkUrl" IS NOT NULL AND "linkUrl" !~* '^https?://';
UPDATE "User" SET "meetingUrl" = NULL WHERE "meetingUrl" IS NOT NULL AND "meetingUrl" !~* '^https?://';
