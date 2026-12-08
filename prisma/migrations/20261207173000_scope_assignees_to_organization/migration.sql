ALTER TABLE "service_requests"
DROP CONSTRAINT "service_requests_assigned_to_id_fkey";

ALTER TABLE "service_requests"
ADD CONSTRAINT "service_requests_assigned_to_id_organization_id_fkey"
FOREIGN KEY ("assigned_to_id", "organization_id")
REFERENCES "users"("id", "organization_id")
ON DELETE RESTRICT ON UPDATE CASCADE;
