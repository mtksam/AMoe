import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LocateFixed,
  MapPin,
  Navigation,
  ShieldCheck,
  ShieldPlus,
} from 'lucide-react';
import type { SafetyPin, SafetyPinCategory, TripShare } from '../types/app';

interface SafeMapViewProps {
  onApiCall: (url: string, init?: RequestInit) => Promise<Response>;
  onTripUpdated?: () => Promise<void>;
}

const CATEGORY_META: Record<
  SafetyPinCategory,
  { label: string; color: string; short: string }
> = {
  snatching_risk: { label: 'Bag/Phone Snatching Risk', color: '#DC2626', short: 'Snatching Risk' },
  poor_lighting: { label: 'Poor Street Lighting', color: '#D97706', short: 'Poor Lighting' },
  road_hazard: { label: 'Road Hazard / Flooding', color: '#EA580C', short: 'Road Hazard' },
  checkpoint_delay: { label: 'Checkpoint / Traffic Delay', color: '#7C3AED', short: 'Traffic / Delay' },
  safe_haven: { label: 'Verified Safe Haven (24h)', color: '#0F766E', short: 'Safe Haven' },
};

export const SafeMapView: React.FC<SafeMapViewProps> = ({
  onApiCall,
  onTripUpdated,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  const [pins, setPins] = useState<SafetyPin[]>([]);
  const [trips, setTrips] = useState<TripShare[]>([]);
  const [filterCategory, setFilterCategory] = useState<SafetyPinCategory | 'all'>('all');
  const [selectedCoords, setSelectedCoords] = useState<{ lat: number; lng: number }>({
    lat: 16.824,
    lng: 96.162,
  });

  // New safety pin composer
  const [pinCategory, setPinCategory] = useState<SafetyPinCategory>('poor_lighting');
  const [pinTitle, setPinTitle] = useState('');
  const [pinDesc, setPinDesc] = useState('');
  const [pinTownship, setPinTownship] = useState('Yankin');
  const [pinAnonymous, setPinAnonymous] = useState(true);
  const [fuzzHomeZone, setFuzzHomeZone] = useState(true);

  // Share My Trip form
  const [destination, setDestination] = useState('');
  const [expectedMinutes, setExpectedMinutes] = useState(25);
  const [nowTick, setNowTick] = useState(Date.now());
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadMapData = useCallback(async () => {
    try {
      const [pinsRes, tripsRes] = await Promise.all([
        onApiCall('/api/safemap/pins'),
        onApiCall('/api/safemap/trips'),
      ]);
      const [pData, tData] = await Promise.all([pinsRes.json(), tripsRes.json()]);
      if (Array.isArray(pData.pins)) setPins(pData.pins);
      if (Array.isArray(tData.trips)) setTrips(tData.trips);
    } catch (err) {
      console.error('Failed to load Safe Map data:', err);
    }
  }, [onApiCall]);

  useEffect(() => {
    loadMapData();
  }, [loadMapData]);

  // Countdown tick every second while an active trip exists
  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Auto-escalate expired active trip check-in
  useEffect(() => {
    const activeTrip = trips.find((t) => t.status === 'active');
    if (activeTrip && new Date(activeTrip.expiresAt).getTime() <= nowTick) {
      onApiCall(`/api/safemap/trips/${activeTrip.id}/sos`, { method: 'POST' })
        .then(() => loadMapData())
        .then(() => onTripUpdated?.())
        .catch(console.error);
    }
  }, [nowTick, trips, onApiCall, loadMapData, onTripUpdated]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [16.816, 96.152],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const layerGroup = L.layerGroup().addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => {
      setSelectedCoords({
        lat: Number(e.latlng.lat.toFixed(5)),
        lng: Number(e.latlng.lng.toFixed(5)),
      });
    });

    mapInstanceRef.current = map;
    markersLayerRef.current = layerGroup;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Render filtered pins on Leaflet layer
  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer) return;
    layer.clearLayers();

    const visiblePins = pins.filter((p) =>
      filterCategory === 'all' ? true : p.category === filterCategory,
    );

    for (const pin of visiblePins) {
      const meta = CATEGORY_META[pin.category];
      const marker = L.circleMarker([pin.lat, pin.lng], {
        radius: pin.category === 'safe_haven' ? 10 : 8,
        color: '#ffffff',
        weight: 2,
        fillColor: meta.color,
        fillOpacity: 0.92,
      });

      const expiryHours = Math.max(
        1,
        Math.round((new Date(pin.expiresAt).getTime() - Date.now()) / 3600000),
      );
      const popupEl = document.createElement('div');
      popupEl.style.minWidth = '190px';
      popupEl.style.fontFamily = 'sans-serif';

      const catEl = document.createElement('div');
      catEl.style.fontSize = '11px';
      catEl.style.fontWeight = '700';
      catEl.style.color = meta.color;
      catEl.textContent = meta.label;

      const titleEl = document.createElement('div');
      titleEl.style.fontSize = '13px';
      titleEl.style.fontWeight = '700';
      titleEl.style.marginTop = '2px';
      titleEl.style.color = '#0f172a';
      titleEl.textContent = pin.title;

      const descEl = document.createElement('div');
      descEl.style.fontSize = '12px';
      descEl.style.color = '#475569';
      descEl.style.marginTop = '4px';
      descEl.textContent = pin.description;

      const metaEl = document.createElement('div');
      metaEl.style.fontSize = '11px';
      metaEl.style.color = '#64748b';
      metaEl.style.marginTop = '6px';
      metaEl.textContent = `${pin.township} · ${pin.confirmCount} confirmed · ${
        pin.category === 'safe_haven' ? 'Verified 24h' : `Fades in ~${expiryHours}h`
      }`;

      popupEl.append(catEl, titleEl, descEl, metaEl);
      marker.bindPopup(popupEl);
      marker.addTo(layer);
    }

    // Selected coordinate drop preview marker
    L.circleMarker([selectedCoords.lat, selectedCoords.lng], {
      radius: 6,
      color: '#0F766E',
      weight: 2,
      fillColor: '#14B8A6',
      fillOpacity: 0.5,
      dashArray: '3 3',
    }).addTo(layer);
  }, [pins, filterCategory, selectedCoords]);

  const handleUseMyGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: Number(pos.coords.latitude.toFixed(5)),
          lng: Number(pos.coords.longitude.toFixed(5)),
        };
        setSelectedCoords(next);
        mapInstanceRef.current?.setView([next.lat, next.lng], 15);
      },
      () => {
        setStatusMessage('Location permission unavailable — click anywhere on the map instead.');
      },
    );
  };

  const handleCreatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTitle.trim()) return;
    const res = await onApiCall('/api/safemap/pins', {
      method: 'POST',
      body: JSON.stringify({
        category: pinCategory,
        title: pinTitle.trim(),
        description: pinDesc.trim() || 'Reported by neighborhood mom.',
        township: pinTownship.trim() || 'Yangon',
        lat: selectedCoords.lat,
        lng: selectedCoords.lng,
        isAnonymous: pinAnonymous,
        fuzzHomeZone,
      }),
    });
    const data = await res.json();
    if (res.ok && data.pin) {
      setPinTitle('');
      setPinDesc('');
      setPins((prev) => [data.pin, ...prev]);
      setStatusMessage(
        fuzzHomeZone && pinCategory !== 'safe_haven'
          ? 'Pin added with ~70m home-zone coordinate privacy fuzzing.'
          : 'Safety pin added to neighborhood map.',
      );
    } else {
      setStatusMessage(data.error || 'Could not add safety pin.');
    }
  };

  const handleConfirmPin = async (pinId: number) => {
    const res = await onApiCall(`/api/safemap/pins/${pinId}/confirm`, { method: 'POST' });
    const data = await res.json();
    if (res.ok && data.pin) {
      setPins((prev) => prev.map((p) => (p.id === pinId ? data.pin : p)));
    }
  };

  const handleStartTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination.trim()) return;
    const res = await onApiCall('/api/safemap/trips', {
      method: 'POST',
      body: JSON.stringify({
        destination: destination.trim(),
        expectedMinutes,
        startLat: selectedCoords.lat,
        startLng: selectedCoords.lng,
        endLat: 16.805,
        endLng: 96.149,
      }),
    });
    if (res.ok) {
      setDestination('');
      await loadMapData();
      await onTripUpdated?.();
      setStatusMessage('Share My Trip timer started and sent to your family.');
    }
  };

  const handleArriveSafe = async (tripId: number) => {
    await onApiCall(`/api/safemap/trips/${tripId}/arrive`, { method: 'POST' });
    await loadMapData();
    await onTripUpdated?.();
    setStatusMessage('Confirmed "I Arrived Safely" to your household.');
  };

  const handleTriggerSos = async (tripId: number) => {
    await onApiCall(`/api/safemap/trips/${tripId}/sos`, { method: 'POST' });
    await loadMapData();
    await onTripUpdated?.();
  };

  const activeTrip = trips.find((t) => t.status === 'active');
  const sosTrip = trips.find((t) => t.status === 'sos');
  const remainingSec = activeTrip
    ? Math.max(0, Math.floor((new Date(activeTrip.expiresAt).getTime() - nowTick) / 1000))
    : 0;
  const minsLeft = Math.floor(remainingSec / 60);
  const secsLeft = remainingSec % 60;

  const nightRiskAlerts = pins.filter(
    (p) => p.category === 'snatching_risk' || p.category === 'poor_lighting',
  ).length;
  const safeHavensCount = pins.filter((p) => p.category === 'safe_haven').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Neighborhood Safe Map & Trip Check-In
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Crowdsourced road alerts with time-decay, home-zone privacy fuzzing, 24h Safe Havens, and family trip timers.
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="text-amber-700 dark:text-amber-400 font-semibold">
            {nightRiskAlerts} Night-Risk Alerts
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="text-teal-700 dark:text-teal-400 font-semibold">
            {safeHavensCount} Safe Havens
          </span>
        </div>
      </div>

      {statusMessage && (
        <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-xs font-medium text-teal-800 dark:text-teal-200">
          {statusMessage}
        </div>
      )}

      {/* Active Trip / SOS Banner */}
      {activeTrip && (
        <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Sharing Trip to {activeTrip.destination}
              </p>
              <p className="text-xs font-mono tabular-nums text-amber-800 dark:text-amber-300">
                Check-in countdown: {String(minsLeft).padStart(2, '0')}:
                {String(secsLeft).padStart(2, '0')} remaining
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => handleArriveSafe(activeTrip.id)}
              className="min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              I Arrived Safely
            </button>
            <button
              onClick={() => handleTriggerSos(activeTrip.id)}
              className="min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4" />
              SOS Alert
            </button>
          </div>
        </div>
      )}

      {sosTrip && !activeTrip && (
        <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-300 dark:border-red-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            <div>
              <p className="text-sm font-bold text-red-900 dark:text-red-200">
                SOS Check-In Alert: {sosTrip.travelerName} ({sosTrip.destination})
              </p>
              <p className="text-xs text-red-700 dark:text-red-300">
                Household members were notified in Home Updates. Tap below once safe.
              </p>
            </div>
          </div>
          <button
            onClick={() => handleArriveSafe(sosTrip.id)}
            className="min-h-[44px] px-4 rounded-xl bg-teal-700 text-white text-xs font-semibold cursor-pointer"
          >
            Mark Arrived Safely
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setFilterCategory('all')}
          className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${
            filterCategory === 'all'
              ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
              : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
          }`}
        >
          All Pins ({pins.length})
        </button>
        {(Object.keys(CATEGORY_META) as SafetyPinCategory[]).map((cat) => (
          <button
            key={cat}
            onClick={() => setFilterCategory(cat)}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
              filterCategory === cat
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: CATEGORY_META[cat].color }}
            />
            {CATEGORY_META[cat].short}
          </button>
        ))}
      </div>

      {/* Main Map + Right Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-200 dark:bg-slate-800 relative">
            <div ref={mapContainerRef} className="w-full h-[360px] sm:h-[460px]" />
            <button
              type="button"
              onClick={handleUseMyGps}
              className="absolute bottom-3 right-3 z-10 min-h-[40px] px-3 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-sm flex items-center gap-1.5 cursor-pointer"
            >
              <LocateFixed className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              Use My GPS
            </button>
          </div>

          {/* Active Neighborhood Alerts List */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Recent Neighborhood Reports & Safe Havens
            </h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {pins
                .filter((p) => (filterCategory === 'all' ? true : p.category === filterCategory))
                .slice(0, 6)
                .map((pin) => {
                  const meta = CATEGORY_META[pin.category];
                  return (
                    <div
                      key={pin.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold" style={{ color: meta.color }}>
                          {meta.label} · {pin.township}
                        </p>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">
                          {pin.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {pin.description}
                        </p>
                      </div>
                      <button
                        onClick={() => handleConfirmPin(pin.id)}
                        className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
                      >
                        Confirm ({pin.confirmCount})
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>

        {/* Right Forms: Share My Trip + Drop Safety Pin */}
        <div className="lg:col-span-5 space-y-5">
          {/* Family Share My Trip */}
          <form
            onSubmit={handleStartTrip}
            className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-center gap-2 text-teal-700 dark:text-teal-400">
              <Navigation className="w-5 h-5" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Share My Trip with Family
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Start a timed check-in before evening errands or school pickup. If you don&apos;t tap
              “I Arrived Safely” in time, your household receives an alert.
            </p>
            <input
              required
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              placeholder="Destination (e.g. Yankin Market, School Gate)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <div className="flex items-center gap-2">
              <select
                value={expectedMinutes}
                onChange={(e) => setExpectedMinutes(Number(e.target.value))}
                className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-800 dark:text-slate-200"
              >
                <option value={15}>15 minutes</option>
                <option value={25}>25 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
              >
                Start Trip
              </button>
            </div>
          </form>

          {/* Drop Crowdsourced Safety Pin */}
          <form
            onSubmit={handleCreatePin}
            className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
          >
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <ShieldPlus className="w-5 h-5" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Report Hazard or Safe Haven
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" />
              Selected map spot: <span className="font-mono">{selectedCoords.lat}, {selectedCoords.lng}</span>
            </p>

            <select
              value={pinCategory}
              onChange={(e) => setPinCategory(e.target.value as SafetyPinCategory)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-800 dark:text-slate-200"
            >
              <option value="snatching_risk">Bag / Phone Snatching Risk (24h decay)</option>
              <option value="poor_lighting">Poor Street Lighting (72h decay)</option>
              <option value="road_hazard">Road Hazard / Flooding (72h decay)</option>
              <option value="checkpoint_delay">Checkpoint / Traffic Delay (24h decay)</option>
              <option value="safe_haven">Verified Safe Haven (24h Clinic / Pharmacy)</option>
            </select>

            <input
              required
              value={pinTitle}
              onChange={(e) => setPinTitle(e.target.value)}
              placeholder="Short title (e.g. Dark corner near bus stop)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <input
              value={pinTownship}
              onChange={(e) => setPinTownship(e.target.value)}
              placeholder="Township (e.g. Yankin, Sanchaung)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />
            <textarea
              rows={2}
              value={pinDesc}
              onChange={(e) => setPinDesc(e.target.value)}
              placeholder="Helpful details for other moms..."
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
            />

            <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pinAnonymous}
                  onChange={(e) => setPinAnonymous(e.target.checked)}
                />
                Display publicly as anonymous neighbor
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fuzzHomeZone}
                  onChange={(e) => setFuzzHomeZone(e.target.checked)}
                />
                Fuzz coordinates (~70m) to protect exact home address
              </label>
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-slate-900 dark:bg-teal-700 hover:opacity-95 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              Drop Pin on Safe Map
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
