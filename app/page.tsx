"use client";

import SchoolsBrandMark from "./components/branding/SchoolsBrandMark";
import SchoolsGoogleButton from "./components/auth/SchoolsGoogleButton";
import { beginAuthenticatedSession } from "./lib/auth/sessionGeneration";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAccount } from "./context/account-context";
import { resolveSavedLaunch } from "./lib/offline/launchResolver";
import { getStoredActiveMembership } from "./lib/auth/activeMembership";


import { apiRequest, extractToken, saveAuthToken } from "./lib/platformApi";
import { setAccountId } from "./lib/sync/syncConfig";
import {
  clearStoredActiveMembership,
  setStoredActiveMembership,
} from "./lib/auth/activeMembership";
import type { UserMembership } from "./lib/auth/roleRedirect";
import { calculateStudentPrice, type StudentPricing } from "./lib/commercial/studentPricing";
import PublicPurchaseConfigurator from "./components/commercial/PublicPurchaseConfigurator";
import PremiumSchoolsShowcase, {PremiumHero} from "./components/marketing/PremiumSchoolsShowcase";
import {isPublicCloudPlan, publicFeatureKeys, publicFeatureLabel, publicDisplayName} from "./lib/commercial/publicCloudOffers";

type BillingCycle = "monthly" | "termly" | "yearly";

type PlanFeatureKey =
  | "offlineSync"
  | "cloudBackup"
  | "reports"
  | "finance"
  | "attendance"
  | "identityCards"
  | "identitySafety"
  | "transport"
  | "schoolWebsites"
  | "communications"
  | "calendarScheduling"
  | "parentPortal"
  | "studentPortal"
  | "teacherPortal"
  | "advancedAnalytics"
  | "apiAccess"
  | string;

type Plan = {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  currency?: string | null;
  priceMonthly?: number;
  priceTermly?: number;
  priceYearly?: number;
  priceOneTime?: number | null;
  deploymentMode?: string;
  licenseModel?: string;
  availableAcquisitionModes?: string[] | null;
  maxSchools?: number | null;
  maxBranches?: number | null;
  maxUsers?: number | null;
  maxStudents?: number | null;
  maxTeachers?: number | null;
  maxStorageMb?: number | null;

  offlineSync?: boolean;
  cloudBackup?: boolean;
  reports?: boolean;
  finance?: boolean;
  attendance?: boolean;
  identityCards?: boolean;
  identitySafety?: boolean;
  transport?: boolean;
  schoolWebsites?: boolean;
  communications?: boolean;
  calendarScheduling?: boolean;
  parentPortal?: boolean;
  studentPortal?: boolean;
  teacherPortal?: boolean;
  advancedAnalytics?: boolean;
  apiAccess?: boolean;

  features?: PlanFeatureKey[] | null;
  metadata?: {
    featureFlags?: Record<string, boolean>;
    featureKeys?: PlanFeatureKey[];
    recommended?: boolean;
    pricing?: StudentPricing;
    publicVisible?: boolean;
    visibility?: "public" | "private";
    badge?: string | null;
    displayOrder?: number | null;
    [key: string]: unknown;
  } | null;

  active?: boolean;
};

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  "http://localhost:4000"
).replace(/\/$/, "");

function normalizePlans(payload: unknown): Plan[] {
  if (Array.isArray(payload)) return payload as Plan[];

  if (payload && typeof payload === "object") {
    const value = payload as Record<string, unknown>;

    for (const key of ["plans", "data", "items", "results"]) {
      if (Array.isArray(value[key])) return value[key] as Plan[];
    }
  }

  return [];
}

function planFeatureEnabled(plan: Plan, key: PlanFeatureKey): boolean {
  const topLevel = plan[key as keyof Plan];

  if (typeof topLevel === "boolean") {
    return topLevel;
  }

  const metadataFlag = plan.metadata?.featureFlags?.[key];
  if (typeof metadataFlag === "boolean") {
    return metadataFlag;
  }

  return Array.isArray(plan.features) && plan.features.includes(key);
}

