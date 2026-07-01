-- Add recurrence_days column to routines and check_ins tables
-- recurrence_days: int[] where 0=Mon, 1=Tue, 2=Wed, 3=Thu, 4=Fri, 5=Sat, 6=Sun
-- NULL or empty array means "every day"

ALTER TABLE routines   ADD COLUMN IF NOT EXISTS recurrence_days int[] DEFAULT NULL;
ALTER TABLE check_ins  ADD COLUMN IF NOT EXISTS recurrence_days int[] DEFAULT NULL;
