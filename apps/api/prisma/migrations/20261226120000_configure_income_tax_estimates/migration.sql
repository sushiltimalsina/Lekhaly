CREATE TYPE "IncomeTaxMethod" AS ENUM (
  'entity_general',
  'entity_special_sector',
  'resident_individual_2083_84',
  'sole_proprietor_2083_84',
  'custom_flat'
);

ALTER TABLE "Company"
ADD COLUMN "incomeTaxMethod" "IncomeTaxMethod",
ADD COLUMN "incomeTaxCustomRate" DECIMAL(5,2);
