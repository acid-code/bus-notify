import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import * as Location from 'expo-location';
import type { LocationObject } from 'expo-location';
import {
  getStopArrivals,
  type BusArrival,
  type BusStop,
} from '../services/transitApi';
import BusStopInfo from '../components/BusStopInfo';
import BusMap from '../components/BusMap';
import {
  scheduleStagedNotifications,
  cancelAllScheduled,
  requestNotificationPermissions,
} from '../services/notificationService';

interface RouteParams {
  lineId: string;
  lineName: string;
  stopId: string;
  stopName: string;
  stopLat: number;
  stopLng: number;
  desiredArrivalTime: string; // ISO string
  warningMinutes: number;
  urgentMinutes: number;
  goEnabled: boolean;
}

type NotificationStage = 'idle' | 'warning' | 'urgent' | 'go';

export default function MonitorScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  
  // Safe param extraction with defaults
  const params = route.params as RouteParams | undefined;
  const hasValidParams = !!params && params.lineId && params.stopId && params.desiredArrivalTime;

  const {
    lineId,
    lineName,
    stopId,
    stopName,
    stopLat,
    stopLng,
    desiredArrivalTime,
    warningMinutes = 6,
    urgentMinutes = 2,
    goEnabled = true,
  } = params || {} as RouteParams;

  const desiredDate = useMemo(() => {
    try {
      return new Date(desiredArrivalTime);
    } catch {
      return new Date();
    }
  }, [desiredArrivalTime]);
  const [now, setNow] = useState(new Date());
  const [arrivals, setArrivals] = useState<BusArrival[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notificationStage, setNotificationStage] = useState<NotificationStage>('idle');
  const [notificationsScheduled, setNotificationsScheduled] = useState(false);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [isMonitoring, setIsMonitoring] = useState(true);

  // Polling interval refs
  const pollingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const notificationCheckRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const locationSubscriptionRef = useRef<{ remove: () => void } | null>(null);

  async function startLocationTracking() {
    try {
      const locationSubscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 10000,
          distanceInterval: 10,
        },
        (location: LocationObject) => {
          if (location && location.coords) {
            setUserLocation({
              lat: location.coords.latitude,
              lng: location.coords.longitude,
            });
          }
        }
      );

      // Store subscription for cleanup
      locationSubscriptionRef.current = locationSubscription;
    } catch (err) {
      console.error('[Monitor] Location tracking error:', err);
    }
  }

  const handleLocationPermissionGranted = useCallback(async () => {
    await startLocationTracking();
  }, []);

  // Request permissions on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await requestNotificationPermissions();
      } catch (err) {
        console.warn('[Monitor] Notification permission failed (non-fatal):', err);
      }
      if (cancelled) return;
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        if (status === 'granted') {
          try {
            await handleLocationPermissionGranted();
          } catch (locErr) {
            console.warn('[Monitor] Location tracking failed (non-fatal):', locErr);
          }
        }
      } catch (err) {
        console.warn('[Monitor] Location permission failed (non-fatal):', err);
      }
    })();
    return () => { cancelled = true; };
  }, [handleLocationPermissionGranted]);

  // Fetch arrivals at stop
  const fetchLiveData = useCallback(async () => {
    try {
      setError(null);

      const arrivalsData = await getStopArrivals(stopId, lineId);

      if (arrivalsData) setArrivals(arrivalsData);
    } catch (err) {
      console.error('[Monitor] Fetch error:', err);
      setError('נכשל בטעינת הנתונים. נסה שוב.');
    } finally {
      setLoading(false);
    }
  }, [stopId, lineId]);

  // Check which notification stage we're in
  const checkNotificationStage = useCallback(() => {
    const minutesUntilDesired = (desiredDate.getTime() - now.getTime()) / (1000 * 60);

    if (minutesUntilDesired <= 0) {
      setNotificationStage('go');
    } else if (minutesUntilDesired <= urgentMinutes) {
      setNotificationStage('urgent');
    } else if (minutesUntilDesired <= warningMinutes) {
      setNotificationStage('warning');
    } else {
      setNotificationStage('idle');
    }
  }, [desiredDate, now, warningMinutes, urgentMinutes]);

  // Schedule notifications when screen mounts
  useEffect(() => {
    if (!notificationsScheduled) {
      scheduleStagedNotifications(
        desiredDate,
        warningMinutes,
        urgentMinutes,
        goEnabled ? 0 : undefined
      ).then(() => {
        setNotificationsScheduled(true);
      }).catch((err) => {
        console.error('[Monitor] Notification scheduling failed:', err);
      });
    }
  }, [desiredDate, warningMinutes, urgentMinutes, goEnabled, notificationsScheduled]);

  // Set up polling and notification stage checking (location is handled by permission flow)
  useEffect(() => {
    if (!isMonitoring) return;

    // Initial data fetch (deferred to avoid set-state-in-effect)
    Promise.resolve().then(fetchLiveData);

    // Poll every 30 seconds for live data
    pollingIntervalRef.current = setInterval(fetchLiveData, 30000);

    // Check notification stage every 10 seconds
    notificationCheckRef.current = setInterval(checkNotificationStage, 10000);

    return () => {
      if (pollingIntervalRef.current) clearInterval(pollingIntervalRef.current);
      if (notificationCheckRef.current) clearInterval(notificationCheckRef.current);
      // Stop location tracking
      if (locationSubscriptionRef.current) {
        locationSubscriptionRef.current.remove();
        locationSubscriptionRef.current = null;
      }
    };
  }, [isMonitoring, fetchLiveData, checkNotificationStage]);

  // Update "now" every second for countdown display
  useEffect(() => {
    if (!isMonitoring) return;
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [isMonitoring]);

  // Calculate time remaining
  function getTimeRemaining(): string {
    const diff = desiredDate.getTime() - now.getTime();
    if (diff <= 0) return 'עכשיו!';
    const minutes = Math.floor(diff / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);
    if (minutes > 0) {
      return `${minutes} דק' ${seconds} שנ';`;
    }
    return `${seconds} שנ';`;
  }

  // Find the next bus arrival
  function getNextBus(): BusArrival | null {
    const upcoming = arrivals
      .filter((a) => new Date(a.estimated_arrival || a.scheduled_arrival) > now)
      .sort(
        (a, b) =>
          new Date(a.estimated_arrival || a.scheduled_arrival).getTime() -
          new Date(b.estimated_arrival || b.scheduled_arrival).getTime()
      );
    return upcoming.length > 0 ? upcoming[0] : null;
  }

  const nextBus = getNextBus();

  // Stop monitoring and navigate back
  function handleStopMonitoring() {
    setIsMonitoring(false);
    cancelAllScheduled();
    navigation.goBack();
  }

  // Error UI for missing params
  if (!hasValidParams) {
    return (
      <View style={styles.container}>
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>❌ שגיאה: נתוני ניטור חסרים</Text>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.stopButton}>
            <Text style={styles.stopButtonText}>חזור לחיפוש</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      {/* Status header */}
      <View style={[
        styles.statusHeader,
        notificationStage === 'go' && styles.statusGo,
        notificationStage === 'urgent' && styles.statusUrgent,
        notificationStage === 'warning' && styles.statusWarning,
      ]}>
        {notificationStage === 'idle' && (
          <Text style={styles.statusText}>📡 ניטור פעיל</Text>
        )}
        {notificationStage === 'warning' && (
          <Text style={[styles.statusText, styles.textWarning]}>⏰ זמן להיערך!</Text>
        )}
        {notificationStage === 'urgent' && (
          <Text style={[styles.statusText, styles.textUrgent]}>🚨 האוטובוס בדרך!</Text>
        )}
        {notificationStage === 'go' && (
          <Text style={[styles.statusText, styles.textGo]}>🏃‍♂️ תצא עכשיו!</Text>
        )}
      </View>

      {/* Line & stop info */}
      <View style={styles.infoCard}>
        <Text style={styles.lineInfo}>🚌 קו {lineName}</Text>
        <Text style={styles.stopInfo}>📍 {stopName}</Text>
      </View>

      {/* Bus stop info with distance */}
      {stopLat && stopLng > 0 && (
        <BusStopInfo
          stopLat={stopLat}
          stopLng={stopLng}
          userLat={userLocation?.lat}
          userLng={userLocation?.lng}
          stopName={stopName}
        />
      )}

      {/* Countdown */}
      <View style={styles.countdownCard}>
        <Text style={styles.countdownLabel}>זמן נותר להגעה</Text>
        <Text style={styles.countdownValue}>{getTimeRemaining()}</Text>
        <Text style={styles.countdownTarget}>יעד: {desiredDate.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}</Text>
      </View>

      {/* Next bus info */}
      {nextBus && (
        <View style={styles.busCard}>
          <Text style={styles.busCardTitle}>🚌 אוטובוס הבא</Text>
          <Text style={styles.busLine}>{nextBus.line_name || lineName}</Text>
          <Text style={styles.busTime}>
            {nextBus.estimated_arrival
              ? new Date(nextBus.estimated_arrival).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })
              : new Date(nextBus.scheduled_arrival).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
          </Text>
          <Text style={styles.busDirection}>
            {nextBus.terminal || nextBus.direction || ''}
          </Text>
          {nextBus.real_time && (
            <View style={styles.realTimeBadge}>
              <Text style={styles.realTimeText}>⚡ בזמן אמת</Text>
            </View>
          )}
        </View>
      )}

      {/* Real-time arrivals list */}
      {arrivals.length > 0 && (
        <View style={styles.arrivalsCard}>
          <Text style={styles.busCardTitle}>📋 כל ההגעות לעצירה</Text>
          {arrivals.slice(0, 10).map((arrival, index) => (
            <View key={index} style={styles.arrivalItem}>
              <Text style={styles.arrivalLine}>{arrival.line_name || arrival.line_id}</Text>
              <Text style={styles.arrivalTime}>
                {arrival.estimated_arrival
                  ? new Date(arrival.estimated_arrival).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })
                  : '--:--'}
              </Text>
              {arrival.real_time && <View style={styles.realTimeDot} />}
            </View>
          ))}
        </View>
      )}

      {/* Real-time bus tracking map */}
      <View style={styles.mapSection}>
        <Text style={styles.busCardTitle}>🗺️ מעקב בזמן אמת</Text>
        <BusMap
          stop={{
            id: stopId,
            name: stopName,
            lat: stopLat,
            lng: stopLng,
          } as BusStop}
          userLat={userLocation?.lat}
          userLng={userLocation?.lng}
          lineId={lineId}
          style={{ height: 250 }}
        />
      </View>

      {/* Error state */}
      {error && (
        <TouchableOpacity style={styles.errorCard} onPress={fetchLiveData}>
          <Text style={styles.errorText}>{error}</Text>
          <Text style={styles.retryText}>לחץ להרצה מחדש</Text>
        </TouchableOpacity>
      )}

      {/* Loading */}
      {loading && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#1a73e8" />
          <Text style={styles.loadingText}>טוען נתונים...</Text>
        </View>
      )}

      {/* Stop monitoring button */}
      <TouchableOpacity style={styles.stopButton} onPress={handleStopMonitoring}>
        <Text style={styles.stopButtonText}>⏹ עצור ניטור</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  statusHeader: {
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
    backgroundColor: '#e3f2fd',
  },
  statusGo: {
    backgroundColor: '#d32f2f',
  },
  statusUrgent: {
    backgroundColor: '#ff9800',
  },
  statusWarning: {
    backgroundColor: '#ffc107',
  },
  statusText: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#1a73e8',
  },
  textWarning: {
    color: '#333',
  },
  textUrgent: {
    color: '#fff',
  },
  textGo: {
    color: '#fff',
    fontSize: 26,
  },
  infoCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    margin: 16,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  lineInfo: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  stopInfo: {
    fontSize: 15,
    color: '#666',
    marginTop: 4,
  },
  countdownCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 24,
    marginHorizontal: 16,
    marginBottom: 16,
    borderWidth: 2,
    borderColor: '#1a73e8',
    alignItems: 'center',
  },
  countdownLabel: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  countdownValue: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#1a73e8',
  },
  countdownTarget: {
    fontSize: 14,
    color: '#999',
    marginTop: 4,
  },
  busCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  busesCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  arrivalsCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  busCardTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  busLine: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#1a73e8',
  },
  busTime: {
    fontSize: 20,
    color: '#333',
    marginTop: 4,
  },
  busDirection: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
  realTimeBadge: {
    backgroundColor: '#e8f5e9',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
    marginTop: 8,
  },
  realTimeText: {
    fontSize: 12,
    color: '#2e7d32',
    fontWeight: 'bold',
  },
  busPositionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  busDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#1a73e8',
    marginLeft: 8,
  },
  busPositionText: {
    fontSize: 14,
    color: '#333',
    flex: 1,
    marginRight: 8,
  },
  busDistanceText: {
    fontSize: 12,
    color: '#999',
  },
  arrivalItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  arrivalLine: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    flex: 1,
  },
  arrivalTime: {
    fontSize: 16,
    color: '#666',
    marginLeft: 8,
  },
  realTimeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#4caf50',
    marginRight: 8,
  },
  errorCard: {
    backgroundColor: '#ffebee',
    borderRadius: 12,
    padding: 16,
    marginHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#ef9a9a',
    alignItems: 'center',
  },
  errorText: {
    fontSize: 14,
    color: '#d32f2f',
  },
  retryText: {
    fontSize: 14,
    color: '#1a73e8',
    fontWeight: 'bold',
    marginTop: 4,
  },
  loadingOverlay: {
    padding: 20,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 14,
    color: '#666',
    marginTop: 8,
  },
  stopButton: {
    backgroundColor: '#d32f2f',
    borderRadius: 12,
    padding: 16,
    margin: 16,
    marginBottom: 40,
    alignItems: 'center',
  },
  stopButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  mapSection: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
});
