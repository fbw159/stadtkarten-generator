// mapview.js – Kartenansicht (Leaflet) mit Ausschnitt, Mittelpunkt und Markierung.
import L from 'leaflet';

const TILES = {
  osm: {
    name: 'OpenStreetMap',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    opt: { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap-Mitwirkende</a>' },
  },
  bm: {
    name: 'basemap.de (nur Deutschland)',
    url: 'https://sgx.geodatenzentrum.de/wmts_basemapde/tile/1.0.0/de_basemapde_web_raster_farbe/default/GLOBAL_WEBMERCATOR/{z}/{y}/{x}.png',
    opt: { maxZoom: 19, maxNativeZoom: 18, attribution: '© <a href="https://basemap.de" target="_blank" rel="noopener">basemap.de / BKG</a> (CC BY 4.0)' },
  },
};

export class MapView {
  constructor(el, { onCenter, onMarker }) {
    this.onCenter = onCenter;
    this.onMarker = onMarker;
    this.map = L.map(el, { zoomControl: true, attributionControl: true, preferCanvas: false }).setView([54.0887, 12.1405], 14);
    const layers = {};
    for (const [k, t] of Object.entries(TILES)) layers[t.name] = this[k] = L.tileLayer(t.url, t.opt);
    const fileMode = location.protocol === 'file:';
    (fileMode ? this.bm : this.osm).addTo(this.map);
    L.control.layers(layers, null, { position: 'topright' }).addTo(this.map);
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(this.map);
    this.inner = L.polygon([], { color: '#0b2a3c', weight: 2, fillColor: '#00a6c0', fillOpacity: 0.12, interactive: false }).addTo(this.map);
    this.outer = L.polygon([], { color: '#0b2a3c', weight: 1.5, dashArray: '6 5', fill: false, interactive: false }).addTo(this.map);
    this.arrow = L.polyline([], { color: '#0b2a3c', weight: 3, interactive: false }).addTo(this.map);
    this.dataBox = L.rectangle([[0, 0], [0, 0]], { color: '#6b7c86', weight: 1, dashArray: '2 4', fill: false, interactive: false });
    this.center = L.marker([54.0887, 12.1405], {
      draggable: true, autoPan: true, title: 'Mittelpunkt verschieben',
      icon: L.divIcon({ className: '', html: '<div class="handle">⊕</div>', iconSize: [0, 0] }),
    }).addTo(this.map);
    this.center.on('drag', (e) => this.onCenter(e.target.getLatLng(), false));
    this.center.on('dragend', (e) => this.onCenter(e.target.getLatLng(), true));
    this.marker = L.marker([54.0887, 12.1405], {
      draggable: true, autoPan: true, title: 'Markierung verschieben',
      icon: L.divIcon({ className: '', html: '<div class="mhandle">♥</div>', iconSize: [24, 24], iconAnchor: [12, 13] }),
    });
    this.marker.on('drag', (e) => this.onMarker(e.target.getLatLng(), false));
    this.marker.on('dragend', (e) => this.onMarker(e.target.getLatLng(), true));
    this.searchPin = null;
  }

  setSelection(plan, params) {
    this.inner.setLatLngs(plan.inner);
    this.outer.setLatLngs(params.frame.mode === 'none' ? [] : plan.outer);
    this.arrow.setLatLngs(plan.upArrow);
    this.center.setLatLng([params.center.lat, params.center.lon]);
    const m = params.marker;
    if (m.enabled) {
      const sym = { heart: '♥', star: '★', dot: '●', pin: '📍' }[m.kind] || '♥';
      const el = this.marker.getElement();
      if (el) el.querySelector('.mhandle').textContent = sym;
      else this.marker.setIcon(L.divIcon({ className: '', html: `<div class="mhandle">${sym}</div>`, iconSize: [24, 24], iconAnchor: [12, 13] }));
      this.marker.setLatLng([m.lat != null ? m.lat : params.center.lat, m.lon != null ? m.lon : params.center.lon]);
      if (!this.map.hasLayer(this.marker)) this.marker.addTo(this.map);
    } else if (this.map.hasLayer(this.marker)) {
      this.map.removeLayer(this.marker);
    }
  }

  setDataBox(bbox) {
    if (!bbox) { if (this.map.hasLayer(this.dataBox)) this.map.removeLayer(this.dataBox); return; }
    this.dataBox.setBounds([[bbox[0], bbox[1]], [bbox[2], bbox[3]]]);
    if (!this.map.hasLayer(this.dataBox)) this.dataBox.addTo(this.map);
  }

  fitTo(plan) {
    this.map.fitBounds(L.latLngBounds(plan.outer.length ? plan.outer : plan.inner).pad(0.12));
  }

  viewCenter() {
    const c = this.map.getCenter();
    return { lat: c.lat, lon: c.lng };
  }

  flyTo(lat, lon, zoom) {
    this.map.setView([lat, lon], zoom || this.map.getZoom());
  }

  invalidate() {
    setTimeout(() => this.map.invalidateSize(), 30);
  }
}
