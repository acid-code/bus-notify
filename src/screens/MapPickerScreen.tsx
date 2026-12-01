/**
 * MapPickerScreen — Pick a bus stop by tapping on a map.
 * Uses react-native-maps for proper panning, zooming, and GPS positioning.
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
import MapView, { Marker, Callout, PROVIDER_DEFAULT } from 'react-native-maps';
import { useNavigation } from '@react-navigation/native';
import {
  getNearbyStops,
  searchBusStops,
  type BusStop,
} from '../services/transitApi';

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
  },
  userLocationMarker: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#1a73e8',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 4,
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

  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [nearbyStops, setNearbyStops] = useState<BusStop[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Map state
  const mapRef = useRef<MapView>(null);
  const [mapRegion, setMapRegion] = useState<{
    latitude: number;
    longitude: number;
    latitudeDelta: number;
    longitudeDelta: number;
  } | null>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BusStop[]>([]);
  const [showSearchResults, setShowSearchResults] = useState(false);

  // Debounce for stop fetches during panning
  const stopFetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastStopFetchCenterRef = useRef<{ lat: number; lng: number } | null>(null);

  // Fetch stops around a given center point (debounced)
  const fetchStopsAround = useCallback(async (lat: number, lng: number) => {
    try {
      const last = lastStopFetchCenterRef.current;
      if (last && Math.abs(last.lat - lat) < 0.002 && Math.abs(last.lng - lng) < 0.002) {
        return;
      }

      const stops = await getNearbyStops(lat, lng, 5);
      setNearbyStops(stops);
      lastStopFetchCenterRef.current = { lat, lng };
    } catch (err) {
      console.error('[MapPicker] Error fetching stops:', err);
    }
  }, []);

  // Fetch location and nearby stops (Highest accuracy for precision)
  const fetchLocation = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('דרוש רשות מיקום כדי להציג מפה');
        setLoading(false);
        return false;
      }

      // Use Highest accuracy for precise GPS positioning
      const location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      });

      const lat = location.coords.latitude;
      const lng = location.coords.longitude;

      setUserLocation({ latitude: lat, longitude: lng });
      setMapRegion({
        latitude: lat,
        longitude: lng,
        latitudeDelta: 0.05,
        longitudeDelta: 0.05,
      });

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

  // Refetch stops when map region changes significantly (debounced after panning stops)
  useEffect(() => {
    if (!mapRegion) return;
    if (stopFetchTimerRef.current) clearTimeout(stopFetchTimerRef.current);
    stopFetchTimerRef.current = setTimeout(() => {
      fetchStopsAround(mapRegion.latitude, mapRegion.longitude);
    }, 1000); // Wait 1s after panning stops before fetching
    return () => {
      if (stopFetchTimerRef.current) clearTimeout(stopFetchTimerRef.current);
    };
  }, [mapRegion?.latitude, mapRegion?.longitude, fetchStopsAround]);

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

  // Handle search result tap — fly to stop location then auto-select
  const handleSearchResultTap = useCallback(
    async (stop: BusStop) => {
      setShowSearchResults(false);
      setSearchQuery('');

      // Fly to stop location on map
      if (mapRef.current) {
        mapRef.current.animateToRegion({
          latitude: stop.lat,
          longitude: stop.lng,
          latitudeDelta: 0.01,
          longitudeDelta: 0.01,
        }, 1000);
      }

      // Auto-select after animation completes
      setTimeout(() => handleStopTap(stop), 1200);
    },
    [handleStopTap]
  );

  // Handle map region change (user panning/zooming)
  const handleRegionChangeComplete = useCallback(
    (region: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number }) => {
      setMapRegion(region);
    },
    []
  );

  // Go to my location button
  const goToMyLocation = useCallback(() => {
    if (mapRef.current && userLocation) {
      mapRef.current.animateToRegion({
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        latitudeDelta: mapRegion?.latitudeDelta || 0.05,
        longitudeDelta: mapRegion?.longitudeDelta || 0.05,
      }, 1000);
    }
  }, [userLocation, mapRegion]);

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

      {/* Map */}
      <MapView
        ref={mapRef}
        style={styles.mapContainer}
        provider={PROVIDER_DEFAULT}
        initialRegion={{
          latitude: 32.0853,
          longitude: 34.7818,
          latitudeDelta: 0.1,
          longitudeDelta: 0.1,
        }}
        {...(mapRegion && { region: mapRegion })}
        onRegionChangeComplete={handleRegionChangeComplete}
        showsUserLocation
        showsMyLocationButton={false}
        loadingEnabled
        mapType="standard"
      >
        {/* Custom user location marker (blue dot) */}
        {userLocation && (
          <Marker
            coordinate={{
              latitude: userLocation.latitude,
              longitude: userLocation.longitude,
            }}
            pinColor="#1a73e8"
          >
            <View style={styles.userLocationMarker} />
          </Marker>
        )}

        {/* Bus stop markers */}
        {nearbyStops.map((stop) => (
          <Marker
            key={stop.id}
            coordinate={{
              latitude: stop.lat,
              longitude: stop.lng,
            }}
            onPress={() => handleStopTap(stop)}
          >
            <View style={styles.markerPin}>
              <Text style={styles.markerText}>{stop.id}</Text>
            </View>
            <Callout tooltip>
              <View style={{ paddingHorizontal: 8 }}>
                <Text style={{ fontWeight: 'bold', fontSize: 14 }}>{stop.name}</Text>
                {stop.city && (
                  <Text style={{ fontSize: 12, color: '#666' }}>{stop.city}</Text>
                )}
              </View>
            </Callout>
          </Marker>
        ))}
      </MapView>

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
