// Outgoing email through Brevo's HTTPS API. SMTP is not used because Render's
// free tier blocks it. To switch provider, only this file needs to change.
const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

export function isEmailConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  const response = await fetch(BREVO_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-key': process.env.BREVO_API_KEY!
    },
    body: JSON.stringify({
      sender: { name: 'RentHub', email: process.env.EMAIL_FROM },
      to: [{ email: to }],
      subject,
      textContent: text
    })
  });

  if (!response.ok) {
    throw new Error(`Email provider returned ${response.status}: ${await response.text().catch(() => '')}`);
  }
}
