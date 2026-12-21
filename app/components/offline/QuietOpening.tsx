import SchoolsBrandMark from "../branding/SchoolsBrandMark";

/** One stationary surface across database, session and role initialization.
 * Progress, errors and recovery actions remain available for actual work. */
export default function QuietOpening() {
  return (
    <div role="status" aria-label="Opening Eleeveon Schools" style={{
      display: "grid", placeItems: "center", minHeight: "100dvh",
      background: "var(--bg, #f8fafc)",
    }}>
      <SchoolsBrandMark size={64} />
    </div>
  );
}
