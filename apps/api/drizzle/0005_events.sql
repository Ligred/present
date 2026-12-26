ALTER TABLE "santa_assignments" DROP CONSTRAINT "santa_assignments_giver_id_profiles_id_fk";
--> statement-breakpoint
ALTER TABLE "santa_assignments" DROP CONSTRAINT "santa_assignments_receiver_id_profiles_id_fk";
--> statement-breakpoint
ALTER TABLE "santa_exclusions" DROP CONSTRAINT "santa_exclusions_giver_id_profiles_id_fk";
--> statement-breakpoint
ALTER TABLE "santa_exclusions" DROP CONSTRAINT "santa_exclusions_receiver_id_profiles_id_fk";
--> statement-breakpoint
ALTER TABLE "event_participants" ADD COLUMN "left_at" timestamp with time zone;--> statement-breakpoint
-- Checked at commit, as for pools: a group is deleted first, and its events are unbound as the last step.
ALTER TABLE "events" ALTER CONSTRAINT "events_group_id_groups_id_fk" DEFERRABLE INITIALLY DEFERRED;
