"use client";

import { useEffect, useRef, useState } from "react";
import { LngLatBounds, Map, Marker, NavigationControl, Popup, type GeoJSONSource, type LngLatLike } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { siteLocationFields, siteLocationKeys, type SiteLocations, type SitePin } from "@/lib/site-locations";

const defaultCenter: LngLatLike = [79, 22];
const connectorId = "site-location-connectors";
const coordinates = (pin: SitePin): [number, number] => [pin.lng, pin.lat];

export default function LocationMap({ pins }: { pins: SiteLocations }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<Map | null>(null);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!container.current) return;

    let instance: Map;
    try {
      instance = new Map({
        container: container.current,
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: defaultCenter,
        zoom: 5,
        scrollZoom: false,
      });
    } catch {
      setTileError(true);
      return;
    }
    instance.addControl(new NavigationControl({ showCompass: false }), "top-right");
    instance.on("error", () => setTileError(true));
    instance.on("idle", () => {
      if (instance.loaded()) setTileError(false);
    });
    const resize = new ResizeObserver(() => instance.resize());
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

    const markers: Marker[] = [];
    const bounds = new LngLatBounds();
    const lines: [number, number][][] = [];
    for (const key of siteLocationKeys) {
      const pin = pins[key];
      if (!pin) continue;
      const position = coordinates(pin);
      const label = siteLocationFields[key];
      bounds.extend(position);
      if (key !== "site" && pins.site) lines.push([coordinates(pins.site), position]);
      const marker = new Marker()
        .setLngLat(position)
        .setPopup(new Popup({ offset: 28 }).setText(label))
        .addTo(instance);
      marker.getElement().setAttribute("aria-label", label);
      marker.getElement().title = label;
      markers.push(marker);
    }

    function drawConnectors() {
      if (!instance) return;
      const data = {
        type: "Feature" as const,
        properties: {},
        geometry: { type: "MultiLineString" as const, coordinates: lines },
      };
      const source = instance.getSource<GeoJSONSource>(connectorId);
      if (source) {
        source.setData(data);
        return;
      }
      instance.addSource(connectorId, { type: "geojson", data });
      instance.addLayer({
        id: connectorId,
        type: "line",
        source: connectorId,
        paint: { "line-color": "#2563eb", "line-width": 3, "line-dasharray": [2, 2] },
      });
    }

    if (instance.getSource(connectorId) || instance.isStyleLoaded()) drawConnectors();
    else instance.once("load", drawConnectors);
    if (bounds.isEmpty()) instance.jumpTo({ center: defaultCenter, zoom: 5 });
    else instance.fitBounds(bounds, { maxZoom: 16, padding: 38, duration: 0 });

    return () => {
      instance.off("load", drawConnectors);
      markers.forEach(marker => marker.remove());
    };
  }, [pins]);

  return <>
    <div ref={container} className="site-location-map" role="region" aria-label="Map of the project site, office, and store" />
    {tileError && <p className="site-location-status" role="status">The map could not fully load. Saved distances are available below.</p>}
  </>;
}
