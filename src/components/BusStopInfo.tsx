import React from 'react';
import { StyleSheet, View, Text } from 'react-native';

interface BusStopInfoProps {
  stopLat: number;
  stopLng: number;
  userLat?: number | null;
  userLng?: number | null;
  stopName: string;
}

export default function BusStopInfo({ stopLat, stopLng, userLat, userLng, stopName }: BusStopInfoProps) {
  const distance = userLat && userLng
    ? calculateDistance(userLat, userLng, stopLat, stopLng)
    : null;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>📍 {stopName}</Text>
      <Text style={styles.details}>
        מיקום: {stopLat.toFixed(5)}, {stopLng.toFixed(5)}
      </Text>
      {distance !== null && (
        <Text style={[styles.details, styles.distance]}>
          🚶 ממך: {distance < 1 ? `${Math.round(distance * 1000)} מטר` : `${distance.toFixed(1)} קמ`}
        </Text>
      )}
    </View>
  );
}

function calculateDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginBottom: 16,
    padding: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1a73e8',
    marginBottom: 8,
  },
  details: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  distance: {
    fontWeight: 'bold',
    color: '#d32f2f',
    marginTop: 8,
    fontSize: 16,
  },
});
