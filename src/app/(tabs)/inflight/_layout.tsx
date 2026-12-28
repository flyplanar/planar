import { Stack } from 'expo-router';

export { ErrorScreen as ErrorBoundary } from '@/components/error-screen';

export default function Layout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
