import React, { useRef, useEffect, useState, useCallback } from 'react';
import * as faceapi from '@vladmandic/face-api';
import { RefreshCw, Camera, ShieldCheck, AlertTriangle, Sparkles } from 'lucide-react';
import { averageDescriptors } from '../../utils/faceUtils';

const LOCAL_MODEL_URL = '/models';
const CDN_MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/model';

// Module-level promise so models load once across modal opens/closes
let modelLoadPromise = null;

async function verifyManifestReachable(baseUrl) {
    const res = await fetch(`${baseUrl}/ssd_mobilenetv1_model-weights_manifest.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const contentType = res.headers.get('content-type') || '';
    // Guard against SPA rewrite returning index.html
    if (contentType.includes('text/html')) {
        throw new Error('Model URL returned HTML instead of JSON manifest');
    }
    await res.json();
}

async function loadFaceModelsOnce() {
    if (!modelLoadPromise) {
        modelLoadPromise = (async () => {
            const loadFrom = async (url) => {
                await verifyManifestReachable(url);
                await Promise.all([
                    faceapi.nets.ssdMobilenetv1.loadFromUri(url),
                    faceapi.nets.faceLandmark68Net.loadFromUri(url),
                    faceapi.nets.faceRecognitionNet.loadFromUri(url),
                ]);
            };

            try {
                await loadFrom(LOCAL_MODEL_URL);
            } catch (localErr) {
                console.warn('Local /models load failed, falling back to CDN:', localErr);
                await loadFrom(CDN_MODEL_URL);
            }
        })().catch((err) => {
            modelLoadPromise = null;
            throw err;
        });
    }
    return modelLoadPromise;
}

/**
 * Evaluate brightness and sharpness of the detected face region on an offscreen canvas.
 */
function analyzeFaceQuality(video, box, evalCanvas) {
    const w = Math.max(48, Math.min(160, Math.round(box.width)));
    const h = Math.max(48, Math.min(160, Math.round(box.height)));
    evalCanvas.width = w;
    evalCanvas.height = h;
    const ctx = evalCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(
        video,
        Math.max(0, box.x),
        Math.max(0, box.y),
        Math.max(1, box.width),
        Math.max(1, box.height),
        0,
        0,
        w,
        h
    );

    const { data } = ctx.getImageData(0, 0, w, h);
    let sumLuma = 0;
    const gray = new Float32Array(w * h);
    for (let i = 0, p = 0; i < data.length; i += 4, p++) {
        const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        gray[p] = luma;
        sumLuma += luma;
    }
    const avgBrightness = sumLuma / (w * h);

    // Laplacian variance as sharpness indicator
    let lapSum = 0;
    let lapSqSum = 0;
    let count = 0;
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const idx = y * w + x;
            const lap =
                gray[idx - w] +
                gray[idx + w] +
                gray[idx - 1] +
                gray[idx + 1] -
                4 * gray[idx];
            lapSum += lap;
            lapSqSum += lap * lap;
            count++;
        }
    }
    const meanLap = count > 0 ? lapSum / count : 0;
    const sharpness = count > 0 ? lapSqSum / count - meanLap * meanLap : 0;

    return { avgBrightness, sharpness };
}

const FaceScanner = ({ onFaceDetected, isScanning, requiredFrames = 3 }) => {
    const videoRef = useRef(null);
    const canvasRef = useRef(null);
    const evalCanvasRef = useRef(null);
    const collectedDescriptorsRef = useRef([]);
    const completedRef = useRef(false);
    const onFaceDetectedRef = useRef(onFaceDetected);
    onFaceDetectedRef.current = onFaceDetected;

    const [modelsLoaded, setModelsLoaded] = useState(false);
    const [loadingModels, setLoadingModels] = useState(true);
    const [error, setError] = useState(null);
    const [devices, setDevices] = useState([]);
    const [selectedDeviceId, setSelectedDeviceId] = useState('');
    const [resolutionLabel, setResolutionLabel] = useState('');
    const [statusHint, setStatusHint] = useState('Position your face in the frame');
    const [qualityState, setQualityState] = useState('searching'); // 'searching' | 'warn' | 'locking' | 'locked'
    const [progressCount, setProgressCount] = useState(0);
    const [confidencePct, setConfidencePct] = useState(0);

    const initModels = useCallback(async () => {
        setLoadingModels(true);
        setError(null);
        try {
            await loadFaceModelsOnce();
            setModelsLoaded(true);
        } catch (err) {
            console.error('Error loading face models:', err);
            setError('Failed to load facial recognition models. Please check your internet connection and retry.');
        } finally {
            setLoadingModels(false);
        }
    }, []);

    useEffect(() => {
        initModels();
    }, [initModels]);

    // Reset capture state when scanning toggles on
    useEffect(() => {
        if (isScanning) {
            collectedDescriptorsRef.current = [];
            completedRef.current = false;
            setProgressCount(0);
            setConfidencePct(0);
            setQualityState('searching');
            setStatusHint('Look directly at the camera');
        }
    }, [isScanning]);

    // Start ultra-HD / adaptive video stream (supports up to 30MP sensors)
    useEffect(() => {
        let currentStream = null;
        let cancelled = false;

        const openCameraWithFallback = async () => {
            const deviceFilter = selectedDeviceId
                ? { deviceId: { exact: selectedDeviceId } }
                : { facingMode: 'user' };

            const tiers = [
                // Tier 1: Up to 30MP / 6K sensor capability
                {
                    video: {
                        ...deviceFilter,
                        width: { ideal: 6400, min: 1280 },
                        height: { ideal: 4800, min: 720 },
                        frameRate: { ideal: 30 },
                    },
                },
                // Tier 2: Full HD 1080p
                {
                    video: {
                        ...deviceFilter,
                        width: { ideal: 1920, min: 640 },
                        height: { ideal: 1080, min: 480 },
                    },
                },
                // Tier 3: Basic fallback
                {
                    video: selectedDeviceId ? { deviceId: { exact: selectedDeviceId } } : true,
                },
            ];

            for (const constraints of tiers) {
                try {
                    return await navigator.mediaDevices.getUserMedia(constraints);
                } catch (err) {
                    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
                        throw err;
                    }
                }
            }
            throw new Error('Unable to access any camera device.');
        };

        const startVideo = async () => {
            if (!isScanning) return;
            try {
                setError(null);
                const stream = await openCameraWithFallback();
                if (cancelled) {
                    stream.getTracks().forEach(t => t.stop());
                    return;
                }
                currentStream = stream;

                const mediaDevices = await navigator.mediaDevices.enumerateDevices();
                setDevices(mediaDevices.filter(d => d.kind === 'videoinput'));

                const track = stream.getVideoTracks()[0];
                if (track) {
                    const settings = track.getSettings();
                    if (settings.width && settings.height) {
                        const mp = ((settings.width * settings.height) / 1_000_000).toFixed(1);
                        const tier = settings.width >= 3840 ? '4K+ Ultra-HD' : settings.width >= 1920 ? '1080p FHD' : 'HD';
                        setResolutionLabel(`${settings.width}×${settings.height} (${mp}MP ${tier})`);
                    }
                    if (!selectedDeviceId && settings.deviceId) {
                        setSelectedDeviceId(settings.deviceId);
                    }
                }

                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                }
            } catch (err) {
                console.error('Error accessing webcam:', err);
                setError('Please allow camera access to scan your face.');
            }
        };

        if (modelsLoaded && isScanning) {
            startVideo();
        }

        return () => {
            cancelled = true;
            if (currentStream) {
                currentStream.getTracks().forEach(track => track.stop());
            }
        };
    }, [modelsLoaded, isScanning, selectedDeviceId]);

    const handleVideoPlay = useCallback(() => {
        if (!videoRef.current || !canvasRef.current || !isScanning) return;
        if (!evalCanvasRef.current) {
            evalCanvasRef.current = document.createElement('canvas');
        }

        let timerId = null;
        let stopped = false;

        const detectFace = async () => {
            if (stopped || completedRef.current) return;
            const video = videoRef.current;
            const canvas = canvasRef.current;
            if (!video || !canvas || video.paused || video.ended || !video.videoWidth) {
                if (!stopped) timerId = setTimeout(detectFace, 250);
                return;
            }

            try {
                const options = new faceapi.SsdMobilenetv1Options({ minConfidence: 0.7 });
                const detection = await faceapi
                    .detectSingleFace(video, options)
                    .withFaceLandmarks()
                    .withFaceDescriptor();

                if (stopped || completedRef.current) return;

                const displaySize = { width: video.videoWidth, height: video.videoHeight };
                faceapi.matchDimensions(canvas, displaySize);
                const ctx = canvas.getContext('2d');
                ctx.clearRect(0, 0, canvas.width, canvas.height);

                if (!detection) {
                    collectedDescriptorsRef.current = [];
                    setProgressCount(0);
                    setConfidencePct(0);
                    setQualityState('searching');
                    setStatusHint('No clear face detected — look straight at camera');
                } else {
                    const resized = faceapi.resizeResults(detection, displaySize);
                    const box = resized.detection.box;
                    const score = Math.round((detection.detection.score || 0) * 100);
                    setConfidencePct(score);

                    const faceWidthRatio = box.width / displaySize.width;
                    const centerX = (box.x + box.width / 2) / displaySize.width;
                    const centerY = (box.y + box.height / 2) / displaySize.height;
                    const { avgBrightness, sharpness } = analyzeFaceQuality(
                        video,
                        detection.detection.box,
                        evalCanvasRef.current
                    );

                    let rejectReason = null;
                    if (score < 72) {
                        rejectReason = 'Face unclear — look directly at camera';
                    } else if (faceWidthRatio < 0.14) {
                        rejectReason = 'Move closer to the camera';
                    } else if (centerX < 0.18 || centerX > 0.82 || centerY < 0.15 || centerY > 0.85) {
                        rejectReason = 'Center your face in the frame';
                    } else if (avgBrightness < 38) {
                        rejectReason = 'Too dark — improve lighting on your face';
                    } else if (avgBrightness > 238) {
                        rejectReason = 'Too bright / backlit — reduce glare';
                    } else if (sharpness < 18) {
                        rejectReason = 'Hold steady for a sharp capture';
                    }

                    // Draw crisp HUD bounding box
                    ctx.strokeStyle = rejectReason ? '#f59e0b' : '#10b981';
                    ctx.lineWidth = Math.max(2, Math.round(displaySize.width / 320));
                    ctx.strokeRect(box.x, box.y, box.width, box.height);
                    faceapi.draw.drawFaceLandmarks(canvas, resized);

                    if (rejectReason) {
                        setQualityState('warn');
                        setStatusHint(rejectReason);
                    } else {
                        collectedDescriptorsRef.current.push(Array.from(detection.descriptor));
                        const count = collectedDescriptorsRef.current.length;
                        setProgressCount(count);

                        if (count < requiredFrames) {
                            setQualityState('locking');
                            setStatusHint(`Clear face detected (${score}%) — hold steady ${count}/${requiredFrames}`);
                        } else {
                            completedRef.current = true;
                            setQualityState('locked');
                            setStatusHint(`Face verified (${score}% clarity)`);
                            const averaged = averageDescriptors(collectedDescriptorsRef.current);
                            if (averaged && onFaceDetectedRef.current) {
                                onFaceDetectedRef.current(averaged);
                            }
                            return;
                        }
                    }
                }
            } catch (err) {
                console.warn('Frame detection error:', err);
            }

            if (!stopped && !completedRef.current) {
                timerId = setTimeout(detectFace, 280);
            }
        };

        timerId = setTimeout(detectFace, 200);
        return () => {
            stopped = true;
            if (timerId) clearTimeout(timerId);
        };
    }, [isScanning, requiredFrames]);

    if (error) {
        return (
            <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-4 rounded-xl text-sm space-y-3">
                <div className="flex items-center justify-center gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                    <span>{error}</span>
                </div>
                <button
                    type="button"
                    onClick={initModels}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-xs font-medium transition-colors"
                >
                    <RefreshCw className="w-3.5 h-3.5" /> Retry
                </button>
            </div>
        );
    }

    if (loadingModels || !modelsLoaded) {
        return (
            <div className="text-gray-400 text-center p-6 min-h-[200px] flex flex-col items-center justify-center gap-2">
                <Sparkles className="w-6 h-6 text-violet-400 animate-pulse" />
                <p className="text-sm font-medium">Loading AI facial recognition models...</p>
                <p className="text-xs text-gray-500">First load may take a few seconds</p>
            </div>
        );
    }

    const badgeColor =
        qualityState === 'locked'
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
            : qualityState === 'locking'
            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30'
            : qualityState === 'warn'
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
            : 'bg-gray-900/70 text-gray-200 border-white/10';

    return (
        <div className="flex flex-col gap-2 w-full max-w-md mx-auto">
            {devices.length > 1 && (
                <div className="flex items-center gap-2">
                    <Camera className="w-4 h-4 text-violet-400 flex-shrink-0" />
                    <select
                        value={selectedDeviceId}
                        onChange={(e) => setSelectedDeviceId(e.target.value)}
                        className="w-full text-xs rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-800 dark:text-gray-200 py-1.5 px-2.5 focus:outline-none focus:ring-2 focus:ring-violet-500"
                    >
                        {devices.map((device, index) => (
                            <option key={device.deviceId} value={device.deviceId}>
                                {device.label || `Camera ${index + 1}`}
                            </option>
                        ))}
                    </select>
                </div>
            )}

            <div className="relative w-full aspect-video bg-gray-950 rounded-xl overflow-hidden flex items-center justify-center border border-white/10">
                {!isScanning ? (
                    <p className="text-white text-sm z-10">Camera Paused</p>
                ) : (
                    <>
                        <video
                            ref={videoRef}
                            onPlay={handleVideoPlay}
                            autoPlay
                            muted
                            playsInline
                            className="absolute top-0 left-0 w-full h-full object-cover"
                        />
                        <canvas
                            ref={canvasRef}
                            className="absolute top-0 left-0 w-full h-full object-cover z-10 pointer-events-none"
                        />

                        {/* Resolution & Confidence HUD */}
                        <div className="absolute top-2 left-2 right-2 z-20 flex items-center justify-between gap-2 pointer-events-none">
                            {resolutionLabel && (
                                <span className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-sm text-[10px] font-mono text-gray-200 border border-white/10">
                                    {resolutionLabel}
                                </span>
                            )}
                            {confidencePct > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-sm text-[10px] font-mono text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                                    <ShieldCheck className="w-3 h-3" /> {confidencePct}%
                                </span>
                            )}
                        </div>

                        {/* Status & Multi-Frame Progress */}
                        <div className="absolute bottom-2 left-2 right-2 z-20 flex flex-col items-center gap-1.5 pointer-events-none">
                            <span className={`px-3 py-1 rounded-full text-xs font-medium backdrop-blur-md border ${badgeColor}`}>
                                {statusHint}
                            </span>
                            {progressCount > 0 && (
                                <div className="w-32 h-1 bg-white/20 rounded-full overflow-hidden">
                                    <div
                                        className="h-full bg-emerald-400 transition-all duration-200"
                                        style={{ width: `${Math.min(100, (progressCount / requiredFrames) * 100)}%` }}
                                    />
                                </div>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

export default FaceScanner;
