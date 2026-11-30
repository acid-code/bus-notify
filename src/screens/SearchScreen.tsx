import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  SafeAreaView,
} from 'react-native';
import { useNavigation, useFocusEffect, useRoute } from '@react-navigation/native';
import { searchBusStops, getLinesAtStop, type BusStop } from '../services/transitApi';

// Reusable scrollable list component (replaces FlatList to avoid nested scroll issues)
function ScrollableResults<T extends { id: string | number }>({
  data,
  renderItem,
}: {
  data: T[];
  renderItem: (item: T, index: number) => React.ReactElement;
}) {
  return (
    <ScrollView
      style={scrollableResultsStyles.resultsScroll}
      nestedScrollEnabled={true}
      showsVerticalScrollIndicator={true}
    >
      {data.map((item, index) => renderItem(item, index))}
    </ScrollView>
  );
}

const scrollableResultsStyles = StyleSheet.create({
  resultsScroll: {
    maxHeight: 200,
    marginTop: 8,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ddd',
  },
});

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
          setStopResults(results.slice(0, 50));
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

  const isReady = !!selectedStop && !!selectedLine;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        style={styles.scrollContainer}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={true}
        contentContainerStyle={styles.scrollContent}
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
          {stopLoading && (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color="#1a73e8" />
            </View>
          )}

          {stopResults.length > 0 && (
            <ScrollableResults data={stopResults} renderItem={(item) => (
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
            )} />
          )}
        </View>

        {/* Step 2: Choose Line */}
        <View style={[styles.section, !selectedStop && styles.dimmed]}>
          <Text style={styles.stepLabel}>שלב 2: בחר קו</Text>

          {lineLoading ? (
            <ActivityIndicator size="small" color="#1a73e8" style={{ marginTop: 8 }} />
          ) : availableLines.length > 0 ? (
            <ScrollableResults data={availableLines} renderItem={(item) => (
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
            )} />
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

        {/* Spacer to push submit button above the bottom safe area */}
        <View style={styles.bottomSpacer} />
      </ScrollView>

      {/* Submit button — sticky at bottom, outside scroll */}
      <View style={styles.submitContainer}>
        <TouchableOpacity
          style={[
            styles.submitButton,
            !isReady && styles.submitButtonDisabled,
          ]}
          onPress={handleSubmit}
          disabled={!isReady}
        >
          <Text style={styles.submitButtonText}>המשך לבחירת זמן ←</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  scrollContainer: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 80, // space for sticky submit button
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
  loadingContainer: {
    marginTop: 8,
    alignItems: 'center',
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
  bottomSpacer: {
    height: 20,
  },
  submitContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 16,
    paddingBottom: 32, // extra for safe area on iOS
    backgroundColor: '#f5f5f5',
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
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
  submitButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
});
