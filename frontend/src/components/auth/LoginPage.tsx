import { useState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, Lock, Mail, ShieldCheck } from "lucide-react";
import type { ApiHealthResponse } from "../../types/aura";
import { AuthSplitLayout } from "./AuthSplitLayout";

interface LoginPageProps {
  apiHealth: ApiHealthResponse | null;
  onLoginSuccess: (email: string, rememberMe: boolean) => void;
  onNavigateRegister: () => void;
}

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function LoginPage({
  apiHealth,
  onLoginSuccess,
  onNavigateRegister,
}: LoginPageProps) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotNotice, setForgotNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotNotice(null);

    const trimmedEmail = email.trim();
    if (!EMAIL_REGEX.test(trimmedEmail)) {
      setError("Please enter a valid work email address.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setIsLoading(true);
    await new Promise((resolve) => window.setTimeout(resolve, 450));
    setIsLoading(false);
    onLoginSuccess(trimmedEmail, rememberMe);
  };

  const handleForgotPassword = () => {
    setError(null);
    if (!EMAIL_REGEX.test(email.trim())) {
      setError("Enter your email address first so we know where to send reset instructions.");
      return;
    }
    setForgotNotice(
      `If an operator account exists for ${email.trim()}, contact your workspace administrator to reset credentials.`
    );
  };

  return (
    <AuthSplitLayout
      headline="Your operations. Under intelligent control."
      description="Orchestrate order investigations, inventory intelligence, and human-approved customer communications with full LangGraph observability."
      apiHealth={apiHealth}
    >
      <div className="animate-aura-enter space-y-6">
        <div className="space-y-1.5">
          <h2 className="font-headline text-[24px] font-semibold tracking-tight text-[#F1F5F9]">
            Sign in to AURA
          </h2>
          <p className="text-[13px] text-[#94A3B8]">
            Enter your operator credentials to access the command center.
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

        {forgotNotice && (
          <div className="flex items-start gap-2.5 rounded-md border border-[#10B981]/35 bg-[#063B2A]/70 px-3.5 py-2.5 text-xs text-[#6EE7B7]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
            <span>{forgotNotice}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-[12px] font-semibold text-[#F1F5F9]"
            >
              Email address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="operator@company.com"
                className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2.5 pl-10 pr-3.5 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/60 transition-colors focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="login-password"
                className="block text-[12px] font-semibold text-[#F1F5F9]"
              >
                Password
              </label>
              <button
                type="button"
                onClick={handleForgotPassword}
                className="text-[12px] font-semibold text-[#10B981] hover:text-[#6EE7B7] focus:outline-none focus:underline"
              >
                Forgot password?
              </button>
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2.5 pl-10 pr-10 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/60 transition-colors focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#F1F5F9] focus:outline-none"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[#94A3B8]">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-[#202B35] bg-[#111820] text-[#10B981] focus:ring-[#10B981]"
              />
              <span>Remember me for 30 days</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#10B981] px-4 py-2.5 text-[13px] font-semibold text-[#002113] transition-colors hover:bg-[#6EE7B7] focus:outline-none focus:ring-2 focus:ring-[#10B981] focus:ring-offset-2 focus:ring-offset-[#090D12] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{isLoading ? "Signing in..." : "Sign in"}</span>
            {!isLoading && <ArrowRight className="h-4 w-4" />}
          </button>
        </form>

        <div className="rounded-md border border-[#202B35] bg-[#111820]/70 px-3.5 py-2.5 text-[11px] text-[#94A3B8]">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
            <span>
              Protected by human-in-the-loop approval gates and full MongoDB audit logging.
            </span>
          </span>
        </div>

        <p className="text-center text-[13px] text-[#94A3B8]">
          New to AURA?{" "}
          <button
            type="button"
            onClick={onNavigateRegister}
            className="font-semibold text-[#10B981] hover:text-[#6EE7B7] hover:underline focus:outline-none"
          >
            Create an account
          </button>
        </p>
      </div>
    </AuthSplitLayout>
  );
}
