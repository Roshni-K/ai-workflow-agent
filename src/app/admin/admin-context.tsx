'use client';

import { createContext, useContext, useState, ReactNode } from 'react';

interface AdminContextType {
  selectedRepo: string;
  setSelectedRepo: (repo: string) => void;
  currentJobId: string | null;
  setCurrentJobId: (jobId: string | null) => void;
}

const AdminContext = createContext<AdminContextType | undefined>(undefined);

export function AdminProvider({ children }: { children: ReactNode }) {
  const [selectedRepo, setSelectedRepo] = useState<string>('');
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);

  return (
    <AdminContext.Provider
      value={{
        selectedRepo,
        setSelectedRepo,
        currentJobId,
        setCurrentJobId,
      }}
    >
      {children}
    </AdminContext.Provider>
  );
}

export function useAdmin() {
  const context = useContext(AdminContext);
  if (context === undefined) {
    throw new Error('useAdmin must be used within AdminProvider');
  }
  return context;
}
