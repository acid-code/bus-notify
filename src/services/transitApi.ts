/**
 * Israel Ministry of Transportation Public API Service
 * 
 * Uses the official MOT API that the route.bus.gov.il planner calls.
 * - Search: https://api.bus.gov.il/prod/route-planner-prod/api/...
 * - Arrivals: https://api.bus.gov.il/prod/mot-scheduler-prod/api/...
 * No API key required. Stop codes (מק"ט) are the numeric IDs printed on stop signs.
 */

// --- API Constants ---
const MOT_PLANNER_BASE = 'https://api.bus.gov.il/prod/route-planner-prod/api';
const MOT_SCHEDULER_BASE = 'https://api.bus.gov.il/prod/mot-scheduler-prod/api';
const LOCALE = 'he';

async function fetchJson(url: string): Promise<any | null> {
  try {
    console.log(`[MOT API] Fetching: ${url}`);
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://route.bus.gov.il/',
        'Origin': 'https://route.bus.gov.il',
      },
      signal: AbortSignal.timeout(20000),
    });

    if (!response.ok) {
      console.error(`[MOT API] HTTP ${response.status} for ${url}`);
      return null;
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('json')) {
      console.warn(`[MOT API] Non-JSON response from ${url}: ${contentType}`);
      return null;
    }

    const json = await response.json();
    return json;
  } catch (error) {
    console.error(`[MOT API] Request failed for ${url}:`, error);
    return null;
  }
}

// --- Types ---

export interface BusStop {
  id: string;        // stopcode (מק"ט) — the numeric ID printed on the stop sign
  stopId: number;    // stopid (GTFS stop ID)
  name: string;
  lat: number;
  lng: number;
  city?: string;
}

export interface BusArrival {
  line_id: string;
  line_name: string;
  direction: string;
  terminal: string;
  estimated_arrival: string | null; // ISO datetime or null if not real-time
  scheduled_arrival: string;        // ISO datetime (scheduled)
  real_time: boolean;
  operator?: string;
}

export interface BusPosition {
  bus_id: string;
  line_id?: string;
  lat: number;
  lng: number;
  speed?: number;
  heading?: number;
  last_update?: string;
}

// --- Hasadna Stride API Constants ---
const STRIDE_BASE = 'https://open-bus-stride-api.hasadna.org.il';

/**
 * Calculate distance between two lat/lng points in km (Haversine formula).
 */
export function haversineDistance(
  lat1: number, lng1: number,
  lat2: number, lng2: number
): number {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Get bus stops near a given location, within maxDistance km.
 * Uses Hasadna GTFS stops with client-side distance filtering.
 */
export async function getNearbyStops(
  lat: number, lng: number, maxDistanceKm = 3
): Promise<BusStop[]> {
  try {
    const url = `${STRIDE_BASE}/gtfs_stops/list?limit=500`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (BusNotify Israel)',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = await response.json();
    if (!Array.isArray(data)) return [];

    const stops: BusStop[] = data
      .filter((s: any) => s.name && s.lat && s.lon && s.code)
      .map((s: any) => ({
        id: String(s.code),
        stopId: s.id || 0,
        name: s.name,
        lat: Number(s.lat),
        lng: Number(s.lon),
        city: s.city || undefined,
      }));

    // Filter by distance and sort nearest first
    return stops
      .filter(s => haversineDistance(lat, lng, s.lat, s.lng) <= maxDistanceKm)
      .sort((a, b) =>
        haversineDistance(lat, lng, a.lat, a.lng) -
        haversineDistance(lat, lng, b.lat, b.lng)
      );
  } catch {
    return [];
  }
}

/**
 * Get real-time vehicle locations from Hasadna Stride API.
 * Filters by line_ref if provided.
 */
export async function getVehicleLocations(
  lineRef?: string | number,
  maxResults = 200
): Promise<BusPosition[]> {
  try {
    const params = new URLSearchParams({ limit: String(maxResults) });
    if (lineRef) {
      params.set('siri_route__line_ref', String(lineRef));
    }

    const url = `${STRIDE_BASE}/siri_vehicle_locations/list?${params.toString()}`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (BusNotify Israel)',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      console.warn(`[Stride API] HTTP ${response.status}`);
      return [];
    }

    const data = await response.json();
    if (!Array.isArray(data)) {
      return [];
    }

    // Get the latest position per vehicle (by last_vehicle_location_id)
    const latestByVehicle = new Map<number, any>();
    for (const loc of data) {
      const vehicleId = loc.siri_ride__last_vehicle_location_id;
      if (!vehicleId) continue;
      const existing = latestByVehicle.get(vehicleId);
      if (!existing || loc.id > existing.id) {
        latestByVehicle.set(vehicleId, loc);
      }
    }

    return Array.from(latestByVehicle.values())
      .map((loc: any) => ({
        bus_id: String(loc.siri_ride__vehicle_ref || loc.id),
        line_id: String(loc.siri_route__line_ref || ''),
        lat: Number(loc.lat || 0),
        lng: Number(loc.lon || 0),
        speed: Number(loc.velocity || 0),
        heading: Number(loc.bearing || 0),
        last_update: loc.recorded_at_time,
      }))
      .filter(p => p.lat !== 0 && p.lng !== 0); // Filter out invalid positions
  } catch (err) {
    console.error('[Stride API] getVehicleLocations error:', err);
    return [];
  }
}

/**
 * Search stops by name using Hasadna GTFS stops (client-side filtering).
 * Falls back to MOT if Hasadna fails.
 */
