"use client";

import {usePublicLanguage} from "./components/marketing/PublicLanguage";
import {PublicLanguageProvider} from "./components/marketing/PublicLanguage";
import RegionalInterest from "./components/marketing/RegionalInterest";
import SchoolsBrandMark from "./components/branding/SchoolsBrandMark";
import SchoolsGoogleButton from "./components/auth/SchoolsGoogleButton";
import { beginAuthenticatedSession } from "./lib/auth/sessionGeneration";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAccount } from "./context/account-context";
import LaunchPage from "./launch/page";
import { getStoredActiveMembership } from "./lib/auth/activeMembership";


import { apiRequest, extractToken, saveAuthToken } from "./lib/platformApi";
import { setAccountId } from "./lib/sync/syncConfig";
import {
  clearStoredActiveMembership,
  setStoredActiveMembership,
} from "./lib/auth/activeMembership";
import type { UserMembership } from "./lib/auth/roleRedirect";
import { calculateStudentPrice, type StudentPricing } from "./lib/commercial/studentPricing";
import CloudPricingCards, {BranchAllowance, StudentAllowance, StudentCountField, PackageFeatures, validStudentCount, PhasedAdoptionQuotes, usePublicCloudCatalogue, type PhasedLegacyQuote} from "./components/marketing/CloudPricingCards";
import PremiumSchoolsShowcase, {PremiumHero} from "./components/marketing/PremiumSchoolsShowcase";
import CountrySelector from "./components/marketing/CountrySelector";
import RegionalPrice,{RatesCredit} from "./components/marketing/RegionalPrice";
import {DEFAULT_COUNTRY,WEST_AFRICA,readRegionalCountry,saveRegionalCountry,type RegionCountry} from "./lib/region/west-africa";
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
    return Number(plan.priceTermly || 0);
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
      maximumFractionDigits: 2,
    }).format(Number(amount || 0));
  } catch {
    return `${currency} ${Number(amount || 0).toLocaleString()}`;
  }
}

