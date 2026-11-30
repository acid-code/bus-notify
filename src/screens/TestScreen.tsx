import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function TestScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>🚌 BusNotify Israel</Text>
      <Text style={styles.subtitle}>האפליקציה עובדת!</Text>
      <Text style={styles.info}>הכל תקין - ניתן להתחיל לבנות</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1a73e8',
    marginBottom: 16,
  },
  subtitle: {
    fontSize: 20,
    color: '#333',
    marginBottom: 8,
  },
  info: {
    fontSize: 14,
    color: '#999',
  },
});
