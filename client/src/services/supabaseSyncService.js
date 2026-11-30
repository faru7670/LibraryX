// Zero-loss Firebase -> Supabase Sync Service
import { db } from '../firebase';
import { collection, getDocs } from 'firebase/firestore';
import { getSupabaseClient } from '../supabase';

function toIsoString(val) {
    if (!val) return null;
    if (typeof val?.toDate === 'function') return val.toDate().toISOString();
    if (val instanceof Date) return val.toISOString();
    if (typeof val === 'string') return val;
    return null;
}

function parseJsonSafe(val) {
    if (!val) return null;
    if (typeof val === 'string') {
        try {
            return JSON.parse(val);
        } catch {
            return null;
        }
    }
    return val;
}

export async function testSupabaseConnection(url, anonKey) {
    const supabase = getSupabaseClient(url, anonKey);
    if (!supabase) {
        throw new Error('Please provide both Supabase URL and Anon Key.');
    }
    const { error } = await supabase.from('books').select('id').limit(1);
    if (error) {
        throw new Error(error.message || 'Failed to query Supabase.');
    }
    return { ok: true };
}

async function upsertInChunks(supabase, table, rows, chunkSize = 100) {
    if (!rows.length) return 0;
    for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const { error } = await supabase.from(table).upsert(chunk, { onConflict: 'id' });
        if (error) {
            throw new Error(`Supabase sync failed on "${table}": ${error.message}`);
        }
    }
    return rows.length;
}

/**
 * Mirrors all existing Firestore data into Supabase PostgreSQL without modifying or deleting Firestore data.
 */
export async function syncAllFirebaseToSupabase(url, anonKey, onProgress) {
    const supabase = getSupabaseClient(url, anonKey);
    if (!supabase) {
        throw new Error('Supabase URL and Anon Key are required.');
    }

    const summary = {};

    // 1. Users
    onProgress?.('Syncing users...');
    const usersSnap = await getDocs(collection(db, 'users'));
    const userRows = usersSnap.docs.map(d => {
        const u = d.data();
        return {
            id: d.id,
            name: u.name || 'User',
            email: u.email || null,
            role: u.role || 'student',
            department: u.department || 'General',
            profile_image: u.profileImage || null,
            face_descriptor: parseJsonSafe(u.faceDescriptor),
            created_at: toIsoString(u.createdAt) || new Date().toISOString(),
        };
    });
    summary.users = await upsertInChunks(supabase, 'users', userRows);

    // 2. Books
    onProgress?.('Syncing books...');
    const booksSnap = await getDocs(collection(db, 'books'));
    const bookRows = booksSnap.docs.map(d => {
        const b = d.data();
        return {
            id: d.id,
            title: b.title || 'Untitled',
            author: b.author || null,
            isbn: b.isbn || null,
            category: b.category || 'General',
            total_copies: Number(b.totalCopies ?? 1),
            available_copies: Number(b.availableCopies ?? 0),
            shelf_location: b.shelfLocation || null,
            description: b.description || null,
            cover_url: b.coverUrl || null,
            copies: Array.isArray(b.copies) ? b.copies : [],
            created_at: toIsoString(b.createdAt) || new Date().toISOString(),
        };
    });
    summary.books = await upsertInChunks(supabase, 'books', bookRows);

    // 3. Issued Books
    onProgress?.('Syncing issued books...');
    const issuesSnap = await getDocs(collection(db, 'issuedBooks'));
    const validUserIds = new Set(userRows.map(u => u.id));
    const validBookIds = new Set(bookRows.map(b => b.id));
    const issueRows = issuesSnap.docs.map(d => {
        const i = d.data();
        return {
            id: d.id,
            book_id: validBookIds.has(i.bookId) ? i.bookId : null,
            copy_id: i.copyId || null,
            book_title: i.bookTitle || null,
            user_id: validUserIds.has(i.userId) ? i.userId : null,
            user_name: i.userName || null,
            user_email: i.userEmail || null,
            issue_date: i.issueDate || null,
            due_date: i.dueDate || null,
            return_date: i.returnDate || null,
            fine_amount: Number(i.fineAmount ?? 0),
            fine_status: i.fineStatus || 'none',
            status: i.status || 'issued',
            created_at: toIsoString(i.createdAt) || new Date().toISOString(),
        };
    });
    summary.issuedBooks = await upsertInChunks(supabase, 'issued_books', issueRows);

    // 4. Reservations
    onProgress?.('Syncing reservations...');
    const resSnap = await getDocs(collection(db, 'reservations'));
    const resRows = resSnap.docs
        .filter(d => {
            const r = d.data();
            return validBookIds.has(r.bookId) && validUserIds.has(r.userId);
        })
        .map(d => {
            const r = d.data();
            return {
                id: d.id,
                book_id: r.bookId,
                book_title: r.bookTitle || null,
                user_id: r.userId,
                user_name: r.userName || null,
                reserved_at: r.reservedAt || null,
                position: Number(r.position ?? 1),
                status: r.status || 'waiting',
                created_at: toIsoString(r.createdAt) || new Date().toISOString(),
            };
        });
    summary.reservations = await upsertInChunks(supabase, 'reservations', resRows);

    // 5. Notifications
    onProgress?.('Syncing notifications...');
    const notifSnap = await getDocs(collection(db, 'notifications'));
    const notifRows = notifSnap.docs
        .filter(d => validUserIds.has(d.data().userId))
        .map(d => {
            const n = d.data();
            return {
                id: d.id,
                user_id: n.userId,
                type: n.type || 'info',
                message: n.message || '',
                read: Boolean(n.read),
                created_at: toIsoString(n.createdAt) || new Date().toISOString(),
            };
        });
    summary.notifications = await upsertInChunks(supabase, 'notifications', notifRows);

    // 6. Activity Logs
    onProgress?.('Syncing activity logs...');
    const logsSnap = await getDocs(collection(db, 'activityLogs'));
    const logRows = logsSnap.docs.map(d => {
        const l = d.data();
        return {
            id: d.id,
            user_id: l.userId || null,
            user_name: l.userName || null,
            action: l.action || null,
            details: l.details || null,
            created_at: toIsoString(l.createdAt) || new Date().toISOString(),
        };
    });
    summary.activityLogs = await upsertInChunks(supabase, 'activity_logs', logRows);

    // 7. Settings
    onProgress?.('Syncing settings...');
    const settingsSnap = await getDocs(collection(db, 'settings'));
    const settingsRows = settingsSnap.docs.map(d => {
        const s = d.data();
        return {
            id: d.id,
            default_due_days: Number(s.defaultDueDays ?? 14),
            fine_per_day: Number(s.finePerDay ?? 5),
            lost_book_fine: Number(s.lostBookFine ?? 500),
            updated_at: new Date().toISOString(),
        };
    });
    summary.settings = await upsertInChunks(supabase, 'app_settings', settingsRows);

    onProgress?.('Sync complete!');
    return summary;
}
