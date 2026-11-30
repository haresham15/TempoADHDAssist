"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  History,
  KeyRound,
  LogOut,
  Save,
  Sliders,
  User as UserIcon,
} from "lucide-react";
import BrandHeader from "@/components/BrandHeader";
import { createClient } from "@/lib/supabase/client";
import { useTempo } from "@/lib/TempoContext";
import { logout } from "@/app/login/actions";
import styles from "./page.module.css";

interface ProfileMetadata {
  username?: string;
  display_name?: string;
  pronouns?: string;
  preferred_tone?: string;
  peak_focus_window?: string;
  bio?: string;
}

function ProfileContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isPasswordSetup = searchParams.get("setup") === "password";
  const { userName, setUserName } = useTempo();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<SupabaseUser | null>(null);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [pronouns, setPronouns] = useState("");
  const [preferredTone, setPreferredTone] = useState("gentle");
  const [peakFocusWindow, setPeakFocusWindow] = useState("morning");
  const [bio, setBio] = useState("");

  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    const supabase = createClient();

    const applyUser = (u: SupabaseUser | null) => {
      setUser(u);
      if (u) {
        const meta = (u.user_metadata || {}) as ProfileMetadata;
        setUsername(meta.username || "");
        setDisplayName(meta.display_name || userName || "");
        setPronouns(meta.pronouns || "");
        setPreferredTone(meta.preferred_tone || "gentle");
        setPeakFocusWindow(meta.peak_focus_window || "morning");
        setBio(meta.bio || "");
      }
      setLoading(false);
    };

    supabase.auth.getUser().then(({ data: { user: currentUser } }) => {
      applyUser(currentUser);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      applyUser(session?.user || null);
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [userName]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);

    const cleanUsername = username.trim().replace(/^@+/, "");
    if (cleanUsername && !/^[a-zA-Z0-9_-]{3,24}$/.test(cleanUsername)) {
      setProfileNotice({
        type: "error",
        text: "Username must be 3-24 characters using letters, numbers, underscores, or hyphens.",
      });
      return;
    }

    setSavingProfile(true);
    try {
      const supabase = createClient();
      const cleanDisplay = displayName.trim();

      const { data, error } = await supabase.auth.updateUser({
        data: {
          username: cleanUsername || null,
          display_name: cleanDisplay || null,
          pronouns: pronouns.trim() || null,
          preferred_tone: preferredTone,
          peak_focus_window: peakFocusWindow,
          bio: bio.trim() || null,
        },
      });

      if (error) {
        setProfileNotice({ type: "error", text: error.message });
      } else {
        if (data.user) setUser(data.user);
        if (cleanDisplay) {
          setUserName(cleanDisplay);
        }
        setUsername(cleanUsername);
        setProfileNotice({
          type: "success",
          text: "Profile saved and synced to your account.",
        });
      }
    } catch (err) {
      setProfileNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not save profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordNotice(null);

    if (newPassword.length < 6) {
      setPasswordNotice({
        type: "error",
        text: "Password must be at least 6 characters.",
      });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordNotice({
        type: "error",
        text: "Passwords do not match.",
      });
      return;
    }

    setSavingPassword(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        setPasswordNotice({ type: "error", text: error.message });
      } else {
        setNewPassword("");
        setConfirmPassword("");
        setPasswordNotice({
          type: "success",
          text: "Password saved! You can now sign in anytime using your email and this password.",
        });
      }
    } catch (err) {
      setPasswordNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Could not update password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const displayLabel =
    username.trim()
      ? `@${username.trim()}`
      : displayName.trim() || user?.email?.split("@")[0] || "Tempo Member";

  const avatarInitial = (displayName.trim() || username.trim() || user?.email || "T")
    .charAt(0)
    .toUpperCase();

  return (
    <main className={`page-container ${styles.container}`}>
      <BrandHeader />

      <div className={styles.topBar}>
        <button
          type="button"
          className={styles.backButton}
          onClick={() => router.push("/")}
          aria-label="Back to home"
        >
          <ChevronLeft size={16} />
          <span>Home</span>
        </button>
        <span className={styles.protocolBadge}>
          <UserIcon size={12} strokeWidth={2.2} /> Account Profile
        </span>
      </div>

      <header className={styles.header}>
        <h1 className={styles.pageTitle}>Your Profile</h1>
        <p className={styles.pageSubtitle}>
          Manage your username, personal context, and account password.
        </p>
      </header>

      {loading ? (
        <div className={styles.emptyState}>
          <p className={styles.pageSubtitle}>Loading your profile...</p>
        </div>
      ) : !user ? (
        <div className={styles.emptyState}>
          <UserIcon size={28} strokeWidth={1.7} />
          <h2 className={styles.cardTitle}>Sign in to view your profile</h2>
          <p className={styles.cardDesc}>
            Your username, preferences, and password settings are tied to your Tempo account.
          </p>
          <Link href="/login" className={styles.primaryBtn}>
            Sign In or Create Account
          </Link>
        </div>
      ) : (
        <div className={styles.stack}>
          {isPasswordSetup && (
            <div className={`${styles.banner} ${styles.bannerInfo}`} role="status">
              <KeyRound size={17} style={{ flexShrink: 0, marginTop: "0.1rem" }} />
              <span>
                You&apos;re signed in! Set a password in the <strong>Password &amp; Security</strong> section below so you can log in with email and password next time.
              </span>
            </div>
          )}

          {/* Profile Identity & Details */}
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <div>
                <div className={styles.cardTitleRow}>
                  <UserIcon size={18} />
                  <h2 className={styles.cardTitle}>Profile Details</h2>
                </div>
                <p className={styles.cardDesc}>
                  Set how Tempo addresses you and remembers your personal preferences.
                </p>
              </div>
              <span className={styles.statusBadge}>
                <CheckCircle2 size={12} /> Verified Account
              </span>
            </div>

            <div className={styles.identityRow}>
              <div className={styles.avatar} aria-hidden="true">
                {avatarInitial}
              </div>
              <div className={styles.identityMeta}>
                <span className={styles.identityName}>{displayLabel}</span>
                <span className={styles.identityEmail}>{user.email}</span>
              </div>
            </div>

            {profileNotice && (
              <div
                className={`${styles.banner} ${
                  profileNotice.type === "success" ? styles.bannerSuccess : styles.bannerError
                }`}
                role={profileNotice.type === "error" ? "alert" : "status"}
              >
                {profileNotice.type === "success" ? (
                  <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: "0.1rem" }} />
                ) : (
                  <AlertCircle size={17} style={{ flexShrink: 0, marginTop: "0.1rem" }} />
                )}
                <span>{profileNotice.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className={styles.formGrid}>
              <div className={styles.fieldWrapper}>
                <label className={styles.fieldLabel} htmlFor="profile-username">
                  Username
                </label>
                <input
                  id="profile-username"
                  type="text"
                  className={styles.input}
                  placeholder="e.g. haresh_m"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  maxLength={24}
                />
                <span className={styles.fieldHint}>Shown in the header bar (3-24 chars).</span>
              </div>

              <div className={styles.fieldWrapper}>
                <label className={styles.fieldLabel} htmlFor="profile-display-name">
                  Display Name
                </label>
                <input
                  id="profile-display-name"
                  type="text"
                  className={styles.input}
                  placeholder="How Tempo greets you"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={48}
                />
              </div>

              <div className={styles.fieldWrapper}>
                <label className={styles.fieldLabel} htmlFor="profile-pronouns">
                  Pronouns (optional)
                </label>
                <input
                  id="profile-pronouns"
                  type="text"
                  className={styles.input}
                  placeholder="e.g. he/him, she/her, they/them"
                  value={pronouns}
                  onChange={(e) => setPronouns(e.target.value)}
                  maxLength={32}
                />
              </div>

              <div className={styles.fieldWrapper}>
                <label className={styles.fieldLabel} htmlFor="profile-focus-window">
                  Peak Focus Window
                </label>
                <select
                  id="profile-focus-window"
                  className={styles.select}
                  value={peakFocusWindow}
                  onChange={(e) => setPeakFocusWindow(e.target.value)}
                >
                  <option value="morning">Morning (6am - 11am)</option>
                  <option value="midday">Midday (11am - 2pm)</option>
                  <option value="afternoon">Afternoon (2pm - 6pm)</option>
                  <option value="evening">Evening / Night</option>
                  <option value="variable">Variable day-to-day</option>
                </select>
              </div>

              <div className={`${styles.fieldWrapper} ${styles.fieldFull}`}>
                <label className={styles.fieldLabel} htmlFor="profile-tone">
                  Preferred Communication Tone
                </label>
                <select
                  id="profile-tone"
                  className={styles.select}
                  value={preferredTone}
                  onChange={(e) => setPreferredTone(e.target.value)}
                >
                  <option value="gentle">Gentle &amp; grounding</option>
                  <option value="direct">Direct &amp; concise</option>
                  <option value="structured">Structured step-by-step</option>
                </select>
              </div>

              <div className={`${styles.fieldWrapper} ${styles.fieldFull}`}>
                <label className={styles.fieldLabel} htmlFor="profile-bio">
                  Personal Context &amp; Notes
                </label>
                <textarea
                  id="profile-bio"
                  className={styles.textarea}
                  placeholder="Optional notes about your sensory preferences, common triggers, or what helps you reset..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  maxLength={400}
                />
              </div>

              <div className={`${styles.actionsRow} ${styles.fieldFull}`}>
                <button
                  type="submit"
                  className={styles.primaryBtn}
                  disabled={savingProfile}
                >
                  <Save size={15} />
                  <span>{savingProfile ? "Saving..." : "Save Profile"}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Password & Security */}
          <section className={`${styles.card} ${isPasswordSetup ? styles.cardHighlight : ""}`}>
            <div>
              <div className={styles.cardTitleRow}>
                <KeyRound size={18} />
                <h2 className={styles.cardTitle}>Password &amp; Security</h2>
              </div>
              <p className={styles.cardDesc}>
                Set or update your password for signing in with {user.email}.
              </p>
            </div>

            {passwordNotice && (
              <div
                className={`${styles.banner} ${
                  passwordNotice.type === "success" ? styles.bannerSuccess : styles.bannerError
                }`}
                role={passwordNotice.type === "error" ? "alert" : "status"}
              >
                {passwordNotice.type === "success" ? (
                  <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: "0.1rem" }} />
                ) : (
                  <AlertCircle size={17} style={{ flexShrink: 0, marginTop: "0.1rem" }} />
                )}
                <span>{passwordNotice.text}</span>
              </div>
            )}

            <form onSubmit={handleUpdatePassword} className={styles.formGrid}>
              <div className={styles.fieldWrapper}>
                <label className={styles.fieldLabel} htmlFor="profile-new-password">
                  New Password
                </label>
                <div className={styles.passwordWrapper}>
                  <input
                    id="profile-new-password"
                    type={showPassword ? "text" : "password"}
                    className={`${styles.input} ${styles.passwordInput}`}
                    placeholder="At least 6 characters"
                    minLength={6}
                    required
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className={styles.eyeBtn}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className={styles.fieldWrapper}>
                <label className={styles.fieldLabel} htmlFor="profile-confirm-password">
                  Confirm Password
                </label>
                <input
                  id="profile-confirm-password"
                  type={showPassword ? "text" : "password"}
                  className={styles.input}
                  placeholder="Re-enter password"
                  minLength={6}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>

              <div className={`${styles.actionsRow} ${styles.fieldFull}`}>
                <button
                  type="submit"
                  className={styles.primaryBtn}
                  disabled={savingPassword}
                >
                  <KeyRound size={15} />
                  <span>{savingPassword ? "Updating..." : "Save Password"}</span>
                </button>
              </div>
            </form>
          </section>

          {/* Quick Links & Sign Out */}
          <section className={styles.card}>
            <div className={styles.actionsRow}>
              <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
                <Link href="/settings" className={styles.secondaryBtn}>
                  <Sliders size={15} />
                  <span>Sensory Preferences</span>
                </Link>
                <Link href="/history" className={styles.secondaryBtn}>
                  <History size={15} />
                  <span>Session History</span>
                </Link>
              </div>

              <form action={logout}>
                <button type="submit" className={styles.secondaryBtn}>
                  <LogOut size={15} />
                  <span>Sign Out</span>
                </button>
              </form>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default function ProfilePage() {
  return (
    <Suspense
      fallback={
        <main className={`page-container ${styles.container}`}>
          <BrandHeader />
          <div className={styles.emptyState}>
            <p className={styles.pageSubtitle}>Loading profile...</p>
          </div>
        </main>
      }
    >
      <ProfileContent />
    </Suspense>
  );
}
