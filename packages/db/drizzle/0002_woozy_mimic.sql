CREATE TABLE "platform_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_must_change" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "partners" ADD COLUMN "bank_account_holder" text;--> statement-breakpoint
ALTER TABLE "partners" ADD COLUMN "bank_ifsc" text;--> statement-breakpoint
ALTER TABLE "partners" ADD COLUMN "bank_account_enc" text;--> statement-breakpoint
ALTER TABLE "partners" ADD COLUMN "bank_account_last4" text;--> statement-breakpoint
ALTER TABLE "partners" ADD COLUMN "kyc_submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "partners" ADD COLUMN "kyc_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "partners" ADD COLUMN "kyc_reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "partners" ADD COLUMN "status_reason" text;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN "default_prices" jsonb;--> statement-breakpoint
ALTER TABLE "screens" ADD COLUMN "is_active" boolean DEFAULT true NOT NULL;