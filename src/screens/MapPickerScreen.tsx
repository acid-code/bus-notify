/**
 * MapPickerScreen — Pick a bus stop by tapping on a map.
 * Renders Esri ArcGIS tiles with stop markers using manual tile rendering.
 * Uses High accuracy GPS and PanResponder for smooth panning.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  PanResponder,
  Animated,
} from 'react-native';
import * as Location from 'expo-location';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import {
  getNearbyStops,
  searchBusStops,
  type BusStop,
} from '../services/transitApi';

// --- Tile Helpers ---

const TILE_SIZE = 256;
const ZOOM = 14;

function latLngToTileXYAtZoom(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

// Convert pixel delta to lat/lng change at given zoom level (inverse Mercator)
function pixelDeltaToLatLng(
  pixelDx: number,
  pixelDy: number,
  centerLat: number,
  centerLng: number,
  zoom: number
): { latDelta: number; lngDelta: number } {
  const n = Math.pow(2, zoom);

  // Longitude: linear relationship with pixels
  const lngDelta = -(pixelDx / TILE_SIZE) * (360 / n);

  // Latitude: use inverse Mercator projection
  const mercY = Math.log(Math.tan(Math.PI / 4 + (centerLat * Math.PI) / 360));
  const newMercY = mercY + (pixelDy / TILE_SIZE) * (2 * Math.PI) / n;
  const latDelta = ((Math.atan(Math.sinh(newMercY)) * 180) / Math.PI) - centerLat;

  return { latDelta, lngDelta };
}

// --- Styles ---

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#e8e8e8',
  },
  headerTitle: {
    position: 'absolute',
    top: 10,
    left: 0,
    right: 0,
    zIndex: 10,
    alignItems: 'center',
  },
  headerText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    backgroundColor: 'rgba(26,115,232,0.9)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
  },
  searchBar: {
    position: 'absolute',
    top: 60,
    left: 16,
    right: 16,
    zIndex: 10,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  searchPlaceholder: {
    color: '#999',
    fontSize: 16,
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#e8e8e8',
  },
  marker: {
    alignItems: 'center',
    zIndex: 5,
  },
  markerPin: {
    width: 36,
    height: 36,
    borderRadius: 18,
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
  markerText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 12,
  },
  userDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#1a73e8',
    borderWidth: 3,
    borderColor: '#fff',
    zIndex: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 4,
  },
  userDotPulse: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(26,115,232,0.2)',
    top: -8,
    left: -8,
  },
  refreshButton: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    zIndex: 10,
    backgroundColor: '#1a73e8',
    borderRadius: 24,
    paddingVertical: 10,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 5,
  },
  refreshButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(240,240,240,0.85)',
    zIndex: 20,
  },
  searchResults: {
    position: 'absolute',
    top: 115,
    left: 16,
    right: 16,
    maxHeight: 200,
    backgroundColor: '#fff',
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 5,
    zIndex: 15,
    overflow: 'hidden',
  },
  searchResultItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  searchResultText: {
    fontSize: 14,
    color: '#333',
  },
});

// --- Component ---

export default function MapPickerScreen() {
  const navigation = useNavigation<any>();

  // GPS location (ref for pan responder callbacks)
  const userLocationRef = useRef<{ lat: number; lng: number } | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);

  // Map center in lat/lng (ref for pan responder callbacks)
  const mapCenterRef = useRef<{ lat: number; lng: number } | null>(null);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number } | null>(null);

  // Stops near current viewport center
  const [nearbyStops, setNearbyStops] = useState<BusStop[]>([]);

  // UI state
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Pulse animation for user location dot
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // Debounce timer for stop fetches (fires after panning stops)
  const stopFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastStopFetchCenterRef = useRef<{ lat: number; lng: number } | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BusStop[]>([]);
  const [showSearchResults, setShowSearchResults] = useState(false);

  // Keep refs in sync with latest state values
  useEffect(() => { userLocationRef.current = userLocation; }, [userLocation]);
  useEffect(() => { mapCenterRef.current = mapCenter; }, [mapCenter]);

  // Start pulse animation
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 2.5, duration: 1500, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  // Fetch stops around a given lat/lng (debounced)
  const fetchStopsAround = useCallback(async (lat: number, lng: number) => {
    try {
      const last = lastStopFetchCenterRef.current;
      if (last && Math.abs(last.lat - lat) < 0.002 && Math.abs(last.lng - lng) < 0.002) {
        return; // Already fetched for this area
      }

      const stops = await getNearbyStops(lat, lng, 5); // 5km radius
      setNearbyStops(stops);
      lastStopFetchCenterRef.current = { lat, lng };
    } catch (err) {
      console.error('[MapPicker] Error fetching stops:', err);
    }
  }, []);

  // Fetch location and nearby stops (Highest accuracy for precise GPS)
  const fetchLocation = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('דרוש רשות מיקום כדי להציג מפה');
        setLoading(false);
        return false;
      }

      // Use Highest accuracy for precise GPS positioning (~1-3m)
      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
      const lat = location.coords.latitude;
      const lng = location.coords.longitude;

      setUserLocation({ lat, lng });
      mapCenterRef.current = { lat, lng };
      setMapCenter({ lat, lng });

      // Fetch nearby stops around initial GPS
      fetchStopsAround(lat, lng);
      return true;
    } catch (err) {
      console.error('[MapPicker] Error fetching location:', err);
      setError('נכשל בטעינת המיקום. נסה שוב.');
      setLoading(false);
      return false;
    }
  }, [fetchStopsAround]);

  // Initial fetch
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const ok = await fetchLocation();
      if (!cancelled && ok) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [fetchLocation]);

  // PanResponder — uses refs so callbacks always read current values at call time
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        // Initialize map center if not set yet
        if (!mapCenterRef.current && userLocationRef.current) {
          mapCenterRef.current = userLocationRef.current;
          setMapCenter(userLocationRef.current);
        }
      },
      onPanResponderMove: (_evt, gestureState) => {
        const center = mapCenterRef.current;
        if (!center) return;

        // Convert pixel delta to lat/lng change using inverse Mercator
        const { latDelta, lngDelta } = pixelDeltaToLatLng(
          gestureState.dx,
          gestureState.dy,
          center.lat,
          center.lng,
          ZOOM
        );

        mapCenterRef.current = {
          lat: center.lat + latDelta,
          lng: center.lng + lngDelta,
        };
        setMapCenter(mapCenterRef.current);
      },
    })
  ).current;

  // Refetch stops when map center changes significantly (debounced after panning stops)
  useEffect(() => {
    if (!mapCenter) return;
    if (stopFetchTimerRef.current) clearTimeout(stopFetchTimerRef.current);
    stopFetchTimerRef.current = setTimeout(() => {
      fetchStopsAround(mapCenter.lat, mapCenter.lng);
    }, 1000); // Wait 1s after panning stops before fetching new stops
    return () => {
      if (stopFetchTimerRef.current) clearTimeout(stopFetchTimerRef.current);
    };
  }, [mapCenter?.lat, mapCenter?.lng, fetchStopsAround]);

  // Debounced search
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const performSearch = useCallback(async (query: string) => {
    if (query.length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }
    try {
      const results = await searchBusStops(query);
      setSearchResults(results);
      setShowSearchResults(results.length > 0);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => performSearch(searchQuery), 400);
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [searchQuery, performSearch]);

  const handleStopTap = useCallback(
    (stop: BusStop) => {
      navigation.goBack({ stop });
    },
    [navigation]
  );

  // Handle search result tap — center map on stop then auto-select
  const handleSearchResultTap = useCallback(
    async (stop: BusStop) => {
      setShowSearchResults(false);
      setSearchQuery('');
      mapCenterRef.current = { lat: stop.lat, lng: stop.lng };
      setMapCenter({ lat: stop.lat, lng: stop.lng });

      // Auto-select after a short delay
      setTimeout(() => handleStopTap(stop), 500);
    },
    [handleStopTap]
  );

  // Calculate tile positions based on map center
  const renderTiles = () => {
    const center = mapCenter;
    if (!center) return null;
    const tiles: React.ReactElement[] = [];

    const centerTileXY = latLngToTileXYAtZoom(center.lat, center.lng, ZOOM);

    // Visible tile range (~400x700px at zoom 14)
    const tileW = Math.ceil(400 / TILE_SIZE) + 2;
    const tileH = Math.ceil(700 / TILE_SIZE) + 2;

    const minTileX = centerTileXY.x - Math.floor(tileW / 2);
    const maxTileX = centerTileXY.x + Math.floor(tileW / 2);
    const minTileY = centerTileXY.y - Math.floor(tileH / 2);
    const maxTileY = centerTileXY.y + Math.floor(tileH / 2);

    for (let tx = minTileX; tx <= maxTileX; tx++) {
      const wrappedX = ((tx % Math.pow(2, ZOOM)) + Math.pow(2, ZOOM)) % Math.pow(2, ZOOM);
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        const tileUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${ZOOM}/${ty}/${wrappedX}`;

        tiles.push(
          <Image
            key={`${wrappedX}-${ty}`}
            source={tileUrl}
            style={{
              position: 'absolute',
              width: TILE_SIZE,
              height: TILE_SIZE,
              left: (tx - centerTileXY.x) * TILE_SIZE + 256,
              top: (ty - centerTileXY.y) * TILE_SIZE + 350,
            }}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        );
      }
    }
    return tiles;
  };

  // Calculate marker positions based on map center
  const renderMarkers = () => {
    const center = mapCenter;
    if (!center) return null;
    const cx = latLngToTileXYAtZoom(center.lat, center.lng, ZOOM).x;
    const cy = latLngToTileXYAtZoom(center.lat, center.lng, ZOOM).y;

    return nearbyStops.map((stop) => {
      const stopTileXY = latLngToTileXYAtZoom(stop.lat, stop.lng, ZOOM);
      const screenX = (stopTileXY.x - cx) * TILE_SIZE + 256;
      const screenY = (stopTileXY.y - cy) * TILE_SIZE + 350;

      // Only render if within visible area
      if (screenX < -50 || screenX > 450 || screenY < -50 || screenY > 750) return null;

      return (
        <TouchableOpacity
          key={stop.id}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          onPress={() => handleStopTap(stop)}
          activeOpacity={0.7}
          style={[styles.marker, { left: screenX - 18, top: screenY - 36 }]}
        >
          <View style={styles.markerPin}>
            <Text style={styles.markerText}>{stop.id}</Text>
          </View>
        </TouchableOpacity>
      );
    });
  };

  // Render user location dot (positioned at real GPS coords on map world)
  const renderUserDot = () => {
    if (!userLocation || !mapCenter) return null;

    // Calculate screen position from GPS lat/lng relative to map center
    const cx = latLngToTileXYAtZoom(mapCenter.lat, mapCenter.lng, ZOOM).x;
    const cy = latLngToTileXYAtZoom(mapCenter.lat, mapCenter.lng, ZOOM).y;
    const userTileXY = latLngToTileXYAtZoom(userLocation.lat, userLocation.lng, ZOOM);
    const screenX = (userTileXY.x - cx) * TILE_SIZE + 256;
    const screenY = (userTileXY.y - cy) * TILE_SIZE + 350;

    return (
      <View style={[styles.userDot, { left: screenX - 10, top: screenY - 10 }]}>
        <Animated.View
          style={[
            styles.userDotPulse,
            {
              transform: [{ scale: pulseAnim }],
              opacity: pulseAnim.interpolate({
                inputRange: [1, 2.5],
                outputRange: [0.6, 0],
              }),
            },
          ]}
        />
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.headerTitle}>
        <Text style={styles.headerText}>🗺️ בחר עצירה מהמפה</Text>
      </View>

      {/* Search bar */}
      <TouchableOpacity
        style={styles.searchBar}
        onPress={() => navigation.goBack()}
      >
        <Text style={styles.searchPlaceholder}>🔍 חפש עצירה...</Text>
      </TouchableOpacity>

      {/* Search results dropdown */}
      {showSearchResults && searchResults.length > 0 && (
        <View style={styles.searchResults}>
          {searchResults.slice(0, 5).map((stop) => (
            <TouchableOpacity
              key={stop.id}
              style={styles.searchResultItem}
              onPress={() => handleSearchResultTap(stop)}
            >
              <Text style={styles.searchResultText}>
                {stop.name} {stop.city ? ` — ${stop.city}` : ''}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Map area with PanResponder for panning */}
      <View
        style={styles.mapContainer}
        {...panResponder.panHandlers}
      >
        {/* Tiles */}
        {renderTiles()}

        {/* User location dot (moves with map world, not stuck to screen) */}
        {renderUserDot()}

        {/* Stop markers */}
        {renderMarkers()}
      </View>

      {/* Refresh location button */}
      {userLocation && !loading && (
        <TouchableOpacity style={styles.refreshButton} onPress={() => fetchLocation()}>
          <Text style={styles.refreshButtonText}>📍 עדכן מיקום</Text>
        </TouchableOpacity>
      )}

      {/* Loading overlay */}
      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#1a73e8" />
          <Text style={{ marginTop: 12, fontSize: 16, color: '#666' }}>טוען מפה...</Text>
        </View>
      )}

      {/* Error */}
      {error && (
        <View style={styles.loadingOverlay}>
          <Text style={{ fontSize: 16, color: '#d32f2f', textAlign: 'center', paddingHorizontal: 32 }}>{error}</Text>
          <TouchableOpacity onPress={() => fetchLocation()} style={{ marginTop: 16 }}>
            <Text style={{ fontSize: 16, color: '#1a73e8' }}>נסה שוב</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}
