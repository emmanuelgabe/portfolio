-- Spring Batch 6 reads job instance ids from BATCH_JOB_INSTANCE_SEQ instead of BATCH_JOB_SEQ.
-- Renaming keeps the current value, so new ids do not collide with existing job instances.
-- On a new database the sequence does not exist yet: Spring Boot creates the batch schema after Flyway.
ALTER SEQUENCE IF EXISTS batch_job_seq RENAME TO batch_job_instance_seq;
