import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import SearchScreen from '../screens/SearchScreen';
import TimePickerScreen from '../screens/TimePickerScreen';
import MonitorScreen from '../screens/MonitorScreen';
import MapPickerScreen from '../screens/MapPickerScreen';

const Stack = createStackNavigator();

export default function AppNavigator() {
  return (
    <NavigationContainer>
      <Stack.Navigator
        initialRouteName="Search"
        screenOptions={{
          headerStyle: {
            backgroundColor: '#1a73e8',
          },
          headerTintColor: '#fff',
          headerTitleStyle: {
            fontWeight: 'bold',
            fontSize: 20,
          },
        }}
      >
        <Stack.Screen
          name="Search"
          component={SearchScreen}
          options={{ title: '🚌 חפש קו ועצירה' }}
        />
        <Stack.Screen
          name="MapPicker"
          component={MapPickerScreen}
          options={{ title: '🗺️ בחר עצירה מהמפה' }}
        />
        <Stack.Screen
          name="TimePicker"
          component={TimePickerScreen}
          options={{ title: '⏰ בחר זמן הגעה' }}
        />
        <Stack.Screen
          name="Monitor"
          component={MonitorScreen}
          options={{ title: '📡 ניטור פעיל' }}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
