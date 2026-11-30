/**
 * Notification Service for Bus Arrival Alerts
 * Handles staged notifications with sounds and urgency levels
 */

import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// Configure how notifications should be handled when the app is in the foreground
try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
} catch (err) {
  console.warn('[Notifications] Failed to set handler:', err);
}

export interface NotificationSchedule {
  id: string;
  title: string;
  body: string;
  scheduleTime: Date;
  sound: 'default' | 'urgent';
}

/**
 * Request notification permissions (iOS/Android)
 */
export async function requestNotificationPermissions(): Promise<boolean> {
  try {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    
    if (existingStatus === 'granted') {
      return true;
    }

    const { status } = await Notifications.requestPermissionsAsync({
      android: {
        allowAlert: true,
        allowBadge: false,
        allowSound: true,
        allowDisplayInCarPlay: false,
        allowCriticalAlerts: Platform.OS === 'android', // Android supports critical alerts
        allowAnnouncements: false,
      },
      ios: {
        allowAlert: true,
        allowBadge: false,
        allowSound: true,
        allowCriticalAlerts: false,
        allowProvisional: false,
      },
    });

    return status === 'granted';
  } catch (error) {
    console.error('[Notifications] Permission request failed:', error);
    return false;
  }
}

/**
 * Schedule a notification at a specific time
 */
export async function scheduleNotification(
  triggerTime: Date,
  title: string,
  body: string,
  soundType: 'default' | 'urgent' = 'default'
): Promise<string> {
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: soundType === 'urgent' ? 'default' : undefined,
      priority: soundType === 'urgent' 
        ? Notifications.AndroidNotificationPriority.MAX 
        : Notifications.AndroidNotificationPriority.DEFAULT,
      vibrate: soundType === 'urgent' ? [0, 250, 250, 250] : [0],
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: triggerTime,
    },
  });

  console.log(`[Notifications] Scheduled: "${title}" at ${triggerTime.toISOString()}`);
  return id;
}

/**
 * Cancel all scheduled notifications for a session
 */
export async function cancelAllScheduled(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/**
 * Cancel a specific notification
 */
export async function cancelNotification(id: string): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(id);
}

/**
 * Schedule the full staged notification sequence for a bus session
 * 
 * @param desiredArrivalTime - When user wants to arrive at the stop
 * @param warningMinutesBefore - Minutes before to send first warning (default: 6)
 * @param urgentMinutesBefore - Minutes before to send urgent alert (default: 2)
 * @param goMinutesBefore - Minutes before to send "GO GO" alert (default: 0)
 */
export async function scheduleStagedNotifications(
  desiredArrivalTime: Date,
  warningMinutesBefore = 6,
  urgentMinutesBefore = 2,
  goMinutesBefore?: number | null
): Promise<NotificationSchedule[]> {
  await cancelAllScheduled();

  const schedules: NotificationSchedule[] = [];

  // Stage 1: Warning - "Time to get ready"
  const warningTime = new Date(desiredArrivalTime.getTime() - warningMinutesBefore * 60 * 1000);
  if (warningTime > new Date()) {
    await scheduleNotification(
      warningTime,
      '⏰ זמן להיערך!',
      'האוטובוס מגיע בעוד כ-6 דקות. תתכונן לצאת.',
      'default'
    );
    schedules.push({
      id: 'warning',
      title: '⏰ זמן להיערך!',
      body: 'האוטובוס מגיע בעוד כ-6 דקות. תתכונן לצאת.',
      scheduleTime: warningTime,
      sound: 'default',
    });
  }

  // Stage 2: Urgent - "Bus is almost here!" with strong sound/vibration
  const urgentTime = new Date(desiredArrivalTime.getTime() - urgentMinutesBefore * 60 * 1000);
  if (urgentTime > new Date()) {
    await scheduleNotification(
      urgentTime,
      '🚨 האוטובוס בדרך!',
      'נשארו כ-2 דקות! תצא עכשיו לעצירה.',
      'urgent'
    );
    schedules.push({
      id: 'urgent',
      title: '🚨 האוטובוס בדרך!',
      body: 'נשארו כ-2 דקות! תצא עכשיו לעצירה.',
      scheduleTime: urgentTime,
      sound: 'urgent',
    });
  }

  // Stage 3: GO GO - "Go now!" immediate urgency (only if goMinutesBefore >= 0)
  if (goMinutesBefore !== undefined && goMinutesBefore !== null) {
    const goTime = new Date(desiredArrivalTime.getTime() - goMinutesBefore * 60 * 1000);
    if (goTime > new Date()) {
      await scheduleNotification(
        goTime,
        '🏃‍♂️ תצא עכשיו!',
        'האוטובוס מגיע ממש בקרוב! תצא עכשיו!',
        'urgent'
      );
      schedules.push({
        id: 'go',
        title: '🏃‍♂️ תצא עכשיו!',
        body: 'האוטובוס מגיע ממש בקרוב! תצא עכשיו!',
        scheduleTime: goTime,
        sound: 'urgent',
      });
    }
  }

  return schedules;
}

export default {
  requestNotificationPermissions,
  scheduleNotification,
  cancelAllScheduled,
  cancelNotification,
  scheduleStagedNotifications,
};
