// App entry point. The background location task must be defined before expo-router loads:
// routes are evaluated lazily, and not at all when the OS relaunches the app headless to
// deliver queued locations.
import './src/crash/install'; // first: records errors from everything below
import './src/tracking/task';
import './src/packs/background';
import './src/backup/lifecycle';
import './src/friends/lifecycle';
import './src/flights/lifecycle';
import 'expo-router/entry';
