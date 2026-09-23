-- Store Message Central VerifyNow verificationId server-side so the farmer
-- app can keep sending { phone } / { phone, code } without a client-side id.
-- codeHash stays for OTP_MODE=mock and becomes nullable for SMS rows.

ALTER TABLE "OtpCode" ADD COLUMN "verificationId" TEXT;
ALTER TABLE "OtpCode" ALTER COLUMN "codeHash" DROP NOT NULL;
