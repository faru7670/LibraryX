// Reservation Service — Real Firestore reservation queue
import { db } from '../firebase';
import {
    collection, doc, addDoc, getDocs, updateDoc,
    query, where, orderBy, serverTimestamp, Timestamp
} from 'firebase/firestore';
import { logActivity } from './activityService';
import { createNotification } from './notificationService';
import { sendNotificationEmail } from './emailService';

const RES_COL = 'reservations';

// Reserve a book (goes into queue)
export async function reserveBook(bookId, bookTitle, user) {
    // Check existing queue for this book
    const q = query(
        collection(db, RES_COL),
        where('bookId', '==', bookId),
        where('status', '==', 'waiting')
    );
    const existing = await getDocs(q);

    // Check if user already reserved this book
    const alreadyReserved = existing.docs.find(d => d.data().userId === user.uid);
    if (alreadyReserved) throw new Error('You already reserved this book');

    const position = existing.size + 1;

    const resDoc = await addDoc(collection(db, RES_COL), {
        bookId,
        bookTitle,
        userId: user.uid,
        userName: user.name || user.displayName || user.email,
        reservedAt: new Date().toISOString(),
        position,
        status: 'waiting',
        createdAt: serverTimestamp(),
    });

    await createNotification(
        user.uid,
        'reservation',
        `You are #${position} in queue for "${bookTitle}".`
    );

    if (user.email) {
        sendNotificationEmail(
            user.email,
            user.name || user.displayName || user.email,
            `🔖 Book Reserved: ${bookTitle}`,
            `Hello ${user.name || user.displayName || 'Reader'},\n\nYour reservation for "${bookTitle}" is confirmed.\n\nQueue Position: #${position}\n\nWe will notify you when a copy becomes available.\n\n— LibraryX`
        );
    }

    await logActivity(user.uid, user.name || user.displayName || user.email, 'reservation_placed', `Reserved "${bookTitle}" (position #${position})`);

    return { id: resDoc.id, position };
}

// Get reservations (filtered by role)
export async function getReservations(userRole, userId) {
    const ref = collection(db, RES_COL);
    let q;

    if (userRole === 'student' || userRole === 'faculty') {
        q = query(ref, where('userId', '==', userId));
    } else {
        q = query(ref, orderBy('createdAt', 'desc'));
    }

    const snapshot = await getDocs(q);
    const reservations = snapshot.docs.map(d => {
        const data = d.data();
        return {
            id: d.id,
            ...data,
            createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : data.createdAt,
        };
    });

    if (userRole === 'student' || userRole === 'faculty') {
        reservations.sort((a, b) => {
            const dateA = new Date(a.createdAt || 0);
            const dateB = new Date(b.createdAt || 0);
            return dateB - dateA;
        });
    }

    return reservations;
}

// Cancel a reservation
export async function cancelReservation(resId, user) {
    await updateDoc(doc(db, RES_COL, resId), { status: 'cancelled' });
    await logActivity(user.uid, user.name || user.displayName || user.email, 'reservation_cancelled', `Cancelled reservation ${resId}`);
}
