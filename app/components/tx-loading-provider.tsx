'use client';

import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { Spinner } from '@/components/ui/spinner';

type TxLoadingContext = {
  loading: boolean;
  label?: string;
  start: (label?: string) => void;
  stop: () => void;
};

const Ctx = createContext<TxLoadingContext | null>(null);

export function TxLoadingProvider({ children }: { children: React.ReactNode }) {
  const [count, setCount] = useState(0);
  const [label, setLabel] = useState<string | undefined>(undefined);

  const start = useCallback((l?: string) => {
    setLabel(l);
    setCount((c) => c + 1);
  }, []);

  const stop = useCallback(() => {
    setCount((c) => (c > 0 ? c - 1 : 0));
  }, []);

  const value = useMemo(
    () => ({ loading: count > 0, label, start, stop }),
    [count, label, start, stop],
  );

  return (
    <Ctx.Provider value={value}>
      {children}
      {count > 0 && (
        <div className="fixed inset-0 z-50 bg-black/35 backdrop-blur-sm flex items-center justify-center">
          <div className="rounded-xl bg-background shadow-lg border px-6 py-5 flex items-center gap-3">
            <Spinner className="size-5 text-primary" />
            <div className="text-sm">
              <div className="font-medium">区块链交互进行中</div>
              {label ? <div className="text-muted-foreground">{label}</div> : null}
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useTxLoading() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useTxLoading must be used within TxLoadingProvider');
  return ctx;
}
