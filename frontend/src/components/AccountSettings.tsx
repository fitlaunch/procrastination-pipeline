"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, CircleAlert, CircleCheck, KeyRound, Palette, Trash2, UserRound } from "lucide-react";
import { changePassword, deleteAccount, updateProfile, type User } from "@/lib/api";
import { setTheme, useTheme, type Theme } from "@/lib/theme";

type AccountSettingsProps = {
  user: User;
  onUserChange: (user: User) => void;
  onAccountDeleted: () => void;
  onClose: () => void;
};

type Feedback = { kind: "success" | "error"; message: string } | null;

const themeOptions: { value: Theme; label: string; hint: string }[] = [
  { value: "light", label: "Day", hint: "Light surfaces" },
  { value: "dark", label: "Night", hint: "Dark surfaces" },
  { value: "system", label: "Match system", hint: "Follow your device" },
];

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

const FeedbackMessage = ({ feedback }: { feedback: Feedback }) =>
  feedback &&
  (feedback.kind === "error" ? (
    <p className="alert" role="alert">
      <CircleAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
      {feedback.message}
    </p>
  ) : (
    <p className="flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)]" role="status">
      <CircleCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--primary-blue)]" />
      {feedback.message}
    </p>
  ));

const Section = ({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) => (
  <section aria-label={title} className="panel p-6">
    <div className="flex items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--surface-muted)] text-[var(--secondary-purple)]">
        {icon}
      </span>
      <div>
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        <p className="text-sm text-[var(--text-secondary)]">{description}</p>
      </div>
    </div>
    <div className="mt-5">{children}</div>
  </section>
);

export const AccountSettings = ({ user, onUserChange, onAccountDeleted, onClose }: AccountSettingsProps) => {
  const { theme } = useTheme();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [profileFeedback, setProfileFeedback] = useState<Feedback>(null);
  const [themeFeedback, setThemeFeedback] = useState<Feedback>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState<Feedback>(null);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteFeedback, setDeleteFeedback] = useState<Feedback>(null);

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      onUserChange(await updateProfile({ displayName: displayName.trim() }));
      setProfileFeedback({ kind: "success", message: "Profile saved." });
    } catch (error) {
      setProfileFeedback({ kind: "error", message: errorMessage(error) });
    }
  };

  const chooseTheme = async (nextTheme: Theme) => {
    setTheme(nextTheme);
    try {
      onUserChange(await updateProfile({ theme: nextTheme }));
      setThemeFeedback(null);
    } catch (error) {
      setThemeFeedback({ kind: "error", message: errorMessage(error) });
    }
  };

  const savePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setPasswordFeedback({ kind: "success", message: "Password changed. Other devices were signed out." });
    } catch (error) {
      setPasswordFeedback({ kind: "error", message: errorMessage(error) });
    }
  };

  const removeAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!window.confirm("Delete your account and every board? This cannot be undone.")) {
      return;
    }
    try {
      await deleteAccount(deletePassword);
      onAccountDeleted();
    } catch (error) {
      setDeleteFeedback({ kind: "error", message: errorMessage(error) });
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-semibold">Account settings</h2>
        <button className="btn-secondary" onClick={onClose} type="button">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to board
        </button>
      </div>

      <Section
        icon={<UserRound aria-hidden="true" className="h-5 w-5" />}
        title="Profile"
        description={`Username: ${user.username}`}
      >
        <form className="space-y-3" onSubmit={(event) => void saveProfile(event)}>
          <label className="block text-sm font-semibold">
            Display name
            <input
              className="field mt-2"
              maxLength={64}
              onChange={(event) => setDisplayName(event.target.value)}
              value={displayName}
            />
          </label>
          <FeedbackMessage feedback={profileFeedback} />
          <button className="btn-primary" type="submit">
            Save profile
          </button>
        </form>
      </Section>

      <Section
        icon={<Palette aria-hidden="true" className="h-5 w-5" />}
        title="Appearance"
        description="Choose day or night colors. Your choice follows you to other devices."
      >
        <fieldset>
          <legend className="sr-only">Color theme</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {themeOptions.map((option) => (
              <label
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--stroke)] p-3 transition has-[:checked]:border-[var(--primary-blue)] has-[:checked]:bg-[var(--surface-muted)]"
                key={option.value}
              >
                <input
                  checked={theme === option.value}
                  className="mt-1 accent-[var(--secondary-purple)]"
                  name="theme"
                  onChange={() => void chooseTheme(option.value)}
                  type="radio"
                  value={option.value}
                />
                <span>
                  <span className="block text-sm font-semibold">{option.label}</span>
                  <span className="block text-sm text-[var(--text-secondary)]">{option.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-3">
          <FeedbackMessage feedback={themeFeedback} />
        </div>
      </Section>

      <Section
        icon={<KeyRound aria-hidden="true" className="h-5 w-5" />}
        title="Password"
        description="Changing your password signs out your other devices."
      >
        <form className="space-y-3" onSubmit={(event) => void savePassword(event)}>
          <label className="block text-sm font-semibold">
            Current password
            <input
              autoComplete="current-password"
              className="field mt-2"
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
              type="password"
              value={currentPassword}
            />
          </label>
          <label className="block text-sm font-semibold">
            New password
            <input
              autoComplete="new-password"
              className="field mt-2"
              minLength={8}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              type="password"
              value={newPassword}
            />
          </label>
          <FeedbackMessage feedback={passwordFeedback} />
          <button className="btn-primary" type="submit">
            Change password
          </button>
        </form>
      </Section>

      <Section
        icon={<Trash2 aria-hidden="true" className="h-5 w-5" />}
        title="Delete account"
        description="Permanently delete your account and all of your boards."
      >
        <form className="space-y-3" onSubmit={(event) => void removeAccount(event)}>
          <label className="block text-sm font-semibold">
            Confirm with your password
            <input
              autoComplete="current-password"
              className="field mt-2"
              onChange={(event) => setDeletePassword(event.target.value)}
              required
              type="password"
              value={deletePassword}
            />
          </label>
          <FeedbackMessage feedback={deleteFeedback} />
          <button className="btn-danger" type="submit">
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            Delete account
          </button>
        </form>
      </Section>
    </div>
  );
};
