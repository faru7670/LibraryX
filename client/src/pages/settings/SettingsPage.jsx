import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { getGravatarUrl } from '../../utils/gravatar';
import { getAppSettings, saveAppSettings } from '../../services/settingsService';
import { sendTestEmail } from '../../services/emailService';
import { getEnvSupabaseConfig } from '../../supabase';
import { testSupabaseConnection, syncAllFirebaseToSupabase } from '../../services/supabaseSyncService';
import FaceScanner from '../../components/scanner/FaceScanner';
import { User, Moon, Sun, Save, CheckCircle, Loader2, Calendar, Send, Sparkles, Zap, Palette, Camera, ImagePlus, X, ShieldAlert, Database, RefreshCw } from 'lucide-react';

// Compress profile image
function compressImage(file, maxWidth = 200, quality = 0.8) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const ratio = Math.min(maxWidth / img.width, maxWidth / img.height, 1);
                canvas.width = img.width * ratio;
                canvas.height = img.height * ratio;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', quality));
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

export default function SettingsPage() {
    const { user, updateUserProfile } = useAuth();
    const { darkMode, toggleTheme, accent, setAccent, ACCENT_COLORS } = useTheme();
    const [name, setName] = useState(user?.name || '');
    const [department, setDepartment] = useState(user?.department || '');
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [savingLib, setSavingLib] = useState(false);
    const [savedLib, setSavedLib] = useState(false);
    const [testingEmail, setTestingEmail] = useState(false);
    const [emailTestResult, setEmailTestResult] = useState(null);
    const [testingSupabase, setTestingSupabase] = useState(false);
    const [syncingSupabase, setSyncingSupabase] = useState(false);
    const [supabaseStatus, setSupabaseStatus] = useState(null);
    const [profileImage, setProfileImage] = useState(user?.profileImage || null);
    const [faceDescriptor, setFaceDescriptor] = useState(user?.faceDescriptor || null);
    const [isScanningFace, setIsScanningFace] = useState(false);
    const fileInputRef = useRef(null);

    // Admin/Librarian settings
    const isAdmin = user?.role === 'admin' || user?.role === 'librarian';
    const [appSettings, setAppSettings] = useState({
        defaultDueDays: 14,
        finePerDay: 5,
        lostBookFine: 500,
        emailjsServiceId: '',
        emailjsTemplateId: '',
        emailjsPublicKey: '',
        supabaseUrl: getEnvSupabaseConfig().url,
        supabaseAnonKey: getEnvSupabaseConfig().anonKey,
    });

    useEffect(() => {
        if (isAdmin) {
            getAppSettings().then((loaded) => {
                const envCfg = getEnvSupabaseConfig();
                setAppSettings({
                    ...loaded,
                    supabaseUrl: loaded.supabaseUrl || envCfg.url || '',
                    supabaseAnonKey: loaded.supabaseAnonKey || envCfg.anonKey || '',
                });
            }).catch(console.error);
        }
    }, [isAdmin]);

    const handleImageSelect = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const compressed = await compressImage(file);
        setProfileImage(compressed);
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            await updateUserProfile({ name, department, profileImage, faceDescriptor });
            setSaved(true);
            setTimeout(() => setSaved(false), 2000);
        } catch (err) {
            console.error('Failed to save:', err);
        }
        setSaving(false);
    };

    const handleSaveLibSettings = async () => {
        setSavingLib(true);
        try {
            await saveAppSettings(appSettings);
            setSavedLib(true);
            setTimeout(() => setSavedLib(false), 2000);
        } catch (err) {
            console.error('Failed to save library settings:', err);
        }
        setSavingLib(false);
    };

    const displayImage = profileImage || getGravatarUrl(user?.email, 128);

    return (
        <div className="page-enter space-y-6 max-w-3xl">
            <div>
                <h1 className="text-2xl md:text-3xl font-bold font-display text-gray-900 dark:text-white">Settings ⚙️</h1>
                <p className="text-gray-500 dark:text-gray-400 mt-1">Manage your profile and preferences</p>
            </div>

            {saved && (
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/30 text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                    <CheckCircle className="w-5 h-5" /> Profile saved!
                </div>
            )}

            {/* Profile with Photo Upload */}
            <div className="glass-card p-6">
                <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-4 flex items-center gap-2">
                    <User className="w-5 h-5 text-primary-500" /> Profile
                </h3>
                <div className="flex items-center gap-5 mb-6">
                    <div className="relative group">
                        <img
                            src={displayImage}
                            alt={user?.name}
                            className="w-20 h-20 rounded-2xl ring-4 ring-white/10 shadow-xl object-cover"
                        />
                        <button
                            onClick={() => fileInputRef.current?.click()}
                            className="absolute inset-0 rounded-2xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center"
                        >
                            <Camera className="w-6 h-6 text-white" />
                        </button>
                        <input ref={fileInputRef} type="file" accept="image/*" onChange={handleImageSelect} className="hidden" />
                        {profileImage && (
                            <button
                                onClick={() => setProfileImage(null)}
                                className="absolute -top-2 -right-2 p-1 rounded-full bg-red-500 text-white shadow-lg hover:bg-red-600 transition-colors"
                            >
                                <X className="w-3 h-3" />
                            </button>
                        )}
                    </div>
                    <div>
                        <h4 className="font-semibold text-gray-800 dark:text-white text-lg">{user?.name}</h4>
                        <p className="text-sm text-gray-500">{user?.email}</p>
                        <span className="badge badge-info mt-1 capitalize">{user?.role}</span>
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">Name</label>
                        <input type="text" value={name} onChange={e => setName(e.target.value)} className="input-glass w-full" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">Department</label>
                        <input type="text" value={department} onChange={e => setDepartment(e.target.value)} className="input-glass w-full" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">Email</label>
                        <input type="email" value={user?.email || ''} className="input-glass w-full" readOnly />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">Role</label>
                        <input type="text" value={user?.role || ''} className="input-glass w-full capitalize" readOnly />
                    </div>
                </div>

                {/* Face ID Registration for Legacy Users */}
                {user?.role === 'student' && (
                    <div className="mt-6 pt-6 border-t border-gray-100 dark:border-gray-800">
                        <h4 className="text-sm font-semibold text-gray-800 dark:text-white mb-2 flex items-center gap-2">
                            <ShieldAlert className="w-4 h-4 text-violet-500" /> Library Face Identity
                        </h4>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                            Your face is used to securely check out and return books.
                        </p>

                        {faceDescriptor && !isScanningFace ? (
                            <div className="p-4 bg-emerald-50 dark:bg-emerald-900/10 border border-emerald-200 dark:border-emerald-800/30 rounded-xl flex items-center justify-between">
                                <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                                    <CheckCircle className="w-5 h-5" />
                                    <span className="text-sm font-medium">Face ID Enrolled</span>
                                </div>
                                <button onClick={() => setIsScanningFace(true)} className="text-xs text-emerald-600 dark:text-emerald-500 underline hover:text-emerald-500">
                                    Retake Scan
                                </button>
                            </div>
                        ) : !isScanningFace ? (
                            <div className="p-4 bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/30 rounded-xl">
                                <p className="text-sm text-amber-800 dark:text-amber-400 font-medium mb-2">Face ID Missing</p>
                                <p className="text-xs text-amber-700 dark:text-amber-500 mb-3 opacity-80">You will not be able to borrow books until you register your face.</p>
                                <button onClick={() => setIsScanningFace(true)} className="btn-primary text-xs py-2 px-4 flex items-center gap-2">
                                    <Camera className="w-4 h-4" /> Register Face ID
                                </button>
                            </div>
                        ) : (
                            <div className="space-y-3">
                                <FaceScanner isScanning={true} requiredFrames={4} onFaceDetected={(descriptor) => {
                                    setFaceDescriptor(descriptor);
                                    setIsScanningFace(false);
                                }} />
                                <button onClick={() => setIsScanningFace(false)} className="w-full text-xs text-gray-500 hover:text-gray-700 dark:hover:text-gray-300">
                                    Cancel Scan
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Appearance — Theme + Color */}
            <div className="glass-card p-6">
                <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-4 flex items-center gap-2">
                    <Palette className="w-5 h-5 text-violet-500" /> Appearance
                </h3>

                {/* Dark Mode Toggle */}
                <div className="flex items-center justify-between mb-5">
                    <div className="flex items-center gap-3">
                        {darkMode ? <Moon className="w-5 h-5 text-violet-400" /> : <Sun className="w-5 h-5 text-amber-500" />}
                        <div>
                            <p className="text-sm font-medium text-gray-800 dark:text-gray-200">Dark Mode</p>
                            <p className="text-xs text-gray-500">Toggle light/dark theme</p>
                        </div>
                    </div>
                    <button onClick={toggleTheme} className={`relative w-12 h-6 rounded-full transition-colors ${darkMode ? 'bg-violet-500' : 'bg-gray-300'}`}>
                        <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-md transition-transform ${darkMode ? 'translate-x-6' : ''}`} />
                    </button>
                </div>

                {/* Color Theme Picker */}
                <div>
                    <p className="text-sm font-medium text-gray-800 dark:text-gray-200 mb-2">Accent Color</p>
                    <div className="flex gap-3">
                        {ACCENT_COLORS.map(c => (
                            <button
                                key={c.key}
                                onClick={() => setAccent(c.key)}
                                className={`w-10 h-10 rounded-xl transition-all duration-300 flex items-center justify-center ${accent === c.key ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-gray-900 scale-110' : 'hover:scale-105'}`}
                                style={{ backgroundColor: c.color, boxShadow: accent === c.key ? `0 4px 15px ${c.color}50` : `0 2px 8px ${c.color}30` }}
                                title={c.name}
                            >
                                {accent === c.key && <CheckCircle className="w-5 h-5 text-white drop-shadow-lg" />}
                            </button>
                        ))}
                    </div>
                    <p className="text-[11px] text-gray-400 mt-2">Changes the accent color across the app</p>
                </div>
            </div>

            <button onClick={handleSave} disabled={saving} className="btn-primary flex items-center gap-2">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Profile
            </button>

            {/* Admin/Librarian Library Settings */}
            {isAdmin && (
                <>
                    <div className="pt-4 border-t border-gray-200/30 dark:border-gray-700/30">
                        <h2 className="text-xl font-bold font-display text-gray-900 dark:text-white flex items-center gap-2">
                            <Sparkles className="w-5 h-5 text-amber-500" /> Library Settings
                        </h2>
                        <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">Configure system-wide library settings</p>
                    </div>

                    {savedLib && (
                        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800/30 text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                            <CheckCircle className="w-5 h-5" /> Library settings saved!
                        </div>
                    )}

                    {/* Due Date & Fine Settings */}
                    <div className="glass-card p-6">
                        <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-4 flex items-center gap-2">
                            <Calendar className="w-5 h-5 text-violet-500" /> Issue & Fine Configuration
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">Default Due Period (days)</label>
                                <input type="number" min="1" max="365" value={appSettings.defaultDueDays} onChange={e => setAppSettings(p => ({ ...p, defaultDueDays: parseInt(e.target.value) || 14 }))} className="input-glass w-full" />
                                <p className="text-[11px] text-gray-400 mt-1">Books issued for this many days</p>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">Fine Per Day (₹)</label>
                                <input type="number" min="0" value={appSettings.finePerDay} onChange={e => setAppSettings(p => ({ ...p, finePerDay: parseInt(e.target.value) || 5 }))} className="input-glass w-full" />
                                <p className="text-[11px] text-gray-400 mt-1">Charged per day for overdue</p>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">Lost Book Fine (₹)</label>
                                <input type="number" min="0" value={appSettings.lostBookFine || 500} onChange={e => setAppSettings(p => ({ ...p, lostBookFine: parseInt(e.target.value) || 500 }))} className="input-glass w-full" />
                                <p className="text-[11px] text-gray-400 mt-1">Penalty when book is reported lost</p>
                            </div>
                        </div>
                    </div>

                    {/* Email Notification Settings */}
                    <div className="glass-card p-6">
                        <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-2 flex items-center gap-2">
                            <Send className="w-5 h-5 text-cyan-500" /> Email Notifications (EmailJS)
                        </h3>
                        <p className="text-xs text-gray-400 mb-4">
                            Emails are sent automatically on book issue/return/lost. Change keys below to use a different EmailJS account.
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
                            <div>
                                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Service ID</label>
                                <input type="text" value={appSettings.emailjsServiceId} onChange={e => setAppSettings(p => ({ ...p, emailjsServiceId: e.target.value }))} className="input-glass w-full text-xs" placeholder="service_..." />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Template ID</label>
                                <input type="text" value={appSettings.emailjsTemplateId} onChange={e => setAppSettings(p => ({ ...p, emailjsTemplateId: e.target.value }))} className="input-glass w-full text-xs" placeholder="template_..." />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Public Key</label>
                                <input type="text" value={appSettings.emailjsPublicKey} onChange={e => setAppSettings(p => ({ ...p, emailjsPublicKey: e.target.value }))} className="input-glass w-full text-xs" placeholder="user_..." />
                            </div>
                        </div>

                        {/* Test Email */}
                        <div className="flex items-center gap-3">
                            <button
                                onClick={async () => {
                                    setTestingEmail(true);
                                    setEmailTestResult(null);
                                    try {
                                        await sendTestEmail(user?.email, user?.name);
                                        setEmailTestResult({ type: 'success', text: `✅ Test email sent to ${user?.email}!` });
                                    } catch (err) {
                                        setEmailTestResult({ type: 'error', text: `❌ Failed: ${err?.text || err?.message || 'Unknown error'}` });
                                    }
                                    setTestingEmail(false);
                                }}
                                disabled={testingEmail}
                                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500/20 border border-cyan-500/20 text-sm font-medium transition-colors disabled:opacity-50"
                            >
                                {testingEmail ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                                Send Test Email
                            </button>
                            {emailTestResult && (
                                <p className={`text-sm ${emailTestResult.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                                    {emailTestResult.text}
                                </p>
                            )}
                        </div>
                    </div>

                    {/* Supabase Sync & Backup */}
                    <div className="glass-card p-6">
                        <h3 className="text-lg font-semibold text-gray-800 dark:text-white mb-2 flex items-center gap-2">
                            <Database className="w-5 h-5 text-emerald-500" /> Supabase Database Sync (Zero Data Loss)
                        </h3>
                        <p className="text-xs text-gray-400 mb-4">
                            Mirror all Firebase Firestore data (users, books, issues, reservations, logs) into Supabase PostgreSQL. Run <code className="text-emerald-400">supabase/schema.sql</code> in your Supabase SQL Editor first.
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
                            <div>
                                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Supabase Project URL</label>
                                <input
                                    type="text"
                                    value={appSettings.supabaseUrl || ''}
                                    onChange={e => setAppSettings(p => ({ ...p, supabaseUrl: e.target.value }))}
                                    className="input-glass w-full text-xs"
                                    placeholder="https://xxxxx.supabase.co"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">Supabase Anon / Publishable Key</label>
                                <input
                                    type="password"
                                    value={appSettings.supabaseAnonKey || ''}
                                    onChange={e => setAppSettings(p => ({ ...p, supabaseAnonKey: e.target.value }))}
                                    className="input-glass w-full text-xs"
                                    placeholder="eyJhbGciOi..."
                                />
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            <button
                                onClick={async () => {
                                    setTestingSupabase(true);
                                    setSupabaseStatus(null);
                                    try {
                                        await testSupabaseConnection(appSettings.supabaseUrl, appSettings.supabaseAnonKey);
                                        setSupabaseStatus({ type: 'success', text: '✅ Connected to Supabase successfully!' });
                                    } catch (err) {
                                        setSupabaseStatus({ type: 'error', text: `❌ ${err.message}` });
                                    }
                                    setTestingSupabase(false);
                                }}
                                disabled={testingSupabase || syncingSupabase}
                                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 border border-emerald-500/20 text-sm font-medium transition-colors disabled:opacity-50"
                            >
                                {testingSupabase ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
                                Test Connection
                            </button>
                            <button
                                onClick={async () => {
                                    setSyncingSupabase(true);
                                    setSupabaseStatus({ type: 'info', text: 'Starting Firebase → Supabase sync...' });
                                    try {
                                        const summary = await syncAllFirebaseToSupabase(
                                            appSettings.supabaseUrl,
                                            appSettings.supabaseAnonKey,
                                            (msg) => setSupabaseStatus({ type: 'info', text: msg })
                                        );
                                        setSupabaseStatus({
                                            type: 'success',
                                            text: `✅ Synced: ${summary.users} users, ${summary.books} books, ${summary.issuedBooks} issues, ${summary.reservations} reservations.`
                                        });
                                    } catch (err) {
                                        setSupabaseStatus({ type: 'error', text: `❌ ${err.message}` });
                                    }
                                    setSyncingSupabase(false);
                                }}
                                disabled={syncingSupabase || testingSupabase}
                                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-500/10 text-violet-400 hover:bg-violet-500/20 border border-violet-500/20 text-sm font-medium transition-colors disabled:opacity-50"
                            >
                                {syncingSupabase ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                                Sync Firebase → Supabase
                            </button>
                        </div>
                        {supabaseStatus && (
                            <p className={`text-sm mt-3 ${supabaseStatus.type === 'success' ? 'text-emerald-400' : supabaseStatus.type === 'error' ? 'text-red-400' : 'text-cyan-400'}`}>
                                {supabaseStatus.text}
                            </p>
                        )}
                    </div>

                    <button onClick={handleSaveLibSettings} disabled={savingLib} className="btn-primary flex items-center gap-2">
                        {savingLib ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save Library Settings
                    </button>
                </>
            )}
        </div>
    );
}
