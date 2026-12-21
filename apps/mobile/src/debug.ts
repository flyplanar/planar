/** Tester tools (flight simulation): debug builds and the preprod TestFlight build, never production. */
export const DEBUG_TOOLS = __DEV__ || process.env.EXPO_PUBLIC_DEBUG_TOOLS === '1';
