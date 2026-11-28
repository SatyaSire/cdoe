import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, setToken, getToken } from "@/lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [activeRole, setActiveRole] = useState(null);
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(true);

  const applySession = useCallback((data) => {
    if (data.token) setToken(data.token);
    setUser(data.user);
    setWorkspaces(data.workspaces || (data.user?.roles ?? []));
    setActiveRole(data.active_role || data.user?.active_role);
    setDemo(!!data.demo);
  }, []);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get("/auth/me");
      setUser(data.user);
      setWorkspaces(data.workspaces || []);
      setActiveRole(data.active_role);
      setDemo(!!data.demo);
    } catch {
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const login = async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });
    applySession(data);
    return data;
  };

  const demoLogin = async (role_id) => {
    const { data } = await api.post("/auth/demo-login", { role_id });
    applySession(data);
    return data;
  };

  const switchWorkspace = async (workspace) => {
    const { data } = await api.post("/auth/switch-workspace", { workspace });
    // Token only; caller reloads into the new workspace so route guards see a consistent state.
    if (data.token) setToken(data.token);
    return data;
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } catch {
      /* ignore */
    }
    setToken(null);
    setUser(null);
    setWorkspaces([]);
    setActiveRole(null);
    setDemo(false);
  };

  return (
    <AuthContext.Provider
      value={{ user, workspaces, activeRole, demo, loading, login, demoLogin, switchWorkspace, logout, refresh, applySession }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};
