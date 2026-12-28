import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { ThemeProvider } from './contexts/ThemeContext';
import { ToastProvider } from './contexts/ToastContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { SketchbookDataProvider } from './contexts/SketchbookDataContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IntroAnimation } from './components/IntroAnimation';
import { UpdateModal } from './components/UpdateModal';
import { useNativeLifecycle } from './lib/syncLifecycle';
import {
  checkForUpdates,
  notifyUpdaterReady,
  RemoteVersionManifest,
} from './lib/updater';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Subjects from './pages/Subjects';
import SubjectDetail from './pages/SubjectDetail';
import Calendar from './pages/Calendar';
import Profile from './pages/Profile';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div
          className="h-9 w-9 animate-spin rounded-full border-[3px]"
          style={{ borderColor: 'var(--border-soft)', borderTopColor: 'var(--sage-d)' }}
        />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;

  return <>{children}</>;
}

function NativeLifecycleBridge() {
  const { profile } = useAuth();
  useNativeLifecycle({
    dailyReminder: profile.dailyReminder,
    reminderTime: profile.reminderTime,
  });
  return null;
}

function AppUpdaterBridge() {
  const [nativeUpdate, setNativeUpdate] = useState<RemoteVersionManifest | null>(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let cancelled = false;
    void notifyUpdaterReady();

    const runCheck = async () => {
      const result = await checkForUpdates();
      if (!cancelled && result.kind === 'native') {
        setNativeUpdate(result.manifest);
      }
    };

    void runCheck();

    let removeListener: (() => void) | null = null;
    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void runCheck();
    })
      .then((handle) => {
        removeListener = () => {
          void handle.remove();
        };
      })
      .catch(() => {
        // Ignore if listener registration fails
      });

    return () => {
      cancelled = true;
      removeListener?.();
    };
  }, []);

  return (
    <UpdateModal
      manifest={nativeUpdate}
      onDismiss={() => setNativeUpdate(null)}
    />
  );
}

function AppInner() {
  const { loading, profile } = useAuth();
  const [showIntro, setShowIntro] = useState(false);
  const playedRef = useRef(false);

  // Play the 2.2s intro animation once on every fresh load / reload
  useEffect(() => {
    if (loading || playedRef.current) return;
    playedRef.current = true;
    setShowIntro(true);
  }, [loading]);

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  const handleReplayIntro = useCallback(() => {
    setShowIntro(false);
    window.setTimeout(() => setShowIntro(true), 20);
  }, []);

  return (
    <>
      {showIntro && (
        <IntroAnimation
          durationMs={2200}
          chimeEnabled={profile.chimeEnabled}
          onComplete={handleIntroComplete}
        />
      )}

      <Router>
        <NativeLifecycleBridge />
        <AppUpdaterBridge />
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/subjects"
            element={
              <ProtectedRoute>
                <Subjects />
              </ProtectedRoute>
            }
          />
          <Route
            path="/subject/:id"
            element={
              <ProtectedRoute>
                <SubjectDetail />
              </ProtectedRoute>
            }
          />
          <Route
            path="/calendar"
            element={
              <ProtectedRoute>
                <Calendar />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile onReplayIntro={handleReplayIntro} />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <SketchbookDataProvider>
              <AppInner />
            </SketchbookDataProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