function planFeatureLabels(plan: Plan): string[] {
  return publicFeatureKeys().filter(key=>planFeatureEnabled(plan,key)).map(key=>publicFeatureLabel(key)!);
}

function planPrice(plan: Plan, cycle: BillingCycle): number {
  if (cycle === "yearly") return Number(plan.priceYearly || 0);

  if (cycle === "termly") {
    const configured = Number(plan.priceTermly || 0);
    return configured > 0
      ? configured
      : Number(plan.priceMonthly || 0) * 4;
  }

  return Number(plan.priceMonthly || 0);
}

function publicAmount(plan: Plan, cycle: BillingCycle, students: number): number {
  if (plan.licenseModel === "trial") return 0;
  const pricing = plan.metadata?.pricing;
  if (pricing && pricing.mode !== "fixed") return calculateStudentPrice(pricing, students) ?? 0;
  return planPrice(plan, cycle);
}

function billingCycleLabel(cycle: BillingCycle): string {
  if (cycle === "termly") return "4 months";
  if (cycle === "yearly") return "year";
  return "month";
}

function stringIdOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const parsed = String(value).trim();
  return parsed || null;
}

function normalizeRegistrationMembership(
  value: UserMembership,
): UserMembership {
  const source = value as any;
  const branchId = stringIdOrNull(
    source.branchId || source.schoolBranchId || source.branch?.id,
  );

  return {
    ...value,
    id:
      stringIdOrNull(source.id) ||
      `membership-${source.role}-${Date.now()}`,
    accountId: stringIdOrNull(source.accountId),
    schoolId: stringIdOrNull(source.schoolId || source.school?.id),
    branchId,
    schoolBranchId: branchId,
    teacherId: stringIdOrNull(source.teacherId || source.teacher?.id),
    studentId: stringIdOrNull(source.studentId || source.student?.id),
    parentId: stringIdOrNull(source.parentId || source.parent?.id),
    active: source.active !== false,
  };
}

