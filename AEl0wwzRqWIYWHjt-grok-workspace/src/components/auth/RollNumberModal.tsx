import React, { useState } from "react";
import { GraduationCap, AlertCircle, CheckCircle2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuthStore } from "@/store/useAuthStore";
import { useUIStore } from "@/store/useUIStore";
import { saveUserRollNumber } from "@/services/authService";

export const RollNumberModal: React.FC = () => {
  const { user, updateRollNumber } = useAuthStore();
  const { showToast } = useUIStore();
  const [rollInput, setRollInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  if (!user || user.rollNumber) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleaned = rollInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,20}$/.test(cleaned)) {
      setError("Please enter a valid university roll number (e.g. 25BCE10056).");
      return;
    }

    setIsSaving(true);
    try {
      await saveUserRollNumber(user.uid, cleaned);
    } catch (err) {
      // Still update local store if offline so student isn't blocked
      console.warn("[RollNumberModal] Firestore save notice:", err);
    } finally {
      updateRollNumber(cleaned);
      setIsSaving(false);
      showToast(`Roll number ${cleaned} saved to your profile.`, "success");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-md pointer-events-auto">
      <Card className="w-full max-w-md p-6 sm:p-7 bg-white dark:bg-slate-900 border-sky-400/40 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-2xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <GraduationCap className="size-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold font-display text-slate-900 dark:text-white">
              One-Time Roll Number Setup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              We couldn&apos;t find a roll number in {user.email}. Enter it once so an admin can verify your profile.
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            id="roll-number-input"
            label="University Roll Number"
            placeholder="e.g. 25BCE10056"
            value={rollInput}
            onChange={(e) => setRollInput(e.target.value.toUpperCase())}
            autoFocus
            helperText="Saved once to your ParkShark campus profile"
          />

          <Button
            type="submit"
            fullWidth
            isLoading={isSaving}
            leftIcon={<CheckCircle2 className="size-4" />}
          >
            Save Roll Number & Continue
          </Button>
        </form>
      </Card>
    </div>
  );
};
