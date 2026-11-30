// Email Notification Service — Uses EmailJS (free tier: 200 emails/month)
import emailjs from '@emailjs/browser';
import { getAppSettings } from './settingsService';

// Default keys (can be overridden in admin Settings)
const DEFAULT_SERVICE_ID = 'service_s9wogqc';
const DEFAULT_TEMPLATE_ID = 'template_4jjct3n';
const DEFAULT_PUBLIC_KEY = '_B8LRrfbNPBXmrkSY';

async function getEmailConfig() {
    try {
        const settings = await getAppSettings();
        return {
            serviceId: (settings.emailjsServiceId || DEFAULT_SERVICE_ID).trim(),
            templateId: (settings.emailjsTemplateId || DEFAULT_TEMPLATE_ID).trim(),
            publicKey: (settings.emailjsPublicKey || DEFAULT_PUBLIC_KEY).trim(),
        };
    } catch {
        return {
            serviceId: DEFAULT_SERVICE_ID,
            templateId: DEFAULT_TEMPLATE_ID,
            publicKey: DEFAULT_PUBLIC_KEY,
        };
    }
}

/**
 * Send notification email. Silently fails — never blocks main workflow.
 * Returns { success: boolean, error?: string }
 */
export async function sendNotificationEmail(toEmail, toName, subject, message) {
    if (!toEmail || !String(toEmail).includes('@')) {
        return { success: false, error: 'Invalid recipient email' };
    }

    try {
        const config = await getEmailConfig();
        if (!config.serviceId || !config.templateId || !config.publicKey) {
            return { success: false, error: 'Missing EmailJS configuration' };
        }

        await emailjs.send(config.serviceId, config.templateId, {
            to_email: toEmail,
            to_name: toName || 'Library Member',
            subject: subject,
            message: message,
            from_name: 'LibraryX',
            reply_to: 'noreply@libraryx.app',
        }, {
            publicKey: config.publicKey,
        });
        console.log(`📧 Email sent to ${toEmail}`);
        return { success: true };
    } catch (err) {
        console.warn('Email notification failed (non-blocking):', err);
        return { success: false, error: err?.text || err?.message || 'EmailJS send failed' };
    }
}

/**
 * Send test email. THROWS on error for UI feedback.
 */
export async function sendTestEmail(toEmail, toName) {
    if (!toEmail) {
        throw new Error('Recipient email is required');
    }
    const config = await getEmailConfig();

    return await emailjs.send(config.serviceId, config.templateId, {
        to_email: toEmail,
        to_name: toName || 'Library Member',
        subject: '✅ LibraryX Test Email',
        message: `Hello ${toName || 'there'},\n\nThis is a test email from LibraryX.\n\nIf you received this, your email notifications are working correctly! 🎉\n\n— LibraryX`,
        from_name: 'LibraryX',
        reply_to: 'noreply@libraryx.app',
    }, {
        publicKey: config.publicKey,
    });
}
