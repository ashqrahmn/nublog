import jwt from 'jsonwebtoken';
import EmailModel from '../models/EmailModel.js';

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendNewPostEmail({ id, title, category, image }) {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, '');
  const jwtSecret = process.env.JWT_SECRET;
  const brevoUrl = process.env.BREVO_API_URL;
  const brevoKey = process.env.BREVO_API_KEY;
  const senderName = process.env.BREVO_SENDER_NAME;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;

  if (!jwtSecret || !siteUrl || !brevoUrl || !brevoKey || !senderName || !senderEmail) {
    console.error('Missing required email/JWT environment variables.');
    return;
  }

  const safeTitle = escapeHtml(title);
  const safeCategory = escapeHtml(category);
  const safeImage = escapeHtml(image);
  const safeBlogUrl = `${siteUrl}/blogs/${encodeURIComponent(String(id))}`;

  try {
    const subscribers = await EmailModel.find({}).lean();

    if (!subscribers.length) {
      return;
    }

    for (const user of subscribers) {
      const token = jwt.sign(
        { email: user.email, purpose: 'unsubscribe' },
        jwtSecret,
        { expiresIn: '7d' }
      );
      const unsubscribeLink = `${siteUrl}/unsubscribe?token=${encodeURIComponent(token)}`;

      const response = await fetch(brevoUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: {
            name: senderName,
            email: senderEmail,
          },
          to: [{ email: user.email }],
          subject: `${title} - New Post in ${category}`,
          htmlContent: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px;">
              <h2 style="color: #66825a;">New Blog in ${safeCategory}</h2>
              <p style="font-size: 16px;">Hi there,</p>
              <p style="font-size: 15px; line-height: 1.6;">
                We've just published a new blog post, and we think you'll enjoy it!
              </p>
              <h3 style="color: #333;">${safeTitle}</h3>
              <a href="${safeBlogUrl}" target="_blank">
                <img src="${safeImage}" alt="${safeTitle}" style="width: 100%; max-width: 520px; border-radius: 8px; margin: 20px 0;" />
              </a>
              <div style="text-align: center; margin: 30px 0;">
                <a href="${safeBlogUrl}" style="background-color: #66825a; color: #fff; padding: 12px 20px; border-radius: 5px; text-decoration: none; font-weight: bold;">
                  Read Full Blog
                </a>
              </div>
              <hr style="margin: 40px 0;" />
              <p style="font-size: 13px; color: #999; text-align: center;">
                You're receiving this email because you subscribed to NuBlog updates.<br />
                <a href="${unsubscribeLink}" style="color: #888; text-decoration: underline;">
                  Unsubscribe
                </a>
              </p>
            </div>
          `,
        }),
      });

      if (!response.ok) {
        console.error(`Failed to send post email (status ${response.status})`);
      }
    }
  } catch (error) {
    console.error('Error sending new post emails:', error.message);
  }
}