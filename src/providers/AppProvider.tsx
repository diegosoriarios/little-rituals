import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';

import { supabase } from '../lib/supabase';
import { installGlobalErrorLogging } from '../lib/error-logging';
import { reportError } from '../lib/errors';
import { fetchActiveCouple, fetchProfile } from '../services/app-data';
import type { CoupleMemberRow, CoupleRow, ProfileRow } from '../types/database';

interface AppContextValue {
  session: Session | null;
  initializing: boolean;
  profile: ProfileRow | null;
  couple: CoupleRow | null;
  coupleMembers: CoupleMemberRow[];
  memberProfiles: ProfileRow[];
  isAdmin: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [loadingUser, setLoadingUser] = useState(false);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [couple, setCouple] = useState<CoupleRow | null>(null);
  const [coupleMembers, setCoupleMembers] = useState<CoupleMemberRow[]>([]);
  const [memberProfiles, setMemberProfiles] = useState<ProfileRow[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadData = useCallback(async (userId: string | null) => {
    const request = ++requestId.current;
    const isStale = () => request !== requestId.current;

    setError(null);

    if (!userId) {
      setProfile(null);
      setCouple(null);
      setCoupleMembers([]);
      setMemberProfiles([]);
      setIsAdmin(false);
      return;
    }

    try {
      const nextProfile = await fetchProfile(userId);

      if (isStale()) {
        return;
      }

      setProfile(nextProfile);

      const { data: adminFlag } = await supabase.rpc('am_i_admin');

      if (isStale()) {
        return;
      }

      setIsAdmin(adminFlag === true);

      if (!nextProfile) {
        setCouple(null);
        setCoupleMembers([]);
        setMemberProfiles([]);
        return;
      }

      const activeCouple = await fetchActiveCouple(userId);

      if (isStale()) {
        return;
      }

      setCouple(activeCouple?.couple ?? null);
      setCoupleMembers(activeCouple?.members ?? []);
      setMemberProfiles(activeCouple?.profiles ?? []);
    } catch (caught) {
      if (!isStale()) {
        setError(reportError(caught));
      }
    }
  }, []);

  useEffect(() => {
    installGlobalErrorLogging();
  }, []);

  useEffect(() => {
    let mounted = true;

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!mounted) {
        return;
      }

      if (sessionError) {
        setSessionError(reportError(sessionError));
        setSessionReady(true);
        return;
      }

      setSessionError(null);
      setSession(data.session);
      setSessionReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) {
        return;
      }

      setSession(nextSession);
      setSessionReady(true);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!sessionReady) {
      return;
    }

    let cancelled = false;
    setLoadingUser(true);

    void (async () => {
      await loadData(session?.user.id ?? null);

      if (!cancelled) {
        setLoadingUser(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sessionReady, session?.user.id, loadData]);

  const refresh = useCallback(async () => {
    setLoadingUser(true);
    try {
      const { data, error: sessionError } = await supabase.auth.getSession();

      if (sessionError) {
        setSessionError(reportError(sessionError));
        return;
      }

      setSessionError(null);
      setSession(data.session);
      await loadData(data.session?.user.id ?? null);
    } finally {
      setLoadingUser(false);
    }
  }, [loadData]);

  const signOut = useCallback(async () => {
    const { error: signOutError } = await supabase.auth.signOut();

    if (signOutError) {
      throw signOutError;
    }

    setSession(null);
  }, []);

  const initializing = !sessionReady || loadingUser;

  const visibleError = sessionError ?? error;

  const value = useMemo(
    () => ({
      session,
      initializing,
      profile,
      couple,
      coupleMembers,
      memberProfiles,
      isAdmin,
      error: visibleError,
      refresh,
      signOut,
    }),
    [
      session,
      initializing,
      profile,
      couple,
      coupleMembers,
      memberProfiles,
      isAdmin,
      visibleError,
      refresh,
      signOut,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);

  if (!context) {
    throw new Error('useApp must be used inside AppProvider');
  }

  return context;
}
