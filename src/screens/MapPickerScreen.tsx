/**
 * MapPickerScreen — Pick a bus stop by tapping on a map.
 * Renders OpenStreetMap tiles (no API key needed) with stop markers.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  SafeAreaView,
  Platform,
} from 'react-native';
import * as Location from 'expo-location';
import { Image } from 'expo-image';
import { useNavigation } from '@react-navigation/native';
import {
  getNearbyStops,
  searchBusStops,
  type BusStop,
} from '../services/transitApi';

// --- OSM Tile Helpers ---

const TILE_SIZE = 256;

function latLngToTileXY(
  lat: number, lng: number, zoom: number
): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = Math.floor(((lng + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n
  );
  return { x, y };
}

// --- Styles ---

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#e8e8e8',
  },
  header: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 50 : 10,
    left: 0,
    right: 0,
    zIndex: 10,
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  headerTitle: {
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
  searchContainer: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 100 : 60,
    left: 16,
    right: 16,
    zIndex: 10,
  },
  searchBar: {
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
  },
  tileGrid: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  marker: {
    position: 'absolute',
    alignItems: 'center',
    zIndex: 5,
  },
  markerPin: {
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
  markerText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 12,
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
  userDot: {
    position: 'absolute',
    width: 16,
    height: 16,
    borderRadius: 8,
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
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(26,115,232,0.2)',
    top: -8,
    left: -8,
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
    top: Platform.OS === 'ios' ? 155 : 115,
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

interface MapPickerScreenProps {
  onPickStop?: (stop: BusStop) => void;
}

export default function MapPickerScreen({ onPickStop }: MapPickerScreenProps) {
  const navigation = useNavigation<any>();
  const ZOOM = 14; // ~500m per tile, good neighborhood view

  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [nearbyStops, setNearbyStops] = useState<BusStop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Map pan state (offset from center in pixels)
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BusStop[]>([]);
  const [showSearchResults, setShowSearchResults] = useState(false);

  // Touch tracking for panning
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const panStartRef = useRef<{ x: number; y: number } | null>(null);

  // Fetch location and nearby stops
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        if (status !== 'granted') {
          setError('דרוש רשות מיקום כדי להציג מפה');
          setLoading(false);
          return;
        }

        const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        if (cancelled) return;
        setUserLocation({ lat: location.coords.latitude, lng: location.coords.longitude });

        // Fetch nearby stops
        const stops = await getNearbyStops(location.coords.latitude, location.coords.longitude, 3);
        if (!cancelled) {
          setNearbyStops(stops);
        }
      } catch (err) {
        console.error('[MapPicker] Error:', err);
        setError('נכשל בטעינת המפה');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Debounced search using ref-based pattern (avoids setState-in-effect lint rule)
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const performSearch = useCallback(
    async (query: string) => {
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
    },
    []
  );

  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => performSearch(searchQuery), 400);
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [searchQuery, performSearch]);

  const handleStopTap = useCallback(
    (stop: BusStop) => {
      if (onPickStop) {
        onPickStop(stop);
      } else {
        // Return selected stop to previous screen via params
        navigation.goBack({ stop });
      }
    },
    [navigation, onPickStop]
  );

  // Handle touch for panning — use onResponderGrant to capture start position
  const handleTouchMove = useCallback((e: any) => {
    if (!touchStartRef.current || !panStartRef.current) return;
    const { locationX, locationY } = e.nativeEvent;
    const dx = locationX - touchStartRef.current.x;
    const dy = locationY - touchStartRef.current.y;

    // Limit pan to prevent going too far off-center
    const maxPan = 100;
    setPanOffset({
      x: Math.max(-maxPan, Math.min(maxPan, panStartRef.current.x + dx)),
      y: Math.max(-maxPan, Math.min(maxPan, panStartRef.current.y + dy)),
    });
  }, []);

  const handleTouchEnd = useCallback(() => {
    touchStartRef.current = null;
    panStartRef.current = null;
  }, []);

  // Calculate tile positions
  const renderTiles = () => {
    if (!userLocation) return null;
    const tiles: React.ReactElement[] = [];
    const { lat, lng } = userLocation;

    // Center of screen in tile coordinates
    const centerTileXY = latLngToTileXY(lat, lng, ZOOM);

    // Visible tile range (~400x700px at zoom 14, ~500m per tile)
    const tileW = Math.ceil(400 / TILE_SIZE) + 2;
    const tileH = Math.ceil(700 / TILE_SIZE) + 2;

    const minTileX = centerTileXY.x - Math.floor(tileW / 2);
    const maxTileX = centerTileXY.x + Math.floor(tileW / 2);
    const minTileY = centerTileXY.y - Math.floor(tileH / 2);
    const maxTileY = centerTileXY.y + Math.floor(tileH / 2);

    for (let tx = minTileX; tx <= maxTileX; tx++) {
      // Wrap X to handle longitude wrapping
      const wrappedX = ((tx % Math.pow(2, ZOOM)) + Math.pow(2, ZOOM)) % Math.pow(2, ZOOM);
      for (let ty = minTileY; ty <= maxTileY; ty++) {
        // Cycle subdomains for better performance
        const subdomains = ['a', 'b', 'c'] as const;
        const subdomain = subdomains[(wrappedX + ty) % 3];
        const tileUrl = `https://${subdomain}.basemaps.cartocdn.com/rastertiles/voyager/${ZOOM}/${wrappedX}/${ty}@2x.png`;
        tiles.push(
          <Image
            key={`${wrappedX}-${ty}`}
            source={tileUrl}
            style={{
              position: 'absolute',
              width: TILE_SIZE,
              height: TILE_SIZE,
              left: (tx - centerTileXY.x) * TILE_SIZE + 256 + panOffset.x,
              top: (ty - centerTileXY.y) * TILE_SIZE + 350 + panOffset.y,
            }}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        );
      }
    }
    return tiles;
  };

  // Calculate marker positions
  const renderMarkers = () => {
    if (!userLocation) return null;
    const { lat, lng } = userLocation;
    const centerTileXY = latLngToTileXY(lat, lng, ZOOM);

    return nearbyStops.map((stop) => {
      const stopTileXY = latLngToTileXY(stop.lat, stop.lng, ZOOM);
      const screenX = (stopTileXY.x - centerTileXY.x) * TILE_SIZE + 256 + panOffset.x;
      const screenY = (stopTileXY.y - centerTileXY.y) * TILE_SIZE + 350 + panOffset.y;

      // Only render if within visible area
      if (screenX < -50 || screenX > 450 || screenY < -50 || screenY > 750) return null;

      return (
        <TouchableOpacity
          key={stop.id}
          style={[styles.marker, { left: screenX - 16, top: screenY - 32 }]}
          onPress={() => handleStopTap(stop)}
          activeOpacity={0.7}
        >
          <View style={styles.markerPin}>
            <Text style={styles.markerText}>{stop.id}</Text>
          </View>
          <Text style={styles.markerLabel}>{stop.name.length > 20 ? stop.name.slice(0, 18) + '…' : stop.name}</Text>
        </TouchableOpacity>
      );
    });
  };

  // Render user location dot (always at center of map)
  const renderUserDot = () => {
    if (!userLocation) return null;

    return (
      <View style={[styles.userDot, { left: 248 + panOffset.x, top: 342 + panOffset.y }]}>
        <View style={styles.userDotPulse} />
      </View>
    );
  };

  // Handle search result tap — center map on stop
  const handleSearchResultTap = async (stop: BusStop) => {
    setShowSearchResults(false);
    setSearchQuery('');
    // Recalculate pan to center on this stop
    if (!userLocation) return;
    const centerTileXY = latLngToTileXY(userLocation.lat, userLocation.lng, ZOOM);
    const stopTileXY = latLngToTileXY(stop.lat, stop.lng, ZOOM);

    // Calculate offset needed to center the stop on screen
    setPanOffset({
      x: -(stopTileXY.x - centerTileXY.x) * TILE_SIZE + 256,
      y: -(stopTileXY.y - centerTileXY.y) * TILE_SIZE + 350,
    });

    // Auto-select after a short delay
    setTimeout(() => handleStopTap(stop), 500);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>🗺️ בחר עצירה מהמפה</Text>
      </View>

      {/* Search bar */}
      <View style={styles.searchContainer}>
        <TouchableOpacity
          style={styles.searchBar}
          onPress={() => navigation.goBack()}
        >
          <Text style={{ color: '#999', fontSize: 16 }}>🔍 חפש עצירה...</Text>
        </TouchableOpacity>
      </View>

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
                {stop.name} {stop.city ? `— ${stop.city}` : ''}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Map area */}
      <View
        style={styles.mapContainer}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          const { locationX, locationY } = e.nativeEvent;
          touchStartRef.current = { x: locationX, y: locationY };
          panStartRef.current = { ...panOffset };
        }}
        onResponderMove={handleTouchMove}
        onResponderRelease={handleTouchEnd}
      >
        {/* Tiles */}
        <View style={styles.tileGrid}>
          {renderTiles()}
        </View>

        {/* User location */}
        {renderUserDot()}

        {/* Stop markers */}
        {renderMarkers()}
      </View>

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
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginTop: 16 }}>
            <Text style={{ fontSize: 16, color: '#1a73e8' }}>חזור אחורה</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}
