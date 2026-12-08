import { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
} from "lucide-react";
import type { ApiHealthResponse } from "../../types/aura";
import { AuthSplitLayout } from "./AuthSplitLayout";

interface RegisterPageProps {
  apiHealth: ApiHealthResponse | null;
  onRegisterSuccess: (fullName: string, email: string, organization: string) => void;
  onNavigateLogin: () => void;
}

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function RegisterPage({
  apiHealth,
  onRegisterSuccess,
  onNavigateLogin,
}: RegisterPageProps) {
  const [fullName, setFullName] = useState("");
  const [workEmail, setWorkEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const rules = useMemo(
    () => [
      { label: "8+ characters", passed: password.length >= 8 },
      { label: "Lowercase", passed: /[a-z]/.test(password) },
      { label: "Uppercase", passed: /[A-Z]/.test(password) },
      { label: "Number", passed: /\d/.test(password) },
      { label: "Special character", passed: /[^A-Za-z0-9]/.test(password) },
    ],
    [password]
  );

  const strengthScore = rules.filter((r) => r.passed).length;
  const strengthMeta =
    strengthScore <= 2
      ? { label: "Weak", color: "bg-[#EF4444]", text: "text-[#FCA5A5]" }
      : strengthScore === 3
        ? { label: "Fair", color: "bg-[#F59E0B]", text: "text-[#FCD34D]" }
        : strengthScore === 4
          ? { label: "Strong", color: "bg-[#38BDF8]", text: "text-[#7DD3FC]" }
          : { label: "Very Strong", color: "bg-[#10B981]", text: "text-[#6EE7B7]" };

  const passwordsMatch =
    confirmPassword.length === 0 || password === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (fullName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!EMAIL_REGEX.test(workEmail.trim())) {
      setError("Please enter a valid work email address.");
      return;
    }
    if (organization.trim().length < 2) {
      setError("Please enter your organization name.");
      return;
    }
    if (strengthScore < 3) {
      setError("Please choose a stronger password (at least 8 characters with mixed types).");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      setError("You must agree to the Terms of Service and Privacy Policy.");
      return;
    }

    setIsLoading(true);
    await new Promise((resolve) => window.setTimeout(resolve, 500));
    setIsLoading(false);
    setSuccessMessage(
      `Workspace provisioned for ${organization.trim()}. Entering AURA Command Center...`
    );
    window.setTimeout(() => {
      onRegisterSuccess(fullName.trim(), workEmail.trim(), organization.trim());
    }, 650);
  };

  return (
    <AuthSplitLayout
      headline="Build a smarter operations workflow."
      description="Deploy autonomous multi-agent triage, real-time inventory intelligence, and policy-enforced approvals for your operations team."
      apiHealth={apiHealth}
    >
      <div className="animate-aura-enter space-y-5">
        <div className="space-y-1.5">
          <h2 className="font-headline text-[24px] font-semibold tracking-tight text-[#F1F5F9]">
            Create your AURA account
          </h2>
          <p className="text-[13px] text-[#94A3B8]">
            Set up your operator profile and organization workspace.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-md border border-[#EF4444]/40 bg-[#3D1215] px-3.5 py-2.5 text-xs text-[#FCA5A5]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
            <span>{error}</span>
          </div>
        )}

        {successMessage && (
          <div className="flex items-start gap-2.5 rounded-md border border-[#10B981]/40 bg-[#063B2A] px-3.5 py-2.5 text-xs text-[#6EE7B7]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
            <span>{successMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="reg-name"
                className="block text-[12px] font-semibold text-[#F1F5F9]"
              >
                Full name
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Elena Rostova"
                  className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2 pl-9 pr-3 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/60 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="reg-org"
                className="block text-[12px] font-semibold text-[#F1F5F9]"
              >
                Organization name
              </label>
              <div className="relative">
                <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
                <input
                  id="reg-org"
                  type="text"
                  autoComplete="organization"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Acme Logistics"
                  className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2 pl-9 pr-3 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/60 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="reg-email"
              className="block text-[12px] font-semibold text-[#F1F5F9]"
            >
              Work email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                value={workEmail}
                onChange={(e) => setWorkEmail(e.target.value)}
                placeholder="elena@company.com"
                className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2 pl-9 pr-3 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/60 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reg-password"
              className="block text-[12px] font-semibold text-[#F1F5F9]"
            >
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                id="reg-password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2 pl-9 pr-10 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/60 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            {password.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#18222C]">
                    <div
                      className={`h-full transition-all duration-200 ${strengthMeta.color}`}
                      style={{ width: `${(strengthScore / 5) * 100}%` }}
                    />
                  </div>
                  <span className={`font-mono text-[11px] font-semibold ${strengthMeta.text}`}>
                    {strengthMeta.label}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  {rules.map((r) => (
                    <span
                      key={r.label}
                      className={`inline-flex items-center gap-1.5 ${
                        r.passed ? "text-[#6EE7B7]" : "text-[#94A3B8]"
                      }`}
                    >
                      <Check
                        className={`h-3 w-3 ${
                          r.passed ? "text-[#10B981]" : "text-[#475569]"
                        }`}
                      />
                      <span>{r.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label
              htmlFor="reg-confirm"
              className="block text-[12px] font-semibold text-[#F1F5F9]"
            >
              Confirm password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                id="reg-confirm"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className={`w-full rounded-md border bg-[#111820] py-2 pl-9 pr-10 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/60 focus:outline-none focus:ring-1 ${
                  passwordsMatch
                    ? "border-[#202B35] focus:border-[#10B981] focus:ring-[#10B981]"
                    : "border-[#EF4444] focus:border-[#EF4444] focus:ring-[#EF4444]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#F1F5F9]"
              >
                {showConfirm ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {!passwordsMatch && (
              <p className="text-[11px] text-[#FCA5A5]">
                Passwords do not match.
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 pt-1 text-[12px] text-[#94A3B8]">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-[#202B35] bg-[#111820] text-[#10B981] focus:ring-[#10B981]"
            />
            <span>
              I agree to the{" "}
              <span className="text-[#F1F5F9] underline decoration-[#475569]">
                Terms of Service
              </span>{" "}
              and{" "}
              <span className="text-[#F1F5F9] underline decoration-[#475569]">
                Privacy Policy
              </span>
              .
            </span>
          </label>

          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#10B981] px-4 py-2.5 text-[13px] font-semibold text-[#002113] transition-colors hover:bg-[#6EE7B7] focus:outline-none focus:ring-2 focus:ring-[#10B981] focus:ring-offset-2 focus:ring-offset-[#090D12] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{isLoading ? "Creating account..." : "Create account"}</span>
            {!isLoading && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>

        <p className="text-center text-[13px] text-[#94A3B8]">
          Already have an account?{" "}
          <button
            type="button"
            onClick={onNavigateLogin}
            className="font-semibold text-[#10B981] hover:text-[#6EE7B7] hover:underline focus:outline-none"
          >
            Sign in
          </button>
        </p>
      </div>
    </AuthSplitLayout>
  );
}
