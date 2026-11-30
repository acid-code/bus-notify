import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { searchBusStops, getLinesAtStop, type BusStop } from '../services/transitApi';

export default function SearchScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  
  // Step 1: Stop search
  const [stopQuery, setStopQuery] = useState('');
  const [stopResults, setStopResults] = useState<BusStop[]>([]);
  const [selectedStop, setSelectedStop] = useState<BusStop | null>(null);
  const [stopLoading, setStopLoading] = useState(false);

  // Step 2: Lines at stop (shown after stop is selected)
  const [availableLines, setAvailableLines] = useState<{ id: string; name: string; operator_name: string }[]>([]);
  const [selectedLine, setSelectedLine] = useState<string | null>(null);
  const [lineLoading, setLineLoading] = useState(false);

  // Debounced stop search
  const debouncedStopSearch = useCallback(
    (query: string) => {
      if (query.length < 2) {
        setStopResults([]);
        return;
      }
      setStopLoading(true);
      searchBusStops(query)
        .then((results) => {
          setStopResults(results);
        })
        .catch(() => setStopResults([]))
        .finally(() => setStopLoading(false));
    },
    []
  );

  const handleStopSelect = async (stop: BusStop) => {
    setSelectedStop(stop);
    setAvailableLines([]);
    setSelectedLine(null);
    
    // Fetch available lines at this stop
    setLineLoading(true);
    try {
      const lines = await getLinesAtStop(stop.id);
      setAvailableLines(lines);
    } catch {
      setAvailableLines([]);
    } finally {
      setLineLoading(false);
    }
  };

  // Handle stop returned from MapPicker
  useFocusEffect(
    useCallback(() => {
      const mapStop = route.params?.stop as BusStop | undefined;
      if (mapStop) {
        handleStopSelect(mapStop);
        navigation.setParams({ stop: undefined });
      }
    }, [route.params, navigation])
  );

  // Navigate to map picker
  const handleMapPick = useCallback(() => {
    navigation.navigate('MapPicker' as never);
  }, [navigation]);

  const handleSubmit = () => {
    if (selectedStop && selectedLine) {
      navigation.navigate('TimePicker', {
        lineId: selectedLine,
        lineName: selectedLine,
        stopId: selectedStop.id,
        stopName: selectedStop.name,
        stopLat: selectedStop.lat,
        stopLng: selectedStop.lng,
      });
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      {/* Map picker button */}
      <TouchableOpacity
        style={styles.mapButton}
        onPress={handleMapPick}
      >
        <Text style={styles.mapButtonText}>🗺️ בחר עצירה מהמפה</Text>
      </TouchableOpacity>

      {/* Step 1: Search Stop */}
      <View style={styles.section}>
        <Text style={styles.stepLabel}>שלב 1: חפש עצירה</Text>
        <TextInput
          style={styles.input}
          placeholder="חפש עצירה (למשל: רוטשילד/הרצל)"
          value={stopQuery}
          onChangeText={(text) => {
            setStopQuery(text);
            debouncedStopSearch(text);
          }}
          autoCapitalize="none"
        />
        {stopLoading && <ActivityIndicator style={{ marginTop: 8 }} size="small" color="#1a73e8" />}
        
        {stopResults.length > 0 && (
          <FlatList
            data={stopResults}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[
                  styles.listItem,
                  selectedStop?.id === item.id && styles.listItemSelected,
                ]}
                onPress={() => handleStopSelect(item)}
              >
                <Text style={styles.listItemText}>
                  {item.name} {item.city ? ` — ${item.city}` : ''}
                </Text>
              </TouchableOpacity>
            )}
            style={styles.resultsList}
          />
        )}
      </View>

      {/* Step 2: Choose Line */}
      <View style={[styles.section, !selectedStop && styles.dimmed]}>
        <Text style={styles.stepLabel}>שלב 2: בחר קו</Text>
        
        {lineLoading ? (
          <ActivityIndicator size="small" color="#1a73e8" style={{ marginTop: 8 }} />
        ) : availableLines.length > 0 ? (
          <FlatList
            data={availableLines}
            keyExtractor={(item) => item.id}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={[
                  styles.listItem,
                  selectedLine === item.id && styles.listItemSelected,
                ]}
                onPress={() => setSelectedLine(item.id)}
              >
                <Text style={styles.listItemText}>
                  קו {item.name} {item.operator_name ? `(${item.operator_name})` : ''}
                </Text>
              </TouchableOpacity>
            )}
            style={styles.resultsList}
          />
        ) : selectedStop && !lineLoading ? (
          <Text style={styles.noLines}>אין קוים זמינים לעצירה זו כרגע</Text>
        ) : null}
      </View>

      {/* Selected summary */}
      {(selectedStop || selectedLine) && (
        <View style={styles.summary}>
          {selectedStop && (
            <Text style={styles.summaryItem}>
              📍 עצירה: {selectedStop.name}
            </Text>
          )}
          {selectedLine && (
            <Text style={styles.summaryItem}>
              🚌 קו: {selectedLine}
            </Text>
          )}
        </View>
      )}

      {/* Submit button */}
      <TouchableOpacity
        style={[
          styles.submitButton,
          !(selectedStop && selectedLine) && styles.submitButtonDisabled,
        ]}
        onPress={handleSubmit}
        disabled={!selectedStop || !selectedLine}
      >
        <Text style={styles.submitButtonText}>המשך לבחירת זמן ←</Text>
      </TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
    backgroundColor: '#f5f5f5',
  },
  section: {
    marginBottom: 20,
  },
  dimmed: {
    opacity: 0.5,
  },
  stepLabel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 8,
  },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 12,
    padding: 14,
    fontSize: 16,
  },
  resultsList: {
    maxHeight: 200,
    marginTop: 8,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  listItem: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  listItemSelected: {
    backgroundColor: '#e3f2fd',
  },
  listItemText: {
    fontSize: 15,
    color: '#333',
  },
  noLines: {
    padding: 16,
    textAlign: 'center',
    color: '#999',
    fontSize: 14,
  },
  summary: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  summaryItem: {
    fontSize: 15,
    color: '#333',
    marginVertical: 4,
  },
  submitButton: {
    backgroundColor: '#1a73e8',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  submitButtonDisabled: {
    backgroundColor: '#90caf9',
  },
  mapButton: {
    backgroundColor: '#4caf50',
    borderRadius: 12,
    padding: 14,
    alignItems: 'center',
    marginBottom: 16,
  },
  mapButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
});
