import { useState } from 'react';
import { CheckCircle2, Mail, MessageSquare, Server, X, XCircle } from 'lucide-react';
import type { AiOffersPayload, GamesFeedPayload, LocalSettings, MonitorStatusPayload } from '../types/data';

interface SetupDrawerProps {
  open: boolean;
  onClose: () => void;
  settings: LocalSettings;
  onSaveSettings: (next: LocalSettings) => void;
  onCheckSyncServer: () => Promise<boolean>;
  status: MonitorStatusPayload;
  games: GamesFeedPayload;
  aiOffers: AiOffersPayload;
  syncServerOnline: boolean;
}

export const SetupDrawer = ({
  open,
  onClose,
  settings,
  onSaveSettings,
  onCheckSyncServer,
  status,
  games,
  aiOffers,
  syncServerOnline,
}: SetupDrawerProps) => {
  const [draft, setDraft] = useState<LocalSettings>(settings);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [checkingSync, setCheckingSync] = useState<boolean>(false);

  if (!open) return null;

  const handleTestSync = async () => {
    setCheckingSync(true);
    try {
      await onCheckSyncServer();
    } finally {
      setCheckingSync(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings(draft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <div className="drawer-backdrop" role="dialog" aria-modal="true" aria-label="Setup and alert health">
      <div className="drawer-panel">
        <div className="drawer-header">
          <div>
            <h2>Setup &amp; Monitor Health</h2>
            <p>One-time configuration checklist and live feed diagnostics</p>
          </div>
          <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close setup drawer">
            <X size={18} />
          </button>
        </div>

        <div className="drawer-body">
          <div className="drawer-section">
            <h3>Alert Channels</h3>
            <div className="health-list">
              <div className="health-row">
                <span className="health-name">
                  <Mail size={15} /> Email (Gmail SMTP)
                </span>
                <span className={`badge ${status.alertsConfigured.email ? 'badge-emerald' : 'badge-amber'}`}>
                  {status.alertsConfigured.email ? 'Configured' : 'Set SMTP in .env / Secrets'}
                </span>
              </div>
              <div className="health-row">
                <span className="health-name">
                  <MessageSquare size={15} /> WhatsApp (CallMeBot)
                </span>
                <span
                  className={`badge ${status.alertsConfigured.whatsappCallMeBot ? 'badge-emerald' : 'badge-amber'}`}
                >
                  {status.alertsConfigured.whatsappCallMeBot ? 'Configured' : 'Set CallMeBot key'}
                </span>
              </div>
              <div className="health-row">
                <span className="health-name">
                  <Server size={15} /> Local Sync Server
                </span>
                <div className="health-actions">
                  <span className={`badge ${syncServerOnline ? 'badge-emerald' : 'badge-slate'}`}>
                    {syncServerOnline ? 'Online (127.0.0.1:4179)' : 'Offline'}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary-xs"
                    disabled={checkingSync}
                    onClick={() => void handleTestSync()}
                  >
                    {checkingSync ? 'Checking...' : 'Test Sync'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <form className="drawer-section" onSubmit={handleSave}>
            <h3>Browser Sync Settings</h3>
            <label className="drawer-field">
              <span>Local Sync Server URL</span>
              <input
                type="url"
                value={draft.syncServerUrl}
                onChange={(e) => setDraft({ ...draft, syncServerUrl: e.target.value })}
              />
            </label>
            <label className="drawer-field">
              <span>Sync Secret Token (matches .env &amp; extension)</span>
              <input
                type="text"
                value={draft.syncToken}
                onChange={(e) => setDraft({ ...draft, syncToken: e.target.value })}
              />
            </label>
            <label className="drawer-field">
              <span>Steam64 Wishlist ID (reference)</span>
              <input
                type="text"
                value={draft.steamWishlistId}
                onChange={(e) => setDraft({ ...draft, steamWishlistId: e.target.value })}
                placeholder="76561198xxxxxxxxx"
              />
            </label>
            <div className="drawer-form-actions">
              <button type="submit" className="btn-primary-sm">
                Save settings
              </button>
              {savedNotice && <span className="saved-toast">Saved</span>}
            </div>
          </form>

          <div className="drawer-section">
            <h3>Live Feed Diagnostics</h3>
            <div className="health-list">
              {Object.entries(games.sources).map(([key, info]) => (
                <div key={key} className="health-row">
                  <span className="health-name mono">{key}</span>
                  <span className="health-note">
                    {info.ok ? <CheckCircle2 size={14} className="ok-icon" /> : <XCircle size={14} className="err-icon" />}
                    {info.note}
                  </span>
                </div>
              ))}
              {aiOffers.feeds.map((feed) => (
                <div key={feed.name} className="health-row">
                  <span className="health-name">{feed.name}</span>
                  <span className="health-note">
                    {feed.ok ? <CheckCircle2 size={14} className="ok-icon" /> : <XCircle size={14} className="err-icon" />}
                    {feed.note}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="drawer-section">
            <h3>Quick Setup Steps</h3>
            <ol className="setup-steps">
              <li>
                Open <code>brave://extensions</code>, enable <strong>Developer mode</strong>, click{' '}
                <strong>Load unpacked</strong>, and pick this project&apos;s <code>extension/</code> folder.
              </li>
              <li>Log into Steam and GOG once in Brave. Click the extension icon to verify both show Connected.</li>
              <li>
                Copy <code>.env.example</code> to <code>.env</code> and add your Gmail App Password + CallMeBot API
                key, then run <code>node scripts/notify.mjs --test</code>.
              </li>
              <li>
                Optional: run <code>windows-scheduler/install-scheduled-task.ps1</code> to auto-claim even when Brave
                is closed.
              </li>
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
};
