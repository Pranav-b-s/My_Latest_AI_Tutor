import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '../lib/auth';
import DailyCheckIn from '../components/layout/DailyCheckIn';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: 'AI Tutor – Your Personal Learning Coach',
  description: 'AI-powered tutoring and adaptive study roadmaps',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <head>
        <script src="https://accounts.google.com/gsi/client" async defer></script>
      </head>
      <body className="bg-surface-950 text-white antialiased">
        <AuthProvider>
          <DailyCheckIn />
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}