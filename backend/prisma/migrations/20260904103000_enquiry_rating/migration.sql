-- Farmer rating of a consultation (1–5). Null until the farmer rates.
ALTER TABLE "Enquiry" ADD COLUMN "rating" INTEGER;
