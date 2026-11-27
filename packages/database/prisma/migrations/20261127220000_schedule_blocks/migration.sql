-- Additive migration for AGE-03 (Schedule blocks, holidays, and vacations).
-- Never modifies or cancels existing appointments.
CREATE TABLE "schedule_blocks" (
  "id" TEXT NOT NULL,
  "doctorId" TEXT,
  "startDatetime" TIMESTAMP(3) NOT NULL,
  "endDatetime" TIMESTAMP(3) NOT NULL,
  "reason" VARCHAR(200) NOT NULL,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "schedule_blocks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "schedule_blocks_valid_interval" CHECK ("endDatetime" > "startDatetime")
);

CREATE INDEX "schedule_blocks_doctorId_startDatetime_endDatetime_idx"
  ON "schedule_blocks"("doctorId", "startDatetime", "endDatetime");
CREATE INDEX "schedule_blocks_startDatetime_endDatetime_idx"
  ON "schedule_blocks"("startDatetime", "endDatetime");

ALTER TABLE "schedule_blocks"
  ADD CONSTRAINT "schedule_blocks_doctorId_fkey"
    FOREIGN KEY ("doctorId") REFERENCES "doctors"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "schedule_blocks_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
