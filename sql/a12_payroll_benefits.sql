-- Payroll "Load Benefits" checkbox: one flag per payroll run.
--
-- Run this BEFORE deploying the code that uses it: the app reads every
-- pay_header column, so payroll pages fail until the column exists. The old
-- code ignores it, so running it early is safe.
--
--   mysql -h <host> -u <user> -p <database> < sql/a12_payroll_benefits.sql
--
-- Existing runs get '0' (benefits not paid), which is how they were computed.
-- MySQL 5.7 has no ADD COLUMN IF NOT EXISTS, so a second run fails with
-- "Duplicate column name" and changes nothing.

ALTER TABLE pay_header
  ADD COLUMN pyh_benefit VARCHAR(1) NULL DEFAULT '0' COMMENT '1 = pay the employee Benefits tab' AFTER pyh_loan;
