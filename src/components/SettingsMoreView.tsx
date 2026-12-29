import { useState } from 'react';
import { CopyButton } from './MotionPrimitives';
import {
  getNotificationPermission,
  requestNotificationPermission,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  isStandaloneWebClip,
} from '../lib/voice';
import { useWorkspace } from '../lib/workspace';
import { IcsImport } from './PlannerView';

export function SettingsMoreView({
  offline,
  onNavigate,
}: {
  offline: boolean;
  onNavigate?: (index: number) => void;
}) {
  const { data, reset } = useWorkspace();
  const [permission, set] = useState(getNotificationPermission);
  const [confirming, confirm] = useState(false);
  const { system } = data;
  return (
    <div className="stack">
      <header className="page-head">
        <h1>Settings</h1>
        {onNavigate ? (
          <button type="button" className="nx-link" onClick={() => onNavigate(4)}>
            Research & Lab
          </button>
        ) : (
          <a className="nx-link" href="#research">
            Research & Lab
          </a>
        )}
      </header>
      <div className="preferences">
        <section className="panel section-card stack">
          <h2>Appearance</h2>
          <span className="pill" data-tone="good">
            Linear Dark · Locked
          </span>
          <small>Obsidian dark surface · Subtle hover · WebGL2 Bayer dither on Today</small>
        </section>
        <section className="panel section-card stack">
          <h2>CamTech calendar</h2>
          <IcsImport />
          {onNavigate ? (
            <button type="button" className="nx-link" onClick={() => onNavigate(3)}>
              Calendar & week
            </button>
          ) : (
            <a className="nx-link" href="#planner">
              Calendar & week
            </a>
          )}
        </section>
        <section className="panel section-card stack">
          <h2>iPhone Web Clip</h2>
          {system.lanUrls.map((url) => (
            <div className="tools" key={url}>
              <code className="grow">{url}</code>
              <CopyButton value={url} />
            </div>
          ))}
          {!system.lanUrls.length && <p className="empty">LAN address unavailable.</p>}
          <p>
            Connect to the same trusted Wi-Fi. Open the address in Safari, tap Share, then Add to Home Screen.
          </p>
          <small>
            {isStandaloneWebClip() ? 'Standalone window' : 'Browser window'} · LAN access is unencrypted.
          </small>
        </section>
        <section className="panel section-card stack">
          <h2>Browser permissions</h2>
          <div>Notifications · {permission}</div>
          {permission === 'default' && (
            <button
              type="button"
              className="nx-action justify-self-start"
              onClick={async () => set(await requestNotificationPermission())}
            >
              Allow notifications
            </button>
          )}
          <div>
            Dictation ·{' '}
            {isSpeechRecognitionSupported()
              ? 'Supported. Microphone access is requested on use.'
              : 'Unavailable'}
          </div>
          <div>Read aloud · {isSpeechSynthesisSupported() ? 'Supported' : 'Unavailable'}</div>
        </section>
        <section className="panel section-card stack">
          <h2>Diagnostics</h2>
          <span className="pill" data-tone={offline ? 'warn' : 'good'}>
            {offline ? 'Offline' : 'Online'} · {system.localhostUrl}
          </span>
          <p>
            {data.timezone} · Activity since {data.epochDate}
          </p>
          <p>Vault · {system.obsidianVaultPath}</p>
          <p>
            Agent · {data.cost.activeProvider} · {data.cost.totalCalls} calls
          </p>
        </section>
        <section className="panel section-card stack">
          <h2>App data</h2>
          <p>
            Clearing deletes tasks, habits, reflections, sessions, wins, notices, custom events and calendar
            imports. Markdown files in myvault/ stay intact.
          </p>
          {confirming ? (
            <div className="stack">
              <strong>This cannot be undone. Clear all app data?</strong>
              <div className="tools">
                <button type="button" className="nx-link" onClick={() => confirm(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="nx-action danger"
                  onClick={() => {
                    confirm(false);
                    reset();
                  }}
                >
                  Clear app data
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="nx-action justify-self-start" onClick={() => confirm(true)}>
              Clear app data
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
