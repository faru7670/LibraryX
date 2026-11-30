import admin from 'firebase-admin';

function getAdminDb() {
    if (!admin.apps.length) {
        const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
        if (!raw) {
            throw new Error(
                'FIREBASE_SERVICE_ACCOUNT environment variable is not set. Add your Firebase service account JSON in Vercel Environment Variables.'
            );
        }
        const serviceAccount = JSON.parse(raw);
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
        });
    }
    return admin.firestore();
}

// Use REST API for EmailJS
async function sendEmailREST(config, toEmail, toName, subject, message) {
    if (!config || !toEmail) return false;

    try {
        const payload = {
            service_id: config.serviceId,
            template_id: config.templateId,
            user_id: config.publicKey,
            template_params: {
                to_email: toEmail,
                to_name: toName || 'Library Member',
                subject: subject,
                message: message,
                from_name: 'LibraryX',
                reply_to: 'noreply@libraryx.app',
            },
        };

        const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });

        if (res.ok) {
            console.log(`Cron email sent to ${toEmail}`);
            return true;
        } else {
            console.warn(`EmailJS error for ${toEmail}:`, await res.text());
            return false;
        }
    } catch (err) {
        console.error('Email API failed:', err);
        return false;
    }
}

export default async function handler(req, res) {
    // Optional Vercel Cron authorization guard
    if (process.env.CRON_SECRET) {
        const authHeader = req.headers.authorization;
        if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
            return res.status(401).json({ success: false, error: 'Unauthorized' });
        }
    }

    try {
        console.log('Starting daily cron job...');
        const db = getAdminDb();

        const settingsDoc = await db.doc('settings/app').get();
        const settings = settingsDoc.exists ? settingsDoc.data() : {};

        const emailConfig = {
            serviceId: settings.emailjsServiceId || 'service_s9wogqc',
            templateId: settings.emailjsTemplateId || 'template_4jjct3n',
            publicKey: settings.emailjsPublicKey || '_B8LRrfbNPBXmrkSY',
        };

        // Get active issues
        const issueSnap = await db.collection('issuedBooks').where('status', '==', 'issued').get();

        const now = new Date();
        const todayUtcMs = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

        let emailsSent = 0;

        for (const issueDoc of issueSnap.docs) {
            const issue = issueDoc.data();
            if (!issue.userEmail || !issue.dueDate) continue;

            const dueParsed = new Date(issue.dueDate);
            if (isNaN(dueParsed.getTime())) continue;
            const dueUtcMs = Date.UTC(dueParsed.getUTCFullYear(), dueParsed.getUTCMonth(), dueParsed.getUTCDate());

            // Compare UTC calendar days cleanly
            const daysDiff = Math.round((dueUtcMs - todayUtcMs) / (1000 * 60 * 60 * 24));

            if (daysDiff === 1) {
                const subject = `⏰ Reminder: "${issue.bookTitle}" is due tomorrow!`;
                const message = `Hello ${issue.userName},\n\nJust a friendly reminder that your book "${issue.bookTitle}" is due Tomorrow (${issue.dueDate}).\n\nPlease return it to the library on time to avoid fine charges.\n\n— LibraryX`;
                if (await sendEmailREST(emailConfig, issue.userEmail, issue.userName, subject, message)) {
                    emailsSent++;
                }
            } else if (daysDiff < 0) {
                const daysOverdue = Math.abs(daysDiff);
                const subject = `⚠️ URGENT: "${issue.bookTitle}" is OVERDUE by ${daysOverdue} day(s)`;
                const message = `Hello ${issue.userName},\n\nThis is an automated reminder that your borrowed book "${issue.bookTitle}" was due on ${issue.dueDate} and is now ${daysOverdue} day(s) overdue.\n\nPlease return it immediately to stop additional fine accumulation.\n\n— LibraryX`;
                if (await sendEmailREST(emailConfig, issue.userEmail, issue.userName, subject, message)) {
                    emailsSent++;
                }
            }
        }

        res.status(200).json({ success: true, processedCount: issueSnap.docs.length, emailsSent });
    } catch (err) {
        console.error('Cron failed:', err);
        res.status(500).json({ success: false, error: err.message });
    }
}