function formatMoney(amount: number, currency = "GHS"): string {
  try {
    return new Intl.NumberFormat("en-GH", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(Number(amount || 0));
  } catch {
    return `${currency} ${Number(amount || 0).toLocaleString()}`;
  }
}

function PlanLimit({
  value,
  label,
}: {
  value?: number | null;
  label: string;
}) {
  return (
    <div className="rounded-2xl bg-zinc-50 px-3 py-3 dark:bg-white/5">
      <strong className="block text-sm font-semibold">
        {value == null ? "Flexible" : value.toLocaleString()}
      </strong>
      <span className="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">
        {label}
      </span>
    </div>
  );
}

function ArrowIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="h-4 w-4"
      fill="none"
    >
      <path
        d="M4 10h11M11 6l4 4-4 4"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GridMark() {
  return (
    <span
      aria-hidden="true"
      className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-zinc-200 dark:bg-black dark:ring-white/10"
    >
      <SchoolsBrandMark size={40} className="h-full w-full object-contain" />
    </span>
  );
}


type ThemeMode = "light" | "dark";

function ThemeToggle({
  theme,
  onToggle,
}: {
  theme: ThemeMode;
  onToggle: () => void;
}) {
  const dark = theme === "dark";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-zinc-200 bg-white text-zinc-700 transition hover:-translate-y-0.5 hover:bg-zinc-50 dark:border-white/15 dark:bg-white/5 dark:text-zinc-100 dark:hover:bg-white/10"
    >
      {dark ? (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
          <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.7" />
          <path
            d="M12 2.75v2M12 19.25v2M21.25 12h-2M4.75 12h-2M18.54 5.46l-1.42 1.42M6.88 17.12l-1.42 1.42M18.54 18.54l-1.42-1.42M6.88 6.88 5.46 5.46"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none">
          <path
            d="M20.25 15.1A8.3 8.3 0 0 1 8.9 3.75 8.5 8.5 0 1 0 20.25 15.1Z"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
}

export default function Home() {
  const session = useAccount();
  const [resume, setResume] = useState(false);
  useEffect(() => {
    if (!navigator.onLine) {
      setResume(true);
      return;
    }
    // A normal bare-origin bookmark or browser tab should resume the workspace.
    // Explicit public/pricing query links retain their original behavior.
    if (!window.location.search && getStoredActiveMembership()) setResume(true);
  }, []);
  useEffect(() => {
    if (!resume || session.restoring) return;
    if (!session.authenticated || !session.user) {
      if (!navigator.onLine) window.location.replace("/launch");
      return;
    }
    const choice = resolveSavedLaunch({
      accountId: session.accountId, user: session.user, account: session.account,
      verifiedOffline: session.offline,
    });
    if (choice) setStoredActiveMembership(choice.membership);
    window.location.replace(choice?.route || "/select-role");
  }, [resume, session.authenticated, session.restoring, session.user, session.accountId, session.account, session.offline]);
  if (resume && (session.restoring || session.authenticated)) return <main role="status" style={{minHeight:"100dvh",display:"grid",placeItems:"center"}}>Opening Eleeveon Schools…</main>;
  return <PublicHome />;
}
function PublicHome() {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [themeReady, setThemeReady] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [hasPublishedConfigurations,setHasPublishedConfigurations]=useState(false);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState("");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("termly");
  const [studentCount, setStudentCount] = useState(200);
  const [signupPlan, setSignupPlan] = useState<Plan | null>(null);
  const [signupLoading, setSignupLoading] = useState(false);
  const [signupError, setSignupError] = useState("");
  const [showSignupPassword, setShowSignupPassword] = useState(false);
  const [signupForm, setSignupForm] = useState({
    fullName: "",
    accountName: "",
    email: "",
    phone: "",
    password: "",
  });

  // Preserve a quantity chosen on another Eleeveon public page.
  useEffect(() => {
    const count = Number(new URLSearchParams(window.location.search).get("students"));
    if (Number.isSafeInteger(count) && count >= 1 && count <= 1000000) setStudentCount(count);
  }, []);

  useEffect(() => {
    let saved: string | null = null;
    try { saved = window.localStorage.getItem("eleeveon-public-theme"); } catch {}
    const initial: ThemeMode =
      saved === "dark" || saved === "light"
        ? saved
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";

    setTheme(initial);
    setThemeReady(true);
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadPlans = async () => {
      try {
        setPlansLoading(true);
        setPlansError("");

        const response = await fetch(`${API_BASE_URL}/billing/plans`, {
          headers: {
            Accept: "application/json",
          },
          cache: "no-store",
        });

        const text = await response.text();
        let payload: unknown = null;

        try {
          payload = text ? JSON.parse(text) : null;
        } catch {
          payload = text;
        }

        if (!response.ok) {
          const message =
            payload &&
            typeof payload === "object" &&
            "message" in payload
              ? String((payload as { message?: unknown }).message || "")
              : "";

          throw new Error(
            message || `Unable to load plans (${response.status}).`,
          );
        }

        const activePlans = normalizePlans(payload)
          .filter(isPublicCloudPlan)
          .sort((a, b) => {
            const aOrder = Number(a.metadata?.displayOrder ?? 999);
            const bOrder = Number(b.metadata?.displayOrder ?? 999);

            if (aOrder !== bOrder) return aOrder - bOrder;

            return (
              Number(a.priceMonthly || 0) -
              Number(b.priceMonthly || 0)
            );
          });

        if (!cancelled) {
          setHasPublishedConfigurations(activePlans.some(plan=>plan.metadata?.publicCommercialConfigured===true));
          setPlans(activePlans.filter(plan=>plan.metadata?.publicCommercialConfigured!==true));
        }
      } catch (error) {
        if (!cancelled) {
          setPlansError(
            error instanceof Error
              ? error.message
              : "Unable to load subscription plans.",
          );
        }
      } finally {
        if (!cancelled) {
          setPlansLoading(false);
        }
      }
    };

    void loadPlans();

    return () => {
      cancelled = true;
    };
  }, []);

  const toggleTheme = () => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    try { window.localStorage.setItem("eleeveon-public-theme", next); } catch {}
    setTheme(next);
  };

  const openPublicSignup = (plan: Plan) => {
    if (!isPublicCloudPlan(plan) || (plan.licenseModel!=="trial" && plan.maxStudents != null && studentCount > plan.maxStudents)) return;
    setSignupError("");
    setSignupPlan(plan);
  };

  const closePublicSignup = () => {
    if (signupLoading) return;
    setSignupPlan(null);
    setSignupError("");
  };

  const submitPublicSignup = async (googleCredential?: string) => {
    if (!signupPlan || signupLoading) return;
    // Public signup markets Cloud subscriptions and published trials only.
    if (!isPublicCloudPlan(signupPlan) || (signupPlan.licenseModel!=="trial" && signupPlan.maxStudents != null && studentCount > signupPlan.maxStudents)) {
      setSignupError("This package cannot be selected through public registration.");
      return;
    }

    if (!googleCredential && !signupForm.fullName.trim()) {
      setSignupError("Enter your full name.");
      return;
    }

    if (!signupForm.accountName.trim()) {
      setSignupError("Enter the school or account name.");
      return;
    }

    if (!googleCredential && !signupForm.email.trim()) {
      setSignupError("Enter your email address.");
      return;
    }

    if (!googleCredential && signupForm.password.trim().length < 6) {
      setSignupError("Password must be at least 6 characters.");
      return;
    }

    try {
      setSignupLoading(true);
      setSignupError("");

      const response = await apiRequest<{
        token?: string;
        accessToken?: string;
        access_token?: string;
        user: {
          id: string;
          accountId: string;
          email: string;
          role: string;
          fullName?: string;
          name?: string;
          memberships?: UserMembership[];
        };
        memberships?: UserMembership[];
        account?: {
          id: string;
          name: string;
        } | null;
      }>(googleCredential ? "/auth/google/register" : "/auth/register", {
        method: "POST",
        body: JSON.stringify({
          ...(googleCredential ? { credential: googleCredential } : {
            fullName: signupForm.fullName.trim(), email: signupForm.email.trim().toLowerCase(), password: signupForm.password,
          }),
          phone: signupForm.phone.trim() || undefined,
          accountName: signupForm.accountName.trim(),
          selectedPlanId: signupPlan.id,
          selectedBillingCycle: billingCycle,
        }),
      });

      if (!response.user?.accountId) {
        throw new Error(
          "Account created, but no account ID was returned.",
        );
      }

      const token = extractToken(response);

      if (!token) {
        throw new Error(
          "Account created, but no login token was returned.",
        );
      }

      const memberships = (
        response.user.memberships ||
        response.memberships ||
        []
      )
        .filter((membership) => membership.active !== false)
        .map(normalizeRegistrationMembership);

      const userToStore = {
        ...response.user,
        memberships,
        userMemberships: memberships,
      };

      const accountToStore = response.account
        ? {
            ...response.account,
            memberships,
            userMemberships: memberships,
          }
        : {
            id: response.user.accountId,
            name: signupForm.accountName.trim(),
            memberships,
            userMemberships: memberships,
          };

      beginAuthenticatedSession();
      clearStoredActiveMembership();
      saveAuthToken(token);
      setAccountId(response.user.accountId);

      const storageValues: Record<string, unknown> = {
        eleeveon_auth_user: userToStore,
        eleeveon_auth_account: accountToStore,
        eleeveon_account_user: userToStore,
        eleeveon_account_info: accountToStore,
        eleeveon_user_memberships: memberships,
        user: userToStore,
        account: accountToStore,
      };

      for (const [key, value] of Object.entries(storageValues)) {
        window.localStorage.setItem(key, JSON.stringify(value));
      }

      window.sessionStorage.setItem(
        "eleeveon_auth_user",
        JSON.stringify(userToStore),
      );
      window.sessionStorage.setItem(
        "eleeveon_auth_account",
        JSON.stringify(accountToStore),
      );
      window.sessionStorage.setItem(
        "eleeveon_user_memberships",
        JSON.stringify(memberships),
      );

      const ownerMembership =
        memberships.find((membership) =>
          ["super_admin", "owner"].includes(
            String(membership.role || ""),
          ),
        ) ||
        memberships[0] || {
          id: `owner-${response.user.id}`,
          accountId: response.user.accountId,
          role: "super_admin",
          active: true,
        };

      setStoredActiveMembership(ownerMembership as UserMembership);

      const destination = new URL(
        "/owner/subscription",
        window.location.origin,
      );

      destination.searchParams.set("planId", signupPlan.id);
      if (signupPlan.licenseModel === "trial") {
        window.location.replace(new URL("/owner", window.location.origin).toString());
        return;
      }
      destination.searchParams.set("billingCycle", signupPlan.metadata?.pricing?.billingPeriod || billingCycle);
      destination.searchParams.set("students", String(studentCount));
      destination.searchParams.set("checkout", "1");
      destination.searchParams.set("source", "public-pricing");

      window.location.replace(destination.toString());
    } catch (error) {
      setSignupError(
        error instanceof Error
          ? error.message
          : "Unable to create your account.",
      );
    } finally {
      setSignupLoading(false);
    }
  };

  const hasLegacyPlans=plans.length>0;
  return (
    <main data-eleeveon-public-theme={themeReady ? theme : undefined} style={themeReady ? {colorScheme:theme} : undefined} className="ps-site min-h-screen selection:bg-emerald-900 selection:text-white">
      <header className="ps-header">
        <div className="ps-wrap ps-header-inner">
          <Link href="/" className="ps-header-brand">
            <GridMark/><div><strong>Eleeveon Schools</strong><small>Cloud</small></div>
          </Link>
          <nav aria-label="Main navigation" className="ps-nav">
            <a href="#growth">Why Eleeveon</a><a href="#capabilities">Academics</a><a href="#workspaces">Experience</a><a href="#pricing">Pricing</a>
          </nav>
          <div className="ps-header-actions">
            {themeReady?<ThemeToggle theme={theme} onToggle={toggleTheme}/>:<span className="block h-10 w-10" aria-hidden="true"/>}
            <Link href="/login" className="ps-signin">Sign in <ArrowIcon/></Link>
          </div>
        </div>
      </header>

      <PremiumHero/>
      <PremiumSchoolsShowcase/>

      <section id="pricing" className="ps-section ps-pricing">
        <div className="ps-wrap">
          <div className="ps-section-intro">
            <h2 className="ps-display">A Cloud plan for your school.</h2>
            <p>Choose your student capacity and available subscription period. Explore published prices and trial options, then continue through the existing secure account and payment flow.</p>
          </div>
          <PublicPurchaseConfigurator apiBase={API_BASE_URL} cloudOnly/>
          {plansLoading&&<p role="status" className="mt-5 text-sm">Loading current Cloud packages…</p>}
          {plansError&&<div role="alert" className="ps-plan-panel mt-5"><p>Cloud packages could not be loaded. Try refreshing this page or sign in to your Owner workspace.</p></div>}
          {hasLegacyPlans&&<>
            <h3 id="published-packages" className="mt-12 text-2xl font-semibold tracking-tight">Published Cloud packages</h3>
            <div className="ps-plan-panel mt-5 grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor="school-student-count" className="block text-sm font-semibold">Student places</label>
                <p className="mt-1 text-sm">Choose your school’s required capacity.</p>
                <div className="mt-3 flex max-w-sm items-center gap-2">
                  <button type="button" aria-label="Remove ten student places" onClick={()=>setStudentCount(n=>Math.max(1,n-10))} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border text-xl">−</button>
                  <input id="school-student-count" className="h-11 min-w-0 flex-1 rounded-lg border bg-white px-3 text-zinc-950 dark:bg-zinc-900 dark:text-white"
                    inputMode="numeric" type="number" min={1} max={1000000} step={1} value={studentCount} onChange={e=>{const value=Number(e.target.value);if(Number.isSafeInteger(value)&&value>=1&&value<=1000000)setStudentCount(value);}}/>
                  <button type="button" aria-label="Add ten student places" onClick={()=>setStudentCount(n=>Math.min(1000000,n+10))} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border text-xl">+</button>
                </div>
              </div>
              <div>
                <span className="block text-sm font-semibold">Billing period</span>
                <div className="ps-segments mt-3" aria-label="Billing period">
                  {(["termly","monthly","yearly"] as BillingCycle[]).map(cycle=><button key={cycle} type="button" aria-pressed={billingCycle===cycle} onClick={()=>setBillingCycle(cycle)}>{cycle==="termly"?"Termly · 4 months":cycle==="yearly"?"Yearly":"Monthly"}</button>)}
                </div>
                <p className="text-xs">Student-priced packages may have a fixed published billing period.</p>
              </div>
            </div>
            <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {plans.map(plan=>{
                const trial=plan.licenseModel==="trial";
                const amount=publicAmount(plan,billingCycle,studentCount);
                const overLimit=!trial&&plan.maxStudents!=null&&studentCount>plan.maxStudents;
                const available=trial||(Number.isFinite(amount)&&amount>0);
                const title=publicDisplayName(plan.name,trial);
                const features=planFeatureLabels(plan);
                const perStudent=plan.metadata?.pricing&&plan.metadata.pricing.mode!=="fixed";
                return <article key={plan.id} className="ps-plan-panel flex flex-col">
                  <h4 className="text-xl font-semibold">{title}</h4>
                  <p className="mt-3 text-sm">{trial?"Try the Cloud experience with a published trial.":"A Cloud subscription for your school’s everyday work."}</p>
                  <div className="mt-5">
                    <strong className="text-3xl font-semibold tracking-tight">{overLimit?"Over capacity":available?formatMoney(amount,plan.currency||"GHS"):"Pricing unavailable"}</strong>
                    {available&&!overLimit&&<span className="ml-2 text-xs">{trial?"trial access":perStudent?`/ ${plan.metadata?.pricing?.billingPeriod||"termly"}`:`/ ${billingCycleLabel(billingCycle)}`}</span>}
                  </div>
                  <div className="mt-5 grid grid-cols-2 gap-2">
                    <PlanLimit value={plan.maxStudents} label="student places"/>
                    <PlanLimit value={plan.maxBranches} label="branches"/>
                  </div>
                  {features.length>0&&<ul className="ps-benefits !mt-5">{features.map(feature=><li key={feature}>{feature}</li>)}</ul>}
                  <div className="mt-auto pt-6">
                    <button type="button" className="ps-primary w-full disabled:cursor-not-allowed disabled:opacity-50" disabled={overLimit||!available} onClick={()=>openPublicSignup(plan)}>
                      {overLimit?"Exceeds published capacity":!available?"Pricing not available":trial?"Start free trial":"Choose plan"} <ArrowIcon/>
                    </button>
                  </div>
                </article>;
              })}
            </div>
            <p className="mt-4 text-sm">Prices are indicative until confirmed by the existing server checkout. Student allowance activates only after the backend verifies payment.</p>
          </>}
          {!plansLoading&&!plansError&&!hasPublishedConfigurations&&!hasLegacyPlans&&<p className="ps-plan-panel mt-5">No additional Cloud packages are currently published. Check the configuration options above or sign in to your existing account.</p>}
          <div className="ps-plan-panel mt-10 flex flex-wrap items-center justify-between gap-4">
            <div><h3 className="text-xl font-semibold">Already using Eleeveon Schools?</h3><p className="mt-2 text-sm">Open the workspace you know.</p></div>
            <Link className="ps-secondary" href="/login">Sign in <ArrowIcon/></Link>
          </div>
        </div>
      </section>

      <footer className="ps-footer">
        <div className="ps-wrap flex flex-col gap-6 py-9 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3"><GridMark/><div><strong className="text-sm">Eleeveon Schools</strong><p className="text-xs">A product of Eleeveon Systems</p></div></div>
          <nav aria-label="Footer navigation" className="flex flex-wrap gap-5 text-sm"><a href="#growth">For school owners</a><a href="#capabilities">Reports</a><a href="#confidence">Confidence &amp; support</a><a href="#pricing">Cloud pricing</a><Link href="/login">Sign in</Link><a href="https://eleeveon.com/#about">About Eleeveon</a><span>© {currentYear} Eleeveon Systems</span></nav>
        </div>
      </footer>

      {signupPlan ? (
        <div
          className="fixed inset-0 z-100 flex items-end justify-center bg-zinc-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-labelledby="public-signup-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closePublicSignup();
          }}
        >
          <section className="max-h-[94dvh] w-full overflow-auto rounded-t-[30px] border border-zinc-200 bg-white p-5 shadow-2xl sm:max-w-xl sm:rounded-[30px] sm:p-7 dark:border-white/10 dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-5">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2f6fed]">
                  Create your Eleeveon owner account
                </p>
                <h2
                  id="public-signup-title"
                  className="mt-2 text-2xl font-semibold tracking-tight"
                >
                  Start with {publicDisplayName(signupPlan.name,signupPlan.licenseModel==="trial")}
                </h2>
                <p className="mt-2 text-sm leading-6 text-zinc-500 dark:text-zinc-400">
                  Your selected Cloud package will be kept when creating your Owner account. Paid subscriptions require confirmed payment. You do not need to start a trial first.
                </p>
              </div>

              <button
                type="button"
                onClick={closePublicSignup}
                disabled={signupLoading}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-zinc-200 text-lg dark:border-white/10"
                aria-label="Close account form"
              >
                ×
              </button>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-zinc-50 p-3 dark:bg-white/5">
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-zinc-400">
                  Package
                </span>
                <strong className="mt-1 block text-sm">{publicDisplayName(signupPlan.name,signupPlan.licenseModel==="trial")}</strong>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-zinc-400">
                  Billing
                </span>
                <strong className="mt-1 block text-sm capitalize">
                  {signupPlan.licenseModel==="trial"?"Trial":signupPlan.metadata?.pricing?.billingPeriod || billingCycle}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-zinc-400">
                  Amount
                </span>
                <strong className="mt-1 block text-sm">
                  {formatMoney(
                    publicAmount(signupPlan, billingCycle, studentCount),
                    signupPlan.currency || "GHS",
                  )}
                </strong>
              </div>
            </div>

            {signupPlan.licenseModel!=="trial" && signupPlan.metadata?.pricing && signupPlan.metadata.pricing.mode !== "fixed" ? (
              <div className="mt-4 rounded-2xl border border-[#2f6fed]/20 bg-[#2f6fed]/5 p-4 dark:bg-[#2f6fed]/10">
                <p className="text-xs font-semibold text-[#2f6fed]">Prepaid student allowance</p>
                <p className="mt-1 text-2xl font-semibold">{studentCount.toLocaleString()} places</p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">This is an estimate. The Owner checkout creates the payable server quotation. Registration alone does not activate paid access.</p>
              </div>
            ) : null}

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5">
                <span className="text-xs font-semibold text-zinc-500">
                  Your full name
                </span>
                <input
                  value={signupForm.fullName}
                  onChange={(event) =>
                    setSignupForm((current) => ({
                      ...current,
                      fullName: event.target.value,
                    }))
                  }
                  autoComplete="name"
                  className="h-12 rounded-2xl border border-zinc-200 bg-white px-4 outline-none focus:border-[#2f6fed] dark:border-white/10 dark:bg-zinc-950"
                />
              </label>

              <label className="grid gap-1.5">
                <span className="text-xs font-semibold text-zinc-500">
                  School or account name
                </span>
                <input
                  value={signupForm.accountName}
                  onChange={(event) =>
                    setSignupForm((current) => ({
                      ...current,
                      accountName: event.target.value,
                    }))
                  }
                  autoComplete="organization"
                  className="h-12 rounded-2xl border border-zinc-200 bg-white px-4 outline-none focus:border-[#2f6fed] dark:border-white/10 dark:bg-zinc-950"
                />
              </label>

              <label className="grid gap-1.5">
                <span className="text-xs font-semibold text-zinc-500">
                  Email address
                </span>
                <input
                  type="email"
                  value={signupForm.email}
                  onChange={(event) =>
                    setSignupForm((current) => ({
                      ...current,
                      email: event.target.value,
                    }))
                  }
                  autoComplete="email"
                  className="h-12 rounded-2xl border border-zinc-200 bg-white px-4 outline-none focus:border-[#2f6fed] dark:border-white/10 dark:bg-zinc-950"
                />
              </label>

              <label className="grid gap-1.5">
                <span className="text-xs font-semibold text-zinc-500">
                  Phone number
                </span>
                <input
                  value={signupForm.phone}
                  onChange={(event) =>
                    setSignupForm((current) => ({
                      ...current,
                      phone: event.target.value,
                    }))
                  }
                  autoComplete="tel"
                  placeholder="Optional"
                  className="h-12 rounded-2xl border border-zinc-200 bg-white px-4 outline-none focus:border-[#2f6fed] dark:border-white/10 dark:bg-zinc-950"
                />
              </label>

              <label className="grid gap-1.5 sm:col-span-2">
                <span className="text-xs font-semibold text-zinc-500">
                  Create password
                </span>
                <div className="relative">
                  <input
                    type={showSignupPassword ? "text" : "password"}
                    value={signupForm.password}
                    onChange={(event) =>
                      setSignupForm((current) => ({
                        ...current,
                        password: event.target.value,
                      }))
                    }
                    autoComplete="new-password"
                    className="h-12 w-full rounded-2xl border border-zinc-200 bg-white px-4 pr-14 outline-none focus:border-[#2f6fed] dark:border-white/10 dark:bg-zinc-950"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setShowSignupPassword((current) => !current)
                    }
                    className="absolute right-1.5 top-1.5 h-9 rounded-xl px-3 text-xs font-semibold text-zinc-500"
                  >
                    {showSignupPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </label>
            </div>

            {signupError ? (
              <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200">
                {signupError}
              </p>
            ) : null}

            <button
              type="button"
              onClick={() => void submitPublicSignup()}
              disabled={signupLoading}
              className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#2f6fed] px-5 text-sm font-semibold text-white transition hover:bg-[#245ed0] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {signupLoading
                ? "Creating your account..."
                : Number(publicAmount(signupPlan, billingCycle, studentCount)) > 0
                  ? "Create Owner account and continue to checkout"
                  : "Create Owner account and continue"}
              {!signupLoading ? <ArrowIcon /> : null}
            </button>

            <SchoolsGoogleButton purpose="register" disabled={signupLoading || signupForm.accountName.trim().length < 2} onCredential={submitPublicSignup} />

            <p className="mt-3 text-center text-xs leading-5 text-zinc-400">
              Already registered?{" "}
              <Link href="/login" className="font-semibold text-[#2f6fed]">
                Sign in
              </Link>{" "}
              and choose the package from your owner workspace.
            </p>
          </section>
        </div>
      ) : null}

    </main>
  );
}