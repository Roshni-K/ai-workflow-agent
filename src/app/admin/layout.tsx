import type { Metadata } from 'next';
import { AdminProvider } from './admin-context';
import { Toaster } from '@/components/ui/toaster';
import * as texts from '@/lib/constants/texts';

export const metadata: Metadata = {
  title: texts.ADMIN_LAYOUT_TITLE,
  description: texts.ADMIN_LAYOUT_DESCRIPTION,
};

export default function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-background to-muted/20">
      <AdminProvider>
        {children}
        <Toaster />
      </AdminProvider>
    </div>
  );
}