function LegacyPlanCard({plan,initialStudents,countRevision=0,onSelect,country}:{country:RegionCountry;plan:Plan;initialStudents:number;countRevision?:number;onSelect:(plan:Plan,count:number,cycle:BillingCycle)=>void}){
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

  const trial=plan.licenseModel==="trial";
  const studentPriced=!!plan.metadata?.pricing&&plan.metadata.pricing.mode!=="fixed";
  const fixedPeriods=(["termly","monthly","yearly"] as BillingCycle[]).filter(c=>planPrice(plan,c)>0);
  const [cycle,setCycle]=useState<BillingCycle>(()=>studentPriced?(plan.metadata?.pricing?.billingPeriod??"termly"):fixedPeriods[0]??"termly");
  const [count,setCount]=useState(String(trial&&plan.maxStudents!=null?Math.min(initialStudents,plan.maxStudents):initialStudents));
  useEffect(()=>setCount(String(trial&&plan.maxStudents!=null?Math.min(initialStudents,plan.maxStudents):initialStudents)),[initialStudents,countRevision,plan.maxStudents,trial]);
  const n=validStudentCount(count);
  const overLimit=n!==null&&plan.maxStudents!=null&&n>plan.maxStudents;
  const amount=n===null?null:publicAmount(plan,cycle,n);
  const priceValid=amount!==null&&Number.isFinite(amount)&&(trial||amount>0);
  const payable=priceValid&&(!studentPriced||trial||Number.isSafeInteger(amount));
  const title=publicDisplayName(plan.name,trial);
  const studentAllowance=studentPriced&&!trial?(n!==null&&!overLimit?`${n.toLocaleString()} student places`:"Select valid capacity"):plan.maxStudents==null?"No plan student limit":`Up to ${plan.maxStudents.toLocaleString()} students`;
  return <article className="ps-plan-panel ps-price-card" aria-label={tr(title)}>
    <div className="ps-price-card-head"><h3>{tr(title)}</h3><span>{tr(trial?"Free trial":"Cloud subscription")}</span></div>
    <div className="ps-price-fields">
      {tr(!trial&&(studentPriced?<div className="ps-price-field"><span>{t("Billing period")}</span><strong className="ps-price-unlimited">{tr(cycle==="termly"?"Termly Â· 4 months":cycle==="yearly"?"Yearly":"Monthly")}</strong></div>:<label className="ps-price-field"><span>{t("Billing period")}</span><select value={cycle} disabled={!fixedPeriods.length} onChange={e=>setCycle(e.target.value as BillingCycle)}>{tr(fixedPeriods.length?fixedPeriods.map(c=><option key={c} value={c}>{tr(c==="termly"?"Termly Â· 4 months":c==="yearly"?"Yearly":"Monthly")}</option>):<option value={cycle}>{t("No published price")}</option>)}</select></label>))}
      <StudentCountField label={tr(studentPriced&&!trial?"Student places":"Planned student count")} value={count} onChange={setCount} invalid={n===null||overLimit}/>
    </div>
    <div className="ps-price-total" aria-live="polite">{tr(n!==null&&!overLimit&&priceValid?<RegionalPrice amount={amount!} currency={plan.currency||"GHS"} country={country} original={formatMoney(amount!,plan.currency||"GHS")}/>:<strong>{tr(n===null||overLimit?"â€”":"Unavailable")}</strong>)}<span>{tr(trial?"Trial access":`per ${billingCycleLabel(cycle)}`)}</span></div>
    {tr(overLimit?<p className="ps-price-note" role="status">{t("This package supports up to ")}{tr(plan.maxStudents?.toLocaleString())}{t(" students.")}</p>:n===null?<p className="ps-price-note" role="status">{t("Enter a valid whole student count.")}</p>:studentPriced&&!trial&&priceValid&&!payable?<p className="ps-price-note">{t("This price is not supported by the current payment system.")}</p>:null)}
    <div className="ps-price-allowances"><StudentAllowance value={studentAllowance}/><BranchAllowance maxBranches={plan.maxBranches}/></div>
    <PackageFeatures labels={planFeatureLabels(plan)}/>
    <div className="ps-price-card-actions"><button type="button" className="ps-primary" disabled={n===null||overLimit||!payable} onClick={()=>n!==null&&onSelect(plan,n,cycle)}>{tr(trial?"Start free trial":"Choose plan")} <ArrowIcon/></button></div>
  </article>;
}

