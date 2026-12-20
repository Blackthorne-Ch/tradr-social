import type { Metadata } from 'next';
import '@fontsource/saira-condensed/500.css';
import '@fontsource/saira-condensed/600.css';
import '@fontsource/saira-condensed/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './globals.css';
import Shell from '@/components/shell';
export const metadata: Metadata = { title: { default: 'TRADR SOL · TRADR TAPE', template: '%s · TRADR TAPE' }, description: 'Facile à call après. Fais-le avant. Un tournoi gratuit de replay, des plans verrouillés et des trades simulés. Aucun dépôt.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="fr"><body><Shell>{children}</Shell></body></html>; }
