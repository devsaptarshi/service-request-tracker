-- Branch scope for audit rows so non-admin readers only see their own branches.
ALTER TABLE "audit_logs" ADD COLUMN "branch_id" UUID;

-- Back-fill branch for request and comment audit rows.
UPDATE "audit_logs" a
SET "branch_id" = r."branch_id"
FROM "service_requests" r
WHERE a."entity_type" IN ('service_request', 'ServiceRequest', 'requests')
  AND a."entity_id" = r."id"::text
  AND a."organization_id" = r."organization_id";

UPDATE "audit_logs" a
SET "branch_id" = r."branch_id"
FROM "comments" c
JOIN "service_requests" r ON r."id" = c."request_id" AND r."organization_id" = c."organization_id"
WHERE a."entity_type" = 'comment'
  AND a."entity_id" = c."id"::text
  AND a."organization_id" = c."organization_id";

-- One naming convention for entity_type (previously: service_request / ServiceRequest / requests / ...).
UPDATE "audit_logs" SET "entity_type" = 'service_request' WHERE "entity_type" IN ('ServiceRequest', 'requests');
UPDATE "audit_logs" SET "entity_type" = 'branch' WHERE "entity_type" = 'branches';
UPDATE "audit_logs" SET "entity_type" = 'user' WHERE "entity_type" = 'users';
UPDATE "audit_logs" SET "entity_type" = 'team' WHERE "entity_type" = 'teams';
UPDATE "audit_logs" SET "entity_type" = 'organization' WHERE "entity_type" = 'organizations';

CREATE INDEX "audit_logs_organization_id_branch_id_created_at_idx"
ON "audit_logs"("organization_id", "branch_id", "created_at" DESC);
