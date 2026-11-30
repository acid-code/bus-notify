/**
 * BusMap — OSM tile map showing stop, user location, and live bus positions.
 * Reusable component for both MapPicker and Monitor screens.
 */

import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { getVehicleLocations, haversineDistance, type BusStop, type BusPosition } from '../services/transitApi';

// --- OSM Tile Helpers ---

const TILE_SIZE = 256;
const ZOOM = 14;

function latLngToTileXY(lat: number, lng: number): { x: number; y: number } {
  const n = Math.pow(2, ZOOM);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

interface BusMapProps {
  stop: BusStop;
  userLat?: number | null;
  userLng?: number | null;
  lineId: string;
  style?: object;
  showUserLocation?: boolean;
  showBusPositions?: boolean;
  onBusTap?: (bus: BusPosition) => void;
}

export default function BusMap({
  stop,
  userLat,
  userLng,
  lineId,
  style = {},
  showUserLocation = true,
  showBusPositions = true,
  onBusTap,
}: BusMapProps) {
  const [busPositions, setBusPositions] = useState<BusPosition[]>([]);
  const [showLoading, setShowLoading] = useState(true);

  // Hide loading indicator after a brief delay (tiles load first, buses follow)
  useEffect(() => {
    const timer = setTimeout(() => setShowLoading(false), 1500);
    return () => clearTimeout(timer);
  }, []);

  // User location derived from props
  const effectiveUserLocation: { lat: number; lng: number } | null =
    userLat != null && userLng != null ? { lat: userLat, lng: userLng } : null;

  // Fetch real-time bus positions for this line
  useEffect(() => {
    let cancelled = false;
    const fetchBuses = async () => {
      try {
        const positions = await getVehicleLocations(lineId, 100);
        if (!cancelled) setBusPositions(positions);
      } catch {
        // ignore
      }
    };

    fetchBuses();
    const interval = setInterval(fetchBuses, 30000); // Refresh every 30s
    return () => { cancelled = true; clearInterval(interval); };
  }, [lineId]);

  // Calculate map center: midpoint between stop and user location
  const centerLat = effectiveUserLocation
    ? (stop.lat + effectiveUserLocation.lat) / 2
    : stop.lat;
  const centerLng = effectiveUserLocation
    ? (stop.lng + effectiveUserLocation.lng) / 2
    : stop.lng;

  // Calculate bounding box to determine visible tiles
  const maxDist = haversineDistance(
    stop.lat, stop.lng,
    effectiveUserLocation?.lat ?? stop.lat,
    effectiveUserLocation?.lng ?? stop.lng
  );
  const padding = showBusPositions ? Math.max(maxDist * 1.5, 2) : Math.max(maxDist * 2, 3);

  // Get tile range for visible area
  const centerTileXY = latLngToTileXY(centerLat, centerLng);
  const tiles: React.ReactElement[] = [];

  // Approximate tile coverage at zoom 14 (~500m per tile)
  const tileRadius = Math.ceil(padding / 0.5) + 2;
  for (let dx = -tileRadius; dx <= tileRadius; dx++) {
    for (let dy = -tileRadius; dy <= tileRadius; dy++) {
      const tx = centerTileXY.x + dx;
      const ty = centerTileXY.y + dy;
      const wrappedX = ((tx % Math.pow(2, ZOOM)) + Math.pow(2, ZOOM)) % Math.pow(2, ZOOM);
      const screenX = dx * TILE_SIZE;
      const screenY = dy * TILE_SIZE;

      // Cycle subdomains for better performance
      const subdomains = ['a', 'b', 'c'] as const;
      const subdomain = subdomains[(wrappedX + ty) % 3];

      tiles.push(
        <Image
          key={`${wrappedX}-${ty}`}
          source={`https://${subdomain}.basemaps.cartocdn.com/rastertiles/voyager/${ZOOM}/${wrappedX}/${ty}@2x.png`}
          style={{
            position: 'absolute',
            width: TILE_SIZE,
            height: TILE_SIZE,
            left: screenX + 256,
            top: screenY + 256,
          }}
          contentFit="cover"
          cachePolicy="memory-disk"
        />
      );
    }
  }

  // Render markers
  const renderMarkers = () => {
    const elements: React.ReactElement[] = [];
    const cx = centerTileXY.x;
    const cy = centerTileXY.y;

    // Stop marker (red)
    const stopTileXY = latLngToTileXY(stop.lat, stop.lng);
    const stopScreenX = (stopTileXY.x - cx) * TILE_SIZE + 256;
    const stopScreenY = (stopTileXY.y - cy) * TILE_SIZE + 256;

    elements.push(
      <View key="stop" style={[styles.marker, { left: stopScreenX - 16, top: stopScreenY - 32 }]}>
        <View style={styles.markerPinStop}>
          <Text style={styles.markerText}>{stop.id}</Text>
        </View>
        <Text style={styles.markerLabel}>
          {stop.name.length > 15 ? `${stop.name.slice(0, 13)}…` : stop.name}
        </Text>
      </View>
    );

    // User location (blue)
    if (showUserLocation && effectiveUserLocation) {
      const userTileXY = latLngToTileXY(effectiveUserLocation.lat, effectiveUserLocation.lng);
      const userScreenX = (userTileXY.x - cx) * TILE_SIZE + 256;
      const userScreenY = (userTileXY.y - cy) * TILE_SIZE + 256;

      elements.push(
        <View key="user" style={[styles.marker, { left: userScreenX - 8, top: userScreenY - 8 }]}>
          <View style={styles.userDot} />
        </View>
      );
    }

    // Bus positions (orange if moving, gray if stopped)
    if (showBusPositions) {
      busPositions.forEach((bus) => {
        const busTileXY = latLngToTileXY(bus.lat, bus.lng);
        const busScreenX = (busTileXY.x - cx) * TILE_SIZE + 256;
        const busScreenY = (busTileXY.y - cy) * TILE_SIZE + 256;

        // Only render if visible
        if (busScreenX < -50 || busScreenX > 550 || busScreenY < -50 || busScreenY > 550) return;

        const isMoving = (bus.speed ?? 0) > 5;
        elements.push(
          <TouchableOpacity
            key={bus.bus_id}
            style={[styles.marker, { left: busScreenX - 12, top: busScreenY - 24 }]}
            onPress={() => onBusTap?.(bus)}
            activeOpacity={0.7}
          >
            <View
              style={[
                styles.markerPinBus,
                isMoving ? styles.busMoving : styles.busStopped,
              ]}
            >
              <Text style={styles.markerText}>{bus.line_id}</Text>
            </View>
          </TouchableOpacity>
        );
      });
    }

    return elements;
  };

  return (
    <View style={[styles.container, styles.mapContainer, style]}>
      {/* Tiles */}
      <View style={styles.tileGrid}>{tiles}</View>
      {/* Markers */}
      {renderMarkers()}
      {/* Loading overlay — brief spinner while bus positions load */}
      {showLoading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="small" color="#1a73e8" />
          <Text style={styles.loadingText}>טוען מיקומי אוטובוסים...</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {},
  mapContainer: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#ddd',
    backgroundColor: '#e8e8e8',
  },
  tileGrid: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 512,
    height: 512,
  },
  marker: {
    position: 'absolute',
    alignItems: 'center',
    zIndex: 5,
  },
  markerPinStop: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#d32f2f',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 4,
  },
  markerPinBus: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 4,
  },
  busMoving: {
    backgroundColor: '#ff9800',
  },
  busStopped: {
    backgroundColor: '#9e9e9e',
  },
  userDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#1a73e8',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 4,
  },
  markerText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 11,
  },
  markerLabel: {
    marginTop: 2,
    backgroundColor: 'rgba(255,255,255,0.9)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    fontSize: 10,
    color: '#333',
    fontWeight: '600',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.8)',
    zIndex: 10,
  },
  loadingText: {
    marginTop: 8,
    fontSize: 12,
    color: '#666',
  },
});
