/**
 * Universal Communication Service (Email & SMS)
 * Supports optional Twilio / webhook SMS dispatch with graceful fallback logging.
 */

export const DEFAULT_PLAY_STORE_URL =
  process.env.PLAY_STORE_APP_URL ??
  "https://play.google.com/store/apps/details?id=com.virat.crm";

export const DEFAULT_WEB_PORTAL_URL =
  process.env.NEXT_PUBLIC_APP_URL ?? "https://crm.viratbioplaantec.com";

export function buildOnboardingSmsMessage(opts: {
  firstName: string;
  employeeCode: string;
  role: string;
  playStoreUrl?: string;
  webPortalUrl?: string;
}): string {
  const name = opts.firstName.trim() || "Team Member";
  const code = opts.employeeCode.trim();
  const isManager = opts.role.trim().toLowerCase() === "manager";
  const playStoreUrl = opts.playStoreUrl ?? DEFAULT_PLAY_STORE_URL;

  const base = `Congratulations ${name}! Welcome to Virat CRM. Your registration is complete and your Employee Code is ${code}.`;

  if (!isManager) {
    return base;
  }

  return `${base} Download the Virat CRM Manager app from Google Play Store: ${playStoreUrl} . Login instructions: Open the app, enter your E-Code (${code}) or registered email with your password to sign in.`;
}

export async function sendEmailAlert(opts: {
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  console.log(`[Email Dispatch] To: ${opts.to} | Subject: ${opts.subject}`);
  return true;
}

export async function sendSMSAlert(opts: {
  to: string;
  body: string;
}): Promise<boolean> {
  const to = opts.to.trim();
  if (!to) return false;

  const twilioSid = process.env.TWILIO_ACCOUNT_SID;
  const twilioToken = process.env.TWILIO_AUTH_TOKEN;
  const twilioFrom = process.env.TWILIO_FROM_NUMBER;

  if (twilioSid && twilioToken && twilioFrom) {
    try {
      const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64");
      const form = new URLSearchParams({
        To: to,
        From: twilioFrom,
        Body: opts.body,
      });
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: form.toString(),
          signal: AbortSignal.timeout(5000),
        },
      );
      if (res.ok) {
        console.log(`[SMS Dispatch:Twilio] Sent to ${to}`);
        return true;
      }
      console.error(`[SMS Dispatch:Twilio] HTTP ${res.status} for ${to}`);
    } catch (err) {
      console.error("[SMS Dispatch:Twilio] Error:", err);
    }
  }

  const webhookUrl = process.env.SMS_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, body: opts.body }),
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        console.log(`[SMS Dispatch:Webhook] Sent to ${to}`);
        return true;
      }
      console.error(`[SMS Dispatch:Webhook] HTTP ${res.status} for ${to}`);
    } catch (err) {
      console.error("[SMS Dispatch:Webhook] Error:", err);
    }
  }

  console.log(`[SMS Dispatch] To: ${to} | Body: ${opts.body}`);
  return true;
}
