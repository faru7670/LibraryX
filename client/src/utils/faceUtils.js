// Face recognition descriptor utilities (128-d embeddings from @vladmandic/face-api)

/**
 * Safely parse a stored descriptor (Array, Float32Array, or JSON string).
 */
export function normalizeDescriptorInput(desc) {
    if (!desc) return null;
    if (typeof desc === 'string') {
        try {
            desc = JSON.parse(desc);
        } catch {
            return null;
        }
    }
    if (!Array.isArray(desc) && !(desc instanceof Float32Array)) {
        return null;
    }
    if (desc.length !== 128) return null;
    return Array.from(desc, Number);
}

/**
 * L2-normalize a 128-d descriptor vector for consistent distance comparison.
 */
export function l2Normalize(vec) {
    let norm = 0;
    for (let i = 0; i < vec.length; i++) {
        norm += vec[i] * vec[i];
    }
    norm = Math.sqrt(norm);
    if (!norm || !Number.isFinite(norm)) return vec;
    return vec.map(v => v / norm);
}

/**
 * Average multiple 128-d face descriptors into one high-precision embedding.
 */
export function averageDescriptors(descriptors) {
    if (!descriptors || descriptors.length === 0) return null;
    const len = descriptors[0].length;
    const avg = new Array(len).fill(0);
    for (const d of descriptors) {
        for (let i = 0; i < len; i++) {
            avg[i] += d[i];
        }
    }
    for (let i = 0; i < len; i++) {
        avg[i] /= descriptors.length;
    }
    return avg;
}

/**
 * Calculates the Euclidean distance between two face descriptors.
 * face-api.js descriptors are 128-length vectors.
 */
export function euclideanDistance(desc1, desc2) {
    const a = normalizeDescriptorInput(desc1);
    const b = normalizeDescriptorInput(desc2);
    if (!a || !b || a.length !== b.length) {
        return Infinity;
    }
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
        const diff = a[i] - b[i];
        sum += diff * diff;
    }
    return Math.sqrt(sum);
}

/**
 * Convert Euclidean distance into a human-readable match confidence percentage (0-100%).
 */
export function distanceToConfidence(distance) {
    if (!Number.isFinite(distance)) return 0;
    return Math.max(0, Math.min(100, Math.round((1 - distance / 0.65) * 100)));
}

/**
 * Finds the best matched user given a descriptor and a list of users.
 * Default threshold 0.48 balances strictness and real-world lighting variance.
 */
export function findBestMatch(users, targetDescriptor, maxDistance = 0.48) {
    const target = normalizeDescriptorInput(targetDescriptor);
    if (!target) return null;

    let bestMatch = null;
    let smallestDistance = Infinity;

    for (const user of users) {
        if (!user.faceDescriptor) continue;

        const distance = euclideanDistance(user.faceDescriptor, target);
        if (distance < smallestDistance) {
            smallestDistance = distance;
            bestMatch = user;
        }
    }

    if (bestMatch && smallestDistance < maxDistance) {
        return {
            user: bestMatch,
            distance: smallestDistance,
            confidence: distanceToConfidence(smallestDistance),
        };
    }
    return null;
}
