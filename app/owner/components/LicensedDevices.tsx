"use client";

import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../lib/platformApi";
import { getSessionGeneration, isSessionGenerationCurrent, subscribeToSessionGeneration } from "../../lib/auth/sessionGeneration";

type Installation = { deviceId: string; name: string | null; platform: string | null; appVersion: string | null;
  deviceStatus: string | null; activationStatus: string | null; firstSeenAt: string | null; lastSeenAt: string | null;
  revoked: boolean; canRelease: boolean };
type License = { id: string; edition: string | null; status: string; entitledVersion: string;
  deviceLimit: number | null; activationLimit: number | null; activeDevices: number; activeActivations: number; installations: Installation[] };
type Inventory = { accountId: string; licenses: License[] };
const label = (s: string | null) => (s || "not registered").replace(/_/g, " ");
const formatDate = (s: string | null) => s && Number.isFinite(Date.parse(s)) ? new Date(s).toLocaleString() : "Not recorded";

export default function LicensedDevices({ accountId }: { accountId: string }) {
  const [inventory, setInventory] = useState<Inventory | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [current, setCurrent] = useState<string | null>(null);
  const sequence = useRef(0);
  const inFlight = useRef(false);
  const openingGeneration = useRef<number | null>(null);
  const [invalidated, setInvalidated] = useState(false);
  useEffect(() => {
    // A browser installation identifier is not hardware identity. Do not create one just to view inventory.
    try { setCurrent(localStorage.getItem("eleeveon_independent_installation_id_v1")); } catch { setCurrent(null); }
    openingGeneration.current = getSessionGeneration();
    setInvalidated(false);
    const invalidate = () => {
      sequence.current++; setInventory(null); setBusy(false); setInvalidated(true); setNotice(""); setError("");
    };
    const unsubscribe = subscribeToSessionGeneration(invalidate);
    const storageChanged = () => {
      if (openingGeneration.current !== null && !isSessionGenerationCurrent(openingGeneration.current)) invalidate();
    };
    window.addEventListener("storage", storageChanged);
    return () => { sequence.current++; openingGeneration.current = null; unsubscribe(); window.removeEventListener("storage", storageChanged); };
  }, []);

  async function run(release?: { licenseId: string; deviceId: string }) {
    if (inFlight.current) return;
    const generation = openingGeneration.current;
    if (generation === null || !isSessionGenerationCurrent(generation) || invalidated) return;
    const request = ++sequence.current;
    const stillCurrent = () => request === sequence.current && isSessionGenerationCurrent(generation);
    inFlight.current = true;
    setBusy(true); setError(""); setNotice(""); setInventory(null);
    let released = false;
    try {
      if (release) {
        const result = await apiRequest<{ deactivated: boolean; licenseId: string; deviceId: string }>("/licenses/deactivate", {
          method: "POST", body: JSON.stringify(release),
        });
        if (!stillCurrent()) return;
        if (!result.deactivated || result.licenseId !== release.licenseId || result.deviceId !== release.deviceId) throw new Error("Release could not be confirmed. Refresh before trying again.");
        released = true;
      }
      const data = await apiRequest<Inventory>("/licenses/owned-devices", { cache: "no-store" });
      if (!stillCurrent()) return;
      if (data.accountId !== accountId || !Array.isArray(data.licenses)) throw new Error("Device inventory account mismatch.");
      setInventory(data);
      if (released) setNotice("Slot released on the server. Previously issued offline certificates may still be valid.");
    } catch (e) {
      if (stillCurrent()) setError(released ? "Slot release was confirmed, but refreshing the inventory failed. Reload before further changes." : e instanceof Error ? e.message : "Device request failed.");
    } finally {
      inFlight.current = false;
      if (stillCurrent()) setBusy(false);
    }
  }

  function release(license: License, installation: Installation) {
    if (!installation.canRelease || installation.revoked || installation.deviceId === current || busy) return;
    if (!window.confirm("Release this installation's server-side activation slot? First ensure all pending work on that device has been backed up or synchronized. This does not erase local records or immediately revoke a certificate on an offline device. An eligible device may be activated again.")) return;
    void run({ licenseId: license.id, deviceId: installation.deviceId });
  }

  return <section className="ba-list" aria-label="Licensed Independent devices">
    <div className="ba-slim-notice">
      <h3>Licensed devices</h3>
      <p>Review registered Independent browser installations and release unused slots. This management action requires an internet connection. It does not remove any school records.</p>
      <button className="billing-package-action" type="button" disabled={busy || invalidated} onClick={() => void run()}>{busy ? "Contacting services…" : inventory ? "Refresh devices" : "Load devices"}</button>
      {invalidated && <p role="alert">Session changed. Reopen the licensed devices view.</p>}
      {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    </div>
    {inventory && inventory.licenses.length === 0 && <p className="ba-slim-notice">No Eleeveon Schools perpetual licenses found for this account. Cloud session devices are not listed here.</p>}
    {inventory?.licenses.map(license => <div key={license.id} className="ba-list">
      <article className="billing-row"><span className="billing-row-main">
        <strong>{label(license.edition)} · {label(license.status)}</strong>
        <small>Version {license.entitledVersion} · Devices {license.activeDevices} / {license.deviceLimit ?? "Unlimited"} · Activations {license.activeActivations} / {license.activationLimit ?? "Unlimited"}</small>
      </span></article>
      {license.installations.length === 0 && <p className="ba-slim-notice">No registered installations.</p>}
      {license.installations.map(installation => <article className="billing-row" key={installation.deviceId}>
        <span className="billing-row-main" style={{ overflowWrap: "anywhere" }}>
          <strong>{installation.name || "Unnamed installation"}{installation.deviceId === current ? " (this browser)" : ""}</strong>
          <small>{installation.platform || "Unknown platform"} · Version {installation.appVersion || "unknown"}</small>
          <small>Device: {installation.revoked ? "revoked" : label(installation.deviceStatus)} · Activation: {label(installation.activationStatus)}</small>
          <em>Last contact: {formatDate(installation.lastSeenAt)} · ID: {installation.deviceId}</em>
          {installation.canRelease && !installation.revoked && installation.deviceId !== current && <button type="button" className="billing-package-action" disabled={busy} onClick={() => release(license, installation)}>Release slot</button>}
          {installation.deviceId === current && <small>Manage this browser's slot from another authorized installation.</small>}
        </span>
      </article>)}
    </div>)}
  </section>;
}