function ArrowIcon() {
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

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
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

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

export default function Home() {
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

  const session = useAccount();
  // The public website stays public in an ordinary online browser tab.
  // Installed app launches still resume an authorized saved workspace; keep
  // the existing offline browser fallback unchanged.
  const [resume] = useState(() => {
    if (typeof window === "undefined") return false;
    if (!navigator.onLine) return true;
    const installed = window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: window-controls-overlay)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    return installed && !window.location.search && Boolean(getStoredActiveMembership());
  });
  if (resume && (session.restoring || session.authenticated || session.offline)) return <LaunchPage />;
  return <PublicLanguageProvider><PublicHome /></PublicLanguageProvider>;
}
function PublicHome() {
 const {t,tr,locale,number,date:localizedDate,suggest}=usePublicLanguage();

  const [showcaseColor,setShowcaseColor]=useState("#245b9b");
  const [country,setCountry]=useState<RegionCountry>(DEFAULT_COUNTRY);
  useEffect(()=>{setCountry(readRegionalCountry());},[]);
  const chooseCountry=(next:RegionCountry)=>{setCountry(next);saveRegionalCountry(next);suggest(next);};
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [themeReady, setThemeReady] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [hasPublishedConfigurations,setHasPublishedConfigurations]=useState(false);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState("");
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("termly");
  const [initialStudentCount, setInitialStudentCount] = useState(200);
  const [phasedStudentCount,setPhasedStudentCount]=useState<number|null>(100);
  const publicCatalogue=usePublicCloudCatalogue(API_BASE_URL);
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
    if (Number.isSafeInteger(count) && count >= 1 && count <= 1000000) {setInitialStudentCount(count);setStudentCount(count);}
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

  const openPublicSignup = (plan: Plan, count: number, cycle: BillingCycle) => {
    if (!isPublicCloudPlan(plan) || (plan.maxStudents != null && count > plan.maxStudents)) return;
    setStudentCount(count);
    setBillingCycle(cycle);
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
      destination.searchParams.set("billingCycle", billingCycle);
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
  const phasedLegacyQuotes:PhasedLegacyQuote[]=phasedStudentCount===null?[]:plans.flatMap(plan=>{
    if(plan.licenseModel==="trial"||(plan.maxStudents!=null&&phasedStudentCount>plan.maxStudents))return [];
    const studentPriced=!!plan.metadata?.pricing&&plan.metadata.pricing.mode!=="fixed";
    const cycle:BillingCycle=studentPriced?(plan.metadata?.pricing?.billingPeriod??"termly"):((["termly","monthly","yearly"] as BillingCycle[]).find(c=>planPrice(plan,c)>0)??"termly");
    const amount=publicAmount(plan,cycle,phasedStudentCount);
    if(!Number.isFinite(amount)||amount<=0)return [];
    const currency=plan.currency||"GHS";
    return [{id:plan.id,name:publicDisplayName(plan.name),period:cycle==="termly"?"per term (4 months)":cycle==="monthly"?"per month":"per year",currency,amount,original:formatMoney(amount,currency)}];
  });
  return (
    <main lang={locale} dir={locale==="ar"?"rtl":"ltr"} data-eleeveon-public-theme={themeReady ? theme : undefined} style={themeReady ? {colorScheme:theme} : undefined} className="ps-site min-h-screen selection:bg-emerald-900 selection:text-white">
      <header className="ps-header">
        <div className="ps-wrap ps-header-inner">
          <div className="ps-header-brand">
            <button type="button" className="ps-brand-theme" onClick={toggleTheme} aria-label={t("Toggle light and dark mode")} aria-pressed={theme==="dark"} title={tr(theme==="dark"?"Switch to light mode":"Switch to dark mode")}><GridMark/></button>
            <Link href="/"><strong>{t("Eleeveon Schools")}</strong><small>{t("Cloud")}</small></Link>
          </div>
          <nav aria-label={t("Main navigation")} className="ps-nav">
            <a href="#growth">{t("Why Eleeveon")}</a><a href="#capabilities">{t("Academics")}</a><a href="#finance">{t("Finance")}</a><a href="#documents">{t("Documents")}</a><a href="#workspaces">{t("Experience")}</a><a href="#pricing">{t("Pricing")}</a><a href="#confidence">{t("Support")}</a>
          </nav>
          <div className="ps-header-actions">
            <CountrySelector country={country} onChange={chooseCountry}/>
            <Link href="/login" className="ps-signin">{t("Sign in ")}<ArrowIcon/></Link>
          </div>
        </div>
      </header>

      <RegionalInterest country={country}/><PremiumHero color={showcaseColor}/>
      <PremiumSchoolsShowcase color={showcaseColor} setColor={setShowcaseColor} country={country}/>

      <section id="pricing" className="ps-section ps-pricing">
        <div className="ps-wrap">
          <div className="ps-section-intro">
            <h2 className="ps-display">{t("Cloud pricing and student capacity")}</h2>
            <p>{t("Choose the number of students you plan to manage across your campuses, and see your Cloud price.")}</p>
          </div>
          <div className="ps-pricing-inclusion">
            <div><strong>{t("Four staff portals")}</strong><div className="ps-portal-tags"><span>{t("Owner")}</span><span>{t("Branch Admin")}</span><span>{t("Accountant")}</span><span>{t("Teacher")}</span></div><p>{t("Student and parent access is not part of the current public offering. Schools share reports, notices and other documents directly with families.")}</p></div>
            <div><strong>{t("Main campus + annexes")}</strong><p>{t("Manage branches under one school account and share the packageâ€™s student allowance across them. Each branch has its own workspace and records, within the published package limits.")}</p></div>
            <div className="ps-phased-adoption">
              <div><strong>{t("Set up the whole school, start with one section")}</strong><p>{t("Configure your full academic structure, including classes and subjects. If your budget is limited, enrol only the students you plan to manage first â€” for example, one primary or JHS section. Add more students later as you increase your purchased allowance.")}</p></div>
              <div className="ps-phased-examples"><span>{t("Example: a school with 300 students")}</span><div role="group" aria-label={t("Try a student allowance")}>{tr([60,100,300].map(count=><button key={count} type="button" aria-pressed={phasedStudentCount===count} onClick={()=>setPhasedStudentCount(count)}>{number(count)}{t(" places")}</button>))}</div><PhasedAdoptionQuotes count={phasedStudentCount} apiBase={API_BASE_URL} catalogue={publicCatalogue} legacy={phasedLegacyQuotes} legacyLoading={plansLoading} legacyError={!!plansError} country={country}/></div>
            </div>
          </div>
          {tr(country!==DEFAULT_COUNTRY&&<p className="ps-price-note">{t("Prices in ")}{tr(WEST_AFRICA[country].currency)}{t(" are indicative conversions. Checkout uses the published billed currency. ")}<RatesCredit/></p>)}
          <CloudPricingCards apiBase={API_BASE_URL} initialStudents={initialStudentCount} country={country} catalogue={publicCatalogue}/>
          {tr(plansLoading&&<p role="status" className="ps-price-note">{t("Loading published packagesâ€¦")}</p>)}
          {tr(plansError&&<div role="alert" className="ps-plan-panel"><p>{t("Published packages could not be loaded. Refresh this page to retry.")}</p></div>)}
          {tr(hasLegacyPlans&&<div className="ps-pricing-grid" id="published-packages" aria-label={t("Published Cloud packages")}>{tr(plans.map(plan=><LegacyPlanCard key={plan.id} plan={plan} initialStudents={initialStudentCount} country={country} onSelect={openPublicSignup}/>))}</div>)}
          {tr(!plansLoading&&!plansError&&!hasPublishedConfigurations&&!hasLegacyPlans&&<p className="ps-price-note">{t("No additional Cloud packages are currently published.")}</p>)}
          <p className="ps-price-note ps-pricing-disclaimer">{t("Prices use published package terms and are confirmed at checkout. Paid student places activate after verified payment. ")}<a href="#confidence">{t("Questions about pricing, setup or support?")}</a></p>
        </div>
      </section>

      <footer className="ps-footer">
        <div className="ps-wrap flex flex-col gap-6 py-9 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3"><GridMark/><div><strong className="text-sm">{t("Eleeveon Schools")}</strong><p className="text-xs">{t("A product of Eleeveon Systems")}</p></div></div>
          <nav aria-label={t("Footer navigation")} className="flex flex-wrap gap-5 text-sm"><a href="#growth">{t("For school owners")}</a><a href="#capabilities">{t("Reports")}</a><a href="#confidence">{t("Help & support")}</a><a href="mailto:schools@eleeveon.com">{t("schools@eleeveon.com")}</a><a href="#pricing">{t("Cloud pricing")}</a><Link href="/login">{t("Sign in")}</Link><a href="https://eleeveon.com/about">{t("About Eleeveon")}</a>{tr(themeReady&&<button type="button" className="ps-footer-appearance" onClick={toggleTheme}>{t("Appearance: ")}{tr(theme==="dark"?"Dark":"Light")}</button>)}<span>Â© {tr(currentYear)}{t(" Eleeveon Systems")}</span></nav>
        </div>
      </footer>

      {tr(signupPlan ? (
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
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#2f6fed]">{t("Create your Eleeveon owner account")}</p>
                <h2
                  id="public-signup-title"
                  className="mt-2 text-2xl font-semibold tracking-tight"
                >{t("Start with ")}{tr(publicDisplayName(signupPlan.name,signupPlan.licenseModel==="trial"))}
                </h2>
                <p className="mt-2 text-sm leading-6 text-zinc-500 dark:text-zinc-400">{t("Your selected Cloud package will be kept when creating your Owner account. Paid subscriptions require confirmed payment. You do not need to start a trial first.")}</p>
              </div>

              <button
                type="button"
                onClick={closePublicSignup}
                disabled={signupLoading}
                className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-zinc-200 text-lg dark:border-white/10"
                aria-label={t("Close account form")}
              >
                Ã—
              </button>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2 rounded-2xl bg-zinc-50 p-3 dark:bg-white/5">
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-zinc-400">{t("Package")}</span>
                <strong className="mt-1 block text-sm">{tr(publicDisplayName(signupPlan.name,signupPlan.licenseModel==="trial"))}</strong>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-zinc-400">{t("Billing")}</span>
                <strong className="mt-1 block text-sm capitalize">
                  {tr(signupPlan.licenseModel==="trial"?"Trial":billingCycle)}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] uppercase tracking-wide text-zinc-400">{t("Amount")}</span>
                <RegionalPrice className="mt-1 block text-sm" amount={publicAmount(signupPlan,billingCycle,studentCount)} currency={signupPlan.currency||"GHS"} country={country} original={formatMoney(publicAmount(signupPlan,billingCycle,studentCount),signupPlan.currency||"GHS")}/>
              </div>
            </div>

            {tr(signupPlan.licenseModel!=="trial" && signupPlan.metadata?.pricing && signupPlan.metadata.pricing.mode !== "fixed" ? (
              <div className="mt-4 rounded-2xl border border-[#2f6fed]/20 bg-[#2f6fed]/5 p-4 dark:bg-[#2f6fed]/10">
                <p className="text-xs font-semibold text-[#2f6fed]">{t("Prepaid student allowance")}</p>
                <p className="mt-1 text-2xl font-semibold">{tr(studentCount.toLocaleString())}{t(" places")}</p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{t("This is an estimate. The Owner checkout creates the payable server quotation. Registration alone does not activate paid access.")}</p>
              </div>
            ) : null)}

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5">
                <span className="text-xs font-semibold text-zinc-500">{t("Your full name")}</span>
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
                <span className="text-xs font-semibold text-zinc-500">{t("School or account name")}</span>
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
                <span className="text-xs font-semibold text-zinc-500">{t("Email address")}</span>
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
                <span className="text-xs font-semibold text-zinc-500">{t("Phone number")}</span>
                <input
                  value={signupForm.phone}
                  onChange={(event) =>
                    setSignupForm((current) => ({
                      ...current,
                      phone: event.target.value,
                    }))
                  }
                  autoComplete="tel"
                  placeholder={t("Optional")}
                  className="h-12 rounded-2xl border border-zinc-200 bg-white px-4 outline-none focus:border-[#2f6fed] dark:border-white/10 dark:bg-zinc-950"
                />
              </label>

              <label className="grid gap-1.5 sm:col-span-2">
                <span className="text-xs font-semibold text-zinc-500">{t("Create password")}</span>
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
                    {tr(showSignupPassword ? "Hide" : "Show")}
                  </button>
                </div>
              </label>
            </div>

            {tr(signupError ? (
              <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-200">
                {tr(signupError)}
              </p>
            ) : null)}

            <button
              type="button"
              onClick={() => void submitPublicSignup()}
              disabled={signupLoading}
              className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#2f6fed] px-5 text-sm font-semibold text-white transition hover:bg-[#245ed0] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {tr(signupLoading
                ? "Creating your account..."
                : Number(publicAmount(signupPlan, billingCycle, studentCount)) > 0
                  ? "Create Owner account and continue to checkout"
                  : "Create Owner account and continue")}
              {tr(!signupLoading ? <ArrowIcon /> : null)}
            </button>

            <SchoolsGoogleButton purpose="register" disabled={signupLoading || signupForm.accountName.trim().length < 2} onCredential={submitPublicSignup} />

            <p className="mt-3 text-center text-xs leading-5 text-zinc-400">{t("Already registered?")}{tr(" ")}
              <Link href="/login" className="font-semibold text-[#2f6fed]">{t("Sign in")}</Link>{tr(" ")}{t("and choose the package from your owner workspace.")}</p>
          </section>
        </div>
      ) : null)}

    </main>
  );
}