import { create } from 'zustand';

/** Barcode text handed from the scanner screen back to Add flight. */
export const useScannedPass = create<{ text: string | null; nonce: number }>()(() => ({ text: null, nonce: 0 }));

export const handOffPass = (text: string) => useScannedPass.setState((s) => ({ text, nonce: s.nonce + 1 }));
export const clearScannedPass = () => useScannedPass.setState({ text: null });
