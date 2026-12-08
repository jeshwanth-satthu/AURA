import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  User,
} from "lucide-react";
import type { ApiHealthResponse } from "../../types/aura";
import { LandingPage } from "./LandingPage";

type AuthMode = "landing" | "login" | "register" | "reset";

interface AuthFlowProps {
  initialMode?: "login" | "register";
  apiHealth: ApiHealthResponse | null;
  onLoginSuccess: (email: string, rememberMe: boolean) => void;
  onRegisterSuccess: (
    fullName: string,
    email: string,
    organization: string
  ) => void;
}

const EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export function AuthFlow({
  initialMode: _initialMode = "login",
  apiHealth,
  onLoginSuccess,
  onRegisterSuccess,
}: AuthFlowProps) {
  const [mode, setMode] = useState<AuthMode>("landing");
  const [showcaseSlide, setShowcaseSlide] = useState<0 | 1>(0);

  // Login & shared state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Register state
  const [fullName, setFullName] = useState("");
  const [organization, setOrganization] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  // Feedback state
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const showSplitShowcase = mode === "login" || mode === "register";
  const nominal = apiHealth?.status === "ok";

  // Subtle card rotation inside the right-hand showcase panel
  useEffect(() => {
    if (!showSplitShowcase) return undefined;
    const timer = window.setInterval(() => {
      setShowcaseSlide((prev) => (prev === 0 ? 1 : 0));
    }, 4500);
    return () => window.clearInterval(timer);
  }, [showSplitShowcase]);

  const rules = useMemo(
    () => [
      { label: "8+ characters", passed: password.length >= 8 },
      { label: "Lowercase", passed: /[a-z]/.test(password) },
      { label: "Uppercase", passed: /[A-Z]/.test(password) },
      { label: "Number", passed: /\d/.test(password) },
      { label: "Special char", passed: /[^A-Za-z0-9]/.test(password) },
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

  const switchMode = (next: AuthMode) => {
    setError(null);
    setNotice(null);
    setMode(next);
  };

  const handleDemoAccess = async () => {
    setError(null);
    setNotice(null);
    setIsLoading(true);
    await new Promise((r) => window.setTimeout(r, 300));
    setIsLoading(false);
    onLoginSuccess("demo.operator@aura.ops", true);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmed = email.trim();
    if (!EMAIL_REGEX.test(trimmed)) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setError("You have entered an invalid password.");
      return;
    }
    setIsLoading(true);
    await new Promise((r) => window.setTimeout(r, 450));
    setIsLoading(false);
    onLoginSuccess(trimmed, rememberMe);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (fullName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!EMAIL_REGEX.test(email.trim())) {
      setError("Please enter a valid work email address.");
      return;
    }
    if (organization.trim().length < 2) {
      setError("Please enter your organization name.");
      return;
    }
    if (strengthScore < 3) {
      setError("Please choose a stronger password (at least 8 characters).");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!acceptedTerms) {
      setError("Please agree to the Terms of Service and Privacy Policy.");
      return;
    }
    setIsLoading(true);
    await new Promise((r) => window.setTimeout(r, 500));
    setIsLoading(false);
    setNotice(`Workspace created for ${organization.trim()}. Signing in...`);
    window.setTimeout(() => {
      onRegisterSuccess(fullName.trim(), email.trim(), organization.trim());
    }, 600);
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!EMAIL_REGEX.test(email.trim())) {
      setError("Enter a valid email address to receive reset instructions.");
      return;
    }
    setIsLoading(true);
    await new Promise((r) => window.setTimeout(r, 400));
    setIsLoading(false);
    setNotice(
      `If an operator account exists for ${email.trim()}, contact your workspace administrator to reset credentials.`
    );
  };

  if (mode === "landing") {
    return (
      <LandingPage
        apiHealth={apiHealth}
        isLoading={isLoading}
        error={error}
        onDemoAccess={() => void handleDemoAccess()}
        onOpenLogin={() => switchMode("login")}
        onOpenRegister={() => switchMode("register")}
      />
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#090D12] text-[#F1F5F9]">
      {/* Subtle atmospheric glow for centered modes */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_18%,rgba(16,185,129,0.08),transparent_55%)]" />

      <div className="relative z-10 flex flex-1 items-center justify-center p-4 sm:p-6 lg:p-8">
        <div
          className={`flex w-full max-w-6xl items-stretch transition-all duration-500 ease-[cubic-bezier(0.2,0,0,1)] ${
            showSplitShowcase ? "gap-6 lg:gap-8" : "justify-center"
          }`}
        >
          {/* Left / Center Form Column */}
          <div
            className={`flex flex-col justify-center transition-all duration-500 ease-[cubic-bezier(0.2,0,0,1)] ${
              showSplitShowcase ? "w-full lg:w-[46%]" : "w-full max-w-[420px]"
            }`}
          >
            <div className="mx-auto w-full max-w-[400px] space-y-6">
              {/* Brand Mark */}
              <div className="flex flex-col items-center text-center">
                <button
                  type="button"
                  onClick={() => switchMode("landing")}
                  className="mb-3 text-[11px] font-medium text-[#64748B] transition-colors hover:text-[#6EE7B7]"
                >
                  &larr; Back to AURA overview
                </button>
                <img
                  src="/aura-logo.jpg"
                  alt="AURA Logo"
                  className="h-11 w-11 rounded-lg border border-[#202B35] object-cover shadow-md"
                />
                {mode === "reset" ? (
                  <>
                    <div className="mt-5 flex h-10 w-10 items-center justify-center rounded-lg border border-[#202B35] bg-[#111820] text-[#94A3B8]">
                      <Lock className="h-4 w-4" />
                    </div>
                    <h1 className="mt-4 font-headline text-[22px] font-semibold tracking-tight text-[#F1F5F9]">
                      Reset Your Password
                    </h1>
                    <p className="mt-1.5 text-[13px] text-[#94A3B8]">
                      Enter your email and we&apos;ll send instructions to reset your credentials.
                    </p>
                  </>
                ) : (
                  <>
                    <h1 className="mt-4 font-headline text-[22px] font-semibold tracking-tight text-[#F1F5F9]">
                      {mode === "register"
                        ? "Build a smarter operations workflow."
                        : "Welcome to AURA"}
                    </h1>
                    <p className="mt-1 text-[13px] text-[#94A3B8]">
                      {mode === "register"
                        ? "Create your operator account to orchestrate AI workflows."
                        : "Your operations. Under intelligent control."}
                    </p>
                  </>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-[#EF4444]/40 bg-[#3D1215] px-3 py-2 text-[12px] text-[#FCA5A5] animate-aura-enter"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#EF4444]" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div className="flex items-start gap-2 rounded-md border border-[#10B981]/40 bg-[#063B2A] px-3 py-2 text-[12px] text-[#6EE7B7] animate-aura-enter">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  <span>{notice}</span>
                </div>
              )}

              {/* LOGIN MODE */}
              {mode === "login" && (
                <form
                  onSubmit={handleLoginSubmit}
                  noValidate
                  className="space-y-3.5 animate-aura-enter"
                >
                  <div>
                    <label htmlFor="aura-login-email" className="sr-only">
                      Email address
                    </label>
                    <input
                      id="aura-login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email"
                      className="w-full rounded-md border border-[#202B35] bg-[#111820] px-3.5 py-2.5 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/70 transition-colors focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                    />
                  </div>

                  <div className="relative">
                    <label htmlFor="aura-login-password" className="sr-only">
                      Password
                    </label>
                    <input
                      id="aura-login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password"
                      className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2.5 pl-3.5 pr-10 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/70 transition-colors focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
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

                  <div className="flex items-center justify-between text-[12px]">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[#94A3B8]">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-3.5 w-3.5 rounded border-[#202B35] bg-[#111820] text-[#10B981] focus:ring-[#10B981]"
                      />
                      <span>Remember me</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode("reset")}
                      className="font-semibold text-[#94A3B8] hover:text-[#10B981]"
                    >
                      Forgot Password?
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#F1F5F9] px-4 py-2.5 text-[13px] font-semibold text-[#090D12] transition-all duration-150 hover:bg-[#10B981] hover:text-[#002113] disabled:opacity-60"
                  >
                    <span>{isLoading ? "Signing in..." : "Sign in"}</span>
                    {!isLoading && <ArrowRight className="h-4 w-4" />}
                  </button>

                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => void handleDemoAccess()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[#10B981]/35 bg-[#063B2A]/60 px-4 py-2 text-[12px] font-semibold text-[#6EE7B7] transition-colors hover:bg-[#063B2A] disabled:opacity-60"
                  >
                    <span>Instant Demo Access (demo.operator@aura.ops)</span>
                  </button>

                  <p className="pt-1 text-center text-[12px] text-[#94A3B8]">
                    New to AURA?{" "}
                    <button
                      type="button"
                      onClick={() => switchMode("register")}
                      className="font-semibold text-[#F1F5F9] hover:text-[#10B981] hover:underline"
                    >
                      Create an account
                    </button>
                  </p>
                </form>
              )}

              {/* REGISTER MODE */}
              {mode === "register" && (
                <form
                  onSubmit={handleRegisterSubmit}
                  noValidate
                  className="space-y-3 animate-aura-enter"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full name"
                        aria-label="Full name"
                        className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2 pl-9 pr-3 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                      />
                    </div>
                    <div className="relative">
                      <Building2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]" />
                      <input
                        type="text"
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder="Organization"
                        aria-label="Organization name"
                        className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2 pl-9 pr-3 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                      />
                    </div>
                  </div>

                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Work email"
                    aria-label="Work email"
                    className="w-full rounded-md border border-[#202B35] bg-[#111820] px-3.5 py-2 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                  />

                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Password"
                      aria-label="Password"
                      className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2 pl-3.5 pr-10 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label="Toggle password visibility"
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
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#18222C]">
                          <div
                            className={`h-full transition-all duration-200 ${strengthMeta.color}`}
                            style={{ width: `${(strengthScore / 5) * 100}%` }}
                          />
                        </div>
                        <span className={`font-mono text-[10px] ${strengthMeta.text}`}>
                          {strengthMeta.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px]">
                        {rules.map((r) => (
                          <span
                            key={r.label}
                            className={`inline-flex items-center gap-1 ${
                              r.passed ? "text-[#6EE7B7]" : "text-[#94A3B8]"
                            }`}
                          >
                            <Check className="h-2.5 w-2.5" />
                            {r.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="relative">
                    <input
                      type={showConfirm ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Confirm password"
                      aria-label="Confirm password"
                      className="w-full rounded-md border border-[#202B35] bg-[#111820] py-2 pl-3.5 pr-10 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((p) => !p)}
                      aria-label="Toggle confirm password visibility"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-[#F1F5F9]"
                    >
                      {showConfirm ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#94A3B8]">
                    <input
                      type="checkbox"
                      checked={acceptedTerms}
                      onChange={(e) => setAcceptedTerms(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-[#202B35] bg-[#111820] text-[#10B981] focus:ring-[#10B981]"
                    />
                    <span>I agree to the Terms of Service &amp; Privacy Policy</span>
                  </label>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#F1F5F9] px-4 py-2.5 text-[13px] font-semibold text-[#090D12] transition-all duration-150 hover:bg-[#10B981] hover:text-[#002113] disabled:opacity-60"
                  >
                    <span>{isLoading ? "Creating account..." : "Create account"}</span>
                    {!isLoading && <ArrowRight className="h-4 w-4" />}
                  </button>

                  <p className="pt-1 text-center text-[12px] text-[#94A3B8]">
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => switchMode("login")}
                      className="font-semibold text-[#F1F5F9] hover:text-[#10B981] hover:underline"
                    >
                      Sign in
                    </button>
                  </p>
                </form>
              )}

              {/* RESET PASSWORD MODE */}
              {mode === "reset" && (
                <form
                  onSubmit={handleResetSubmit}
                  noValidate
                  className="space-y-3.5 animate-aura-enter"
                >
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email"
                    aria-label="Email for password reset"
                    className="w-full rounded-md border border-[#202B35] bg-[#111820] px-3.5 py-2.5 text-[13px] text-[#F1F5F9] placeholder-[#94A3B8]/70 focus:border-[#10B981] focus:outline-none focus:ring-1 focus:ring-[#10B981]"
                  />

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#F1F5F9] px-4 py-2.5 text-[13px] font-semibold text-[#090D12] transition-all duration-150 hover:bg-[#10B981] hover:text-[#002113] disabled:opacity-60"
                  >
                    <span>{isLoading ? "Sending..." : "Continue with Email"}</span>
                  </button>

                  <p className="text-center text-[12px] text-[#94A3B8]">
                    Remember your password?{" "}
                    <button
                      type="button"
                      onClick={() => switchMode("login")}
                      className="font-semibold text-[#F1F5F9] hover:text-[#10B981] hover:underline"
                    >
                      Back to Login
                    </button>
                  </p>
                </form>
              )}
            </div>
          </div>

          {/* Right Animated Showcase Panel (Slides in when Login/Register active) */}
          {showSplitShowcase && (
            <div className="animate-aura-panel relative hidden w-[54%] overflow-hidden rounded-2xl border border-[#202B35] bg-[#0D131A] p-8 lg:flex lg:flex-col lg:justify-between">
              {/* Restrained atmospheric glow matching video */}
              <div className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-[#10B981]/15 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-[#38BDF8]/10 blur-3xl" />

              <div className="relative z-10 flex items-center justify-between font-mono text-[11px] text-[#94A3B8]">
                <span>AURA MULTI-AGENT CONTROL PLANE</span>
                <span className="inline-flex items-center gap-1.5 text-[#10B981]">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      nominal ? "bg-[#10B981]" : "bg-[#F59E0B]"
                    }`}
                  />
                  {nominal ? "API ONLINE" : "STANDBY"}
                </span>
              </div>

              {/* Animated Floating Preview Cards */}
              <div className="relative z-10 my-10 flex items-center justify-center">
                {showcaseSlide === 0 ? (
                  <div className="animate-aura-enter animate-aura-float w-full max-w-md rounded-xl border border-[#202B35] bg-[#090D12]/90 p-5 shadow-2xl backdrop-blur">
                    <div className="flex items-center justify-between border-b border-[#202B35] pb-3">
                      <div className="flex items-center gap-2.5">
                        <img
                          src="/aura-logo.jpg"
                          alt=""
                          className="h-7 w-7 rounded border border-[#202B35] object-cover"
                        />
                        <div>
                          <div className="text-xs font-semibold text-[#F1F5F9]">
                            LangGraph Orchestrator
                          </div>
                          <div className="font-mono text-[10px] text-[#94A3B8]">
                            5 Agents • Human-in-the-Loop
                          </div>
                        </div>
                      </div>
                      <span className="rounded-full border border-[#10B981]/30 bg-[#063B2A] px-2 py-0.5 font-mono text-[10px] text-[#6EE7B7]">
                        VERIFIED
                      </span>
                    </div>

                    <div className="mt-4 space-y-2.5 font-mono text-[11px]">
                      <div className="flex items-center justify-between rounded-md border border-[#202B35] bg-[#111820] px-3 py-2">
                        <span className="text-[#F1F5F9]">1. Planner → Investigation</span>
                        <span className="text-[#10B981]">MongoDB + Tracking</span>
                      </div>
                      <div className="flex items-center justify-between rounded-md border border-[#202B35] bg-[#111820] px-3 py-2">
                        <span className="text-[#F1F5F9]">2. Inventory Analysis</span>
                        <span className="text-[#38BDF8]">Threshold &amp; Risk</span>
                      </div>
                      <div className="flex items-center justify-between rounded-md border border-[#202B35] bg-[#111820] px-3 py-2">
                        <span className="text-[#F1F5F9]">3. Reviewer → Approval Gate</span>
                        <span className="text-[#FCD34D]">Brevo Gated</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="animate-aura-enter animate-aura-float w-full max-w-md rounded-xl border border-[#202B35] bg-[#090D12]/90 p-5 shadow-2xl backdrop-blur">
                    <div className="flex items-center justify-between border-b border-[#202B35] pb-3">
                      <div>
                        <div className="font-mono text-[10px] text-[#94A3B8]">
                          SAFETY &amp; GOVERNANCE
                        </div>
                        <div className="text-sm font-semibold text-[#F1F5F9]">
                          Policy-Enforced Execution
                        </div>
                      </div>
                      <ShieldCheck className="h-5 w-5 text-[#10B981]" />
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3 font-mono text-[11px]">
                      <div className="rounded-md border border-[#202B35] bg-[#111820] p-3">
                        <div className="text-[10px] text-[#94A3B8]">EMAIL GATE</div>
                        <div className="mt-1 text-[#10B981]">Human Sign-off</div>
                      </div>
                      <div className="rounded-md border border-[#202B35] bg-[#111820] p-3">
                        <div className="text-[10px] text-[#94A3B8]">READ-ONLY OPS</div>
                        <div className="mt-1 text-[#38BDF8]">Zero Mutations</div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="relative z-10 flex items-center justify-between font-mono text-[11px] text-[#94A3B8]">
                <span>MongoDB Atlas • Gemini • Brevo</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    aria-label="Show orchestration card"
                    onClick={() => setShowcaseSlide(0)}
                    className={`h-1.5 rounded-full transition-all ${
                      showcaseSlide === 0 ? "w-5 bg-[#10B981]" : "w-1.5 bg-[#475569]"
                    }`}
                  />
                  <button
                    type="button"
                    aria-label="Show governance card"
                    onClick={() => setShowcaseSlide(1)}
                    className={`h-1.5 rounded-full transition-all ${
                      showcaseSlide === 1 ? "w-5 bg-[#10B981]" : "w-1.5 bg-[#475569]"
                    }`}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Footer matching video */}
      <footer className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-6 py-4 font-mono text-[11px] text-[#94A3B8]">
        <span>© 2026 AURA Operations</span>
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
            <span>Gated Execution</span>
          </span>
          <span>Privacy Policy</span>
          <span>Support</span>
        </div>
      </footer>
    </div>
  );
}
