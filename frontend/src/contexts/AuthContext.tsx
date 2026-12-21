import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from "react";
import api, { setUnauthorizedHandler } from "@/api";

export type Role = "admin" | "methodologist" | "manager" | "teacher" | "student" | "parent";

interface User {
  id: string;
  login?: string;
  name: string;
  surname: string;
  role: Role;
  avatar: string | null;
  email: string | null;
  phone: string | null;
  birthDate?: string | null;
  meetingUrl?: string | null;
}

interface Stats {
  coins: number;
  balance: number;
  streak: number;
  level: number;
  achievements: number;
}

interface LoginCredentials {
  login: string;
  password: string;
  remember?: boolean;
}

interface AuthContextType {
  user: User | null;
  stats: Stats | null;
  loading: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  // Source of truth is the server: the httpOnly cookie authenticates the request.
  const fetchProfile = useCallback(async () => {
    try {
      const res = await api.get("/api/profile");
      setUser(res.data.user);
      setStats(res.data.stats);
    } catch {
      setUser(null);
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  // Clear auth state on any global 401 (session expired).
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setStats(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  const login = useCallback(
    async (credentials: LoginCredentials) => {
      await api.post("/api/auth/login", credentials);
      setLoading(true);
      await fetchProfile();
    },
    [fetchProfile]
  );

  const logout = useCallback(async () => {
    try {
      await api.post("/api/auth/logout");
    } catch {
      // ignore — clear local state regardless
    }
    setUser(null);
    setStats(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, stats, loading, login, logout, refreshProfile: fetchProfile }}>
      {children}
    </AuthContext.Provider>
  );
};