export async function searchStopsHasadna(query: string): Promise<BusStop[]> {
  if (!query || query.trim().length < 2) return [];

  try {
    const url = `${STRIDE_BASE}/gtfs_stops/list?limit=500`;
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (BusNotify Israel)',
      },
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const data = await response.json();
    if (!Array.isArray(data)) return [];

    const q = query.trim().toLowerCase();
    return data
      .filter((s: any) => s.name && s.lat && s.lon && s.code)
      .map((s: any) => ({
        id: String(s.code),
        stopId: s.id || 0,
        name: s.name,
        lat: Number(s.lat),
        lng: Number(s.lon),
        city: s.city || undefined,
      }))
      .filter(s => s.name.toLowerCase().includes(q))
      .slice(0, 50);
  } catch {
    // Fallback to MOT
    return searchBusStops(query);
  }
}

export default {
  searchBusStops,
  getStopArrivals,
  getLinesAtStop,
  haversineDistance,
  getNearbyStops,
  getVehicleLocations,
  searchStopsHasadna,
};

// --- API Functions ---

/**
 * Search bus stops by name. Uses the MOT AutoComplete/SearchStations endpoint.
 */
export async function searchBusStops(query: string): Promise<BusStop[]> {
  if (!query || query.trim().length < 2) return [];

  const url = `${MOT_PLANNER_BASE}/${LOCALE}/AutoComplete/SearchStations?searchTerm=${encodeURIComponent(query.trim())}`;
  const result = await fetchJson(url);

  if (!result?.data || !Array.isArray(result.data)) {
    console.warn('[MOT API] searchBusStops: unexpected response shape');
    return [];
  }

  return result.data
    .filter((item: any) => item.stopcode && item.name)
    .map((item: any) => ({
      id: String(item.stopcode),
      stopId: item.stopid || 0,
      name: item.name.replace(/\(\d+\)\s*$/, '').trim(), // Remove the code from display name
      lat: Number(item.lat || 0),
      lng: Number(item.lng || 0),
      city: item.cityName || undefined,
    }));
}

/**
 * Get arrivals at a stop. Uses the MOT RefreshStopTimesAtStop endpoint.
 * @param stopCode The stop code (מק"ט) — numeric ID from the stop sign
 * @param lineId Optional line number to filter by
 */
export async function getStopArrivals(
  stopCode: string,
  lineId?: string
): Promise<BusArrival[]> {
  const now = new Date();
  // Use Israel timezone for the day parameter
  const israelTime = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
  const dayParam = `${israelTime.getFullYear()}-${String(israelTime.getMonth()+1).padStart(2,'0')}-${String(israelTime.getDate()).padStart(2,'0')}T${String(israelTime.getHours()).padStart(2,'0')}:${String(israelTime.getMinutes()).padStart(2,'0')}:00`;

  const url = `${MOT_SCHEDULER_BASE}/${LOCALE}/Stops/RefreshStopTimesAtStop?stopCode=${encodeURIComponent(stopCode)}&day=${encodeURIComponent(dayParam)}`;
  const result = await fetchJson(url);

  if (!result?.data || !result.data.routesInStop) {
    console.warn('[MOT API] getStopArrivals: no routes data');
    return [];
  }

  const nowMs = israelTime.getTime();
  const arrivals: BusArrival[] = [];
  const seenLines = new Set<string>();

  for (const route of result.data.routesInStop) {
    if (!route?.routeName || !route.stops) continue;

    // Filter by line if specified
    if (lineId && route.routeName !== lineId) continue;

    // Find our stop in the route's stops list
    const ourStop = route.stops.find((s: any) => String(s.stopcode) === stopCode);
    if (!ourStop?.nextStopsTimes) continue;

    for (const timeEntry of ourStop.nextStopsTimes) {
      // Skip if past
      const arrivalTime = timeEntry.arrivalTime || timeEntry.departureTime;
      if (!arrivalTime) continue;

      const arrivalDate = new Date(arrivalTime);
      if (arrivalDate.getTime() < nowMs - 300000) continue; // Skip arrivals older than 5 min

      const key = `${route.routeName}-${arrivalTime}`;
      if (seenLines.has(key)) continue;
      seenLines.add(key);

      arrivals.push({
        line_id: String(route.routeName),
        line_name: route.routeName,
        direction: timeEntry.headsign || route.routeLongName || '',
        terminal: timeEntry.headsign || '',
        estimated_arrival: timeEntry.isRealtime ? arrivalTime.toISOString() : null,
        scheduled_arrival: arrivalTime.toISOString(),
        real_time: Boolean(timeEntry.isRealtime),
        operator: route.agencyName || undefined,
      });
    }
  }

  // Sort by arrival time
  arrivals.sort((a, b) => new Date(a.scheduled_arrival).getTime() - new Date(b.scheduled_arrival).getTime());

  return arrivals.slice(0, 20); // Limit to 20 results
}

/**
 * Search for bus lines at a specific stop.
 */
export async function getLinesAtStop(stopCode: string): Promise<{ id: string; name: string; operator_name: string }[]> {
  const url = `${MOT_SCHEDULER_BASE}/${LOCALE}/Stops/RefreshStopTimesAtStop?stopCode=${encodeURIComponent(stopCode)}&day=${new Date().toISOString()}`;
  const result = await fetchJson(url);

  if (!result?.data || !result.data.routesInStop) return [];

  const lines = new Map<string, string>();
  for (const route of result.data.routesInStop) {
    if (route?.routeName && route.agencyName) {
      lines.set(route.routeName, route.agencyName);
    }
  }

  return Array.from(lines.entries()).map(([name, operator]) => ({
    id: name,
    name,
    operator_name: operator,
  }));
}


