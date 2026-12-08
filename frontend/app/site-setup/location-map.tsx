"use client";

import { useEffect, useRef, useState } from "react";
import * as L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import { siteLocationFields, siteLocationKeys, type SiteLocations, type SitePin } from "@/lib/site-locations";

const pinIcon = L.icon({
  iconUrl: markerIcon.src,
  iconRetinaUrl: markerIcon2x.src,
  shadowUrl: markerShadow.src,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  tooltipAnchor: [14, -27],
  shadowSize: [41, 41],
});

export default function LocationMap({ pins }: { pins: SiteLocations }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    const instance = L.map(container.current, { scrollWheelZoom: false }).setView([22, 79], 5);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(instance);
    tiles.on("tileerror", () => setTileError(true));
    tiles.on("tileload", () => setTileError(false));
    const resize = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    resize.observe(container.current);
    map.current = instance;
    return () => {
      resize.disconnect();
      instance.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = map.current;
    if (!instance) return;
    const layer = L.layerGroup().addTo(instance);
    const points: L.LatLng[] = [];
    const point = (pin: SitePin) => L.latLng(pin.lat, pin.lng);

    for (const key of siteLocationKeys) {
      const pin = pins[key];
      if (!pin) continue;
      const position = point(pin);
      points.push(position);
      if (key !== "site" && pins.site) {
        L.polyline([point(pins.site), position], { color: "#2563eb", weight: 3, dashArray: "5 7" }).addTo(layer);
      }
      L.marker(position, { icon: pinIcon, alt: siteLocationFields[key] })
        .addTo(layer).bindTooltip(siteLocationFields[key]);
    }

    if (points.length === 0) instance.setView([22, 79], 5);
    else instance.fitBounds(L.latLngBounds(points), { maxZoom: 16, padding: [38, 38] });
    return () => { layer.remove(); };
  }, [pins]);

  return <>
    <div ref={container} className="site-location-map" role="region" aria-label="Map of the project site, office, and store" />
    {tileError && <p className="site-location-status" role="status">Some map tiles could not load. The saved distances are shown below.</p>}
  </>;
}
