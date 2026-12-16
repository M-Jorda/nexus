// Epic 20: background tasks must be defined before the app mounts — Android
// may start NEXUS headless just to run them. Then the regular expo-router entry.
import './src/notifications/coach-background';
import 'expo-router/entry';
import { Platform } from 'react-native';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { widgetTaskHandler } from './src/widgets/widget-task-handler';

// The widgets' headless task, registered in the entry file as
// react-native-android-widget documents for Expo Router (it was in
// app/_layout.tsx, which a headless start doesn't need to evaluate).
// Android only (the web demo has no home-screen widget).
if (Platform.OS === 'android') registerWidgetTaskHandler(widgetTaskHandler);
