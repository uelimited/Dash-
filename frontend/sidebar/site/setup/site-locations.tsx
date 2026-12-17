"use client";

import dynamic from "next/dynamic";
import { useRef, useState, type FormEvent } from "react";
import { ExternalLink, MapPin, Maximize2, X } from "lucide-react";
import type { PageProps } from "@/sidebar/page-navigation";
import { SectionTitle } from "@/components/shared/page-ui";
import { parseSitePin, siteDistanceKm, siteLocationFields, siteLocationKeys, type SiteLocationKey, type SiteLocations, type SitePin } from "@/lib/site-locations";

const LocationMap = dynamic(() => import("./location-map"), {
  ssr: false,
  loading: () => <div className="site-location-map site-location-loading" role="status">Loading map…</div>,
});

const emptyPins: SiteLocations = {};
const coordinates = (pin: SitePin) => `${pin.lat},${pin.lng}`;

function directions(from: SitePin, to: SitePin) {
  const params = new URLSearchParams({ api: "1", origin: coordinates(from), destination: coordinates(to), travelmode: "driving" });
  return `https://www.google.com/maps/dir/?${params}`;
}

function distanceLabel(km: number) {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

export default function SiteLocationsPanel({ p, saveProject }: Pick<PageProps, "p" | "saveProject">) {
  const pins = p.siteLocations ?? emptyPins;
  const mapDialog = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<Record<SiteLocationKey, string> | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function editLocations() {
    const values = { site: "", office: "", store: "" };
    for (const key of siteLocationKeys) {
      const pin = pins[key];
      if (pin) values[key] = `${pin.lat}, ${pin.lng}`;
    }
    setError("");
    setDraft(values);
  }

  async function saveLocations(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving) return;

    const locations: SiteLocations = {};
    for (const key of siteLocationKeys) {
      if (!draft[key].trim()) continue;
      const pin = parseSitePin(draft[key]);
      if (!pin) {
        setError(`Enter valid latitude and longitude for ${siteLocationFields[key]}.`);
        return;
      }
      locations[key] = pin;
    }

    setError("");
    setSaving(true);
    try {
      const saved = await saveProject({ ...p, siteLocations: locations }, "Site map locations updated");
      if (saved) setDraft(null);
      else setError("Locations could not be saved. Review the dashboard message and try again.");
    } finally {
      setSaving(false);
    }
  }

  const search = new URLSearchParams({ api: "1", query: [p.name, p.location].filter(Boolean).join(", ") });
  return <section className="surface site-location-panel">
    <SectionTitle action={<div className="site-location-actions">
      {!draft && <button type="button" className="btn" onClick={editLocations}>Edit locations</button>}
      <button type="button" className="btn" aria-haspopup="dialog" onClick={() => {
        mapDialog.current?.showModal();
        setExpanded(true);
      }}><Maximize2 size={15} aria-hidden="true" />Expand map</button>
    </div>}>Site locations</SectionTitle>
    <div className="site-location-body">
      {draft && <form className="site-location-form" onSubmit={saveLocations}>
        <p>In Google Maps, right-click a location and copy its latitude and longitude. <a href={`https://www.google.com/maps/search/?${search}`} target="_blank" rel="noopener noreferrer">Find the project on Google Maps</a></p>
        <div className="site-location-grid">
          {siteLocationKeys.map(key => <label key={key}>
            {siteLocationFields[key]}
            <input value={draft[key]} placeholder="17.3850, 78.4867" maxLength={65} disabled={saving}
              onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
          </label>)}
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="site-location-actions">
          <button type="button" className="btn" disabled={saving} onClick={() => setDraft(null)}>Cancel</button>
          <button type="submit" className="btn primary" disabled={saving}>{saving ? "Saving…" : "Save locations"}</button>
        </div>
      </form>}
      {expanded ? <div className="site-location-map" aria-hidden="true" /> : <LocationMap pins={pins} />}
      <div className="site-location-grid">
        {siteLocationKeys.map(key => {
          const pin = pins[key];
          const origin = pins.site;
          return <div className="site-location-card" key={key} data-location={key}>
            <strong><MapPin size={16} aria-hidden="true" />{siteLocationFields[key]}</strong>
            {key === "site"
              ? <span>{pin ? "Starting point" : "Location needed"}</span>
              : pin && origin
                ? <><span>{distanceLabel(siteDistanceKm(origin, pin))} straight-line from site</span>
                  <a href={directions(origin, pin)} target="_blank" rel="noopener noreferrer">Driving directions <ExternalLink size={13} aria-hidden="true" /></a></>
                : <span>{pin ? "Set the project site to see distance" : "Location needed"}</span>}
          </div>;
        })}
      </div>
    </div>
    <dialog ref={mapDialog} className="site-location-dialog" aria-label="Expanded site map" onClose={() => setExpanded(false)}>
      <header className="site-location-dialog-header">
        <h3>Site map</h3>
        <button type="button" className="btn" aria-label="Close map" onClick={() => mapDialog.current?.close()}>
          <X size={17} aria-hidden="true" />
        </button>
      </header>
      <div className="site-location-dialog-body">{expanded && <LocationMap pins={pins} />}</div>
    </dialog>
  </section>;
}
