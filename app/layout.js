import './globals.css';
export const metadata = { title: 'Wine Cellar', description: 'Wine cellar inventory and sales' };
export const viewport = { width: 'device-width', initialScale: 1 };
export default function RootLayout({ children }) {
  return (<html lang="en"><body>{children}</body></html>);
}
