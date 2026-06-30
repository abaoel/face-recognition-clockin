import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import './globals.css';

export const metadata: Metadata = {
  title: 'Face Recognition Clocking',
  description:
    'Local-only attendance clock with face-recognition enrollment, Time In, Lunch Out, Lunch In, Clock Out, and a weekly timesheet.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
