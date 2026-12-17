"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { workspaceEvent, workspaceRequest, type SavedWorkspace } from '@/lib/local-workspace';

type WorkspaceState = {
  data: SavedWorkspace | null;
  version: RefObject<number>;
  loadFailed: boolean;
};
const Context = createContext<WorkspaceState | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<SavedWorkspace | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const version = useRef(-1);

  useEffect(() => {
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let pending = false;

    function receive(snapshot: SavedWorkspace) {
      if (signal.aborted || snapshot.version < version.current) return;
      if (snapshot.version !== version.current) {
        version.current = snapshot.version;
        setData(snapshot);
      }
      setLoadFailed(false);
    }

    async function refresh() {
      if (pending || signal.aborted || (version.current >= 0 && document.hidden)) return;
      pending = true;
      try {
        const response = await workspaceRequest({ signal }, version.current);
        if (signal.aborted) return;
        if (response.status === 304) setLoadFailed(false);
        else if (response.ok) receive(await response.json());
        else setLoadFailed(true);
      } catch {
        if (!signal.aborted) setLoadFailed(true);
      } finally {
        pending = false;
      }
    }

    const onChange = (event: Event) => receive((event as CustomEvent<SavedWorkspace>).detail);
    const onFocus = () => void refresh();
    window.addEventListener(workspaceEvent, onChange);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    void refresh();
    const timer = window.setInterval(refresh, 15000 + Math.floor(Math.random() * 5000));
    return () => {
      lifetime.abort();
      window.clearInterval(timer);
      window.removeEventListener(workspaceEvent, onChange);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  return <Context.Provider value={{ data, version, loadFailed }}>{children}</Context.Provider>;
}

export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error('WorkspaceProvider is missing.');
  return value;
}
