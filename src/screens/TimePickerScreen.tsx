import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';

interface RouteParams {
  lineId: string;
  lineName: string;
  stopId: string;
  stopName: string;
  stopLat?: number;
  stopLng?: number;
}

export default function TimePickerScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { lineId, lineName, stopId, stopName, stopLat, stopLng } = route.params as RouteParams;

  // Selected date & time
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [selectedHour, setSelectedHour] = useState(8);
  const [selectedMinute, setSelectedMinute] = useState(0);

  // Notification preferences
  const [warningMinutes, setWarningMinutes] = useState(6);
  const [urgentMinutes, setUrgentMinutes] = useState(2);
  const [goEnabled, setGoEnabled] = useState(true);

  // Check if the selected time is in the past
  const desiredTime = new Date(selectedDate);
  desiredTime.setHours(selectedHour, selectedMinute, 0, 0);
  const isPast = desiredTime <= new Date();

  // Quick-select time buttons (15, 30, 60 min from now)
  const quickTimes = [
    { label: '+15 דק', minutes: 15 },
    { label: '+30 דק', minutes: 30 },
    { label: '+60 דק', minutes: 60 },
    { label: '+90 דק', minutes: 90 },
  ];

  const handleQuickTime = (minutesFromNow: number) => {
    const now = new Date();
    const target = new Date(now.getTime() + minutesFromNow * 60 * 1000);
    setSelectedDate(target);
    setSelectedHour(target.getHours());
    setSelectedMinute(target.getMinutes());
  };

  const handleSubmit = () => {
    if (isPast) return;

    navigation.navigate('Monitor', {
      lineId,
      lineName,
      stopId,
      stopName,
      stopLat: stopLat ?? 0,
      stopLng: stopLng ?? 0,
      desiredArrivalTime: desiredTime.toISOString(),
      warningMinutes,
      urgentMinutes,
      goEnabled,
    });
  };

  // Hour and minute arrays
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const minutes = [0, 15, 30, 45];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Selected line & stop summary */}
      <View style={styles.summaryCard}>
        <Text style={styles.summaryLine}>🚌 קו {lineName}</Text>
        <Text style={styles.summaryStop}>📍 {stopName}</Text>
      </View>

      {/* Quick time selection */}
      <Text style={styles.sectionTitle}>בחירה מהירה</Text>
      <View style={styles.quickTimesRow}>
        {quickTimes.map((qt) => (
          <TouchableOpacity
            key={qt.minutes}
            style={styles.quickTimeButton}
            onPress={() => handleQuickTime(qt.minutes)}
          >
            <Text style={styles.quickTimeText}>{qt.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Date picker */}
      <Text style={styles.sectionTitle}>תאריך</Text>
      <TouchableOpacity
        style={styles.dateButton}
        onPress={() => {
          const tomorrow = new Date(selectedDate);
          tomorrow.setDate(tomorrow.getDate() + 1);
          setSelectedDate(tomorrow);
        }}
      >
        <Text style={styles.dateButtonText}>
          {selectedDate.toDateString()}{' '}
          <Text style={{ color: '#1a73e8' }}>+ מחר →</Text>
        </Text>
      </TouchableOpacity>

      {/* Time picker */}
      <Text style={styles.sectionTitle}>זמן הגעה רצוי לעצירה</Text>
      <View style={styles.timePickerRow}>
        {/* Hours */}
        <ScrollView style={styles.timeColumn}>
          {hours.map((h) => (
            <TouchableOpacity
              key={h}
              style={[
                styles.timeOption,
                selectedHour === h && styles.timeOptionSelected,
              ]}
              onPress={() => setSelectedHour(h)}
            >
              <Text
                style={[
                  styles.timeOptionText,
                  selectedHour === h && styles.timeOptionTextSelected,
                ]}
              >
                {String(h).padStart(2, '0')}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.timeSeparator}>:</Text>

        {/* Minutes */}
        <ScrollView style={styles.timeColumn}>
          {minutes.map((m) => (
            <TouchableOpacity
              key={m}
              style={[
                styles.timeOption,
                selectedMinute === m && styles.timeOptionSelected,
              ]}
              onPress={() => setSelectedMinute(m)}
            >
              <Text
                style={[
                  styles.timeOptionText,
                  selectedMinute === m && styles.timeOptionTextSelected,
                ]}
              >
                {String(m).padStart(2, '0')}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Selected time display */}
      <View style={styles.selectedTimeDisplay}>
        <Text style={styles.selectedTimeText}>
          ⏰ {String(selectedHour).padStart(2, '0')}:{String(selectedMinute).padStart(2, '0')}
        </Text>
        {isPast && <Text style={styles.pastWarning}>⚠️ הזמן שנבחר עבר!</Text>}
      </View>

      {/* Notification settings */}
      <View style={styles.settingsCard}>
        <Text style={styles.sectionTitle}>הגדרות התראות</Text>

        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>
            {'⏰ אזהרה ראשונה ('}{warningMinutes}{' דקות לפני)'}
          </Text>
          <View style={styles.settingButtons}>
            {[3, 5, 6, 10].map((min) => (
              <TouchableOpacity
                key={min}
                style={[
                  styles.settingBtn,
                  warningMinutes === min && styles.settingBtnSelected,
                ]}
                onPress={() => setWarningMinutes(min)}
              >
                <Text
                  style={[
                    styles.settingBtnText,
                    warningMinutes === min && styles.settingBtnTextSelected,
                  ]}
                >
                  {min}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>
            {'🚨 התראה דחופה ('}{urgentMinutes}{' דקות לפני)'}
          </Text>
          <View style={styles.settingButtons}>
            {[1, 2, 3].map((min) => (
              <TouchableOpacity
                key={min}
                style={[
                  styles.settingBtn,
                  urgentMinutes === min && styles.settingBtnSelected,
                ]}
                onPress={() => setUrgentMinutes(min)}
              >
                <Text
                  style={[
                    styles.settingBtnText,
                    urgentMinutes === min && styles.settingBtnTextSelected,
                  ]}
                >
                  {min}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <TouchableOpacity
          style={styles.toggleRow}
          onPress={() => setGoEnabled(!goEnabled)}
        >
          <Text style={styles.settingLabel}>
            {'🏃‍♂️ התראת '}{"'"}{'תצא עכשיו'}{"'"}
          </Text>
          <View style={[styles.toggle, goEnabled && styles.toggleActive]}>
            <View style={[styles.toggleKnob, goEnabled && styles.toggleKnobActive]} />
          </View>
        </TouchableOpacity>
      </View>

      {/* Submit */}
      <TouchableOpacity
        style={[
          styles.submitButton,
          isPast && styles.submitButtonDisabled,
        ]}
        onPress={handleSubmit}
        disabled={isPast}
      >
        <Text style={styles.submitButtonText}>🚀 התחל ניטור!</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  summaryCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  summaryLine: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  summaryStop: {
    fontSize: 15,
    color: '#666',
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
    marginTop: 8,
  },
  quickTimesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  quickTimeButton: {
    backgroundColor: '#e3f2fd',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flex: 1,
    marginHorizontal: 4,
    alignItems: 'center',
  },
  quickTimeText: {
    color: '#1a73e8',
    fontWeight: 'bold',
    fontSize: 14,
  },
  dateButton: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ddd',
    marginBottom: 16,
  },
  dateButtonText: {
    fontSize: 15,
    color: '#333',
  },
  timePickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  timeColumn: {
    height: 200,
    width: 70,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  timeOption: {
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  timeOptionSelected: {
    backgroundColor: '#e3f2fd',
  },
  timeOptionText: {
    fontSize: 18,
    color: '#333',
    fontWeight: '500',
  },
  timeOptionTextSelected: {
    color: '#1a73e8',
    fontWeight: 'bold',
  },
  timeSeparator: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#333',
    marginHorizontal: 8,
  },
  selectedTimeDisplay: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 2,
    borderColor: '#1a73e8',
  },
  selectedTimeText: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#1a73e8',
  },
  pastWarning: {
    color: '#d32f2f',
    fontSize: 14,
    marginTop: 4,
  },
  settingsCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#ddd',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  settingLabel: {
    fontSize: 14,
    color: '#333',
    flex: 1,
  },
  settingButtons: {
    flexDirection: 'row',
  },
  settingBtn: {
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginHorizontal: 3,
  },
  settingBtnSelected: {
    backgroundColor: '#1a73e8',
  },
  settingBtnText: {
    fontSize: 14,
    color: '#333',
  },
  settingBtnTextSelected: {
    color: '#fff',
    fontWeight: 'bold',
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  toggle: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#ccc',
    padding: 3,
  },
  toggleActive: {
    backgroundColor: '#1a73e8',
  },
  toggleKnob: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#fff',
  },
  toggleKnobActive: {
    alignSelf: 'flex-end',
  },
  submitButton: {
    backgroundColor: '#1a73e8',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginTop: 8,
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
