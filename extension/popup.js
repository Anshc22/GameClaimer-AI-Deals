const steamStatusEl = document.getElementById('steamStatus');
const gogStatusEl = document.getElementById('gogStatus');
const aiOffersCountEl = document.getElementById('aiOffersCount');
const demoCapCountEl = document.getElementById('demoCapCount');
const lastRunLabelEl = document.getElementById('lastRunLabel');
const recentListEl = document.getElementById('recentList');
const runNowBtn = document.getElementById('runNowBtn');
const openDashboardBtn = document.getElementById('openDashboardBtn');
const toggleSettingsBtn = document.getElementById('toggleSettingsBtn');
const settingsPanel = document.getElementById('settingsPanel');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');

const dashboardUrlInput = document.getElementById('dashboardUrlInput');
const syncServerUrlInput = document.getElementById('syncServerUrlInput');
const syncTokenInput = document.getElementById('syncTokenInput');
const demoCapInput = document.getElementById('demoCapInput');

let currentConfig = {
  dashboardUrl: 'https://anshc22.github.io/GameClaimer-AI-Deals',
  syncServerUrl: 'http://127.0.0.1:4179',
  syncToken: 'local-dev-token',
  maxFeaturedDemosPerDay: 8,
};

function renderState(config, state) {
  currentConfig = config;
  dashboardUrlInput.value = config.dashboardUrl || '';
  syncServerUrlInput.value = config.syncServerUrl || '';
  syncTokenInput.value = config.syncToken || '';
  demoCapInput.value = String(config.maxFeaturedDemosPerDay ?? 8);

  steamStatusEl.textContent =
    state.steamConnected === true
      ? state.steamUsername
        ? `Connected (${state.steamUsername})`
        : 'Connected'
      : state.steamConnected === false
        ? 'Login Needed'
        : 'Not checked';
  steamStatusEl.className = `val ${state.steamConnected === true ? 'ok' : state.steamConnected === false ? 'warn' : ''}`;

  gogStatusEl.textContent =
    state.gogConnected === true
      ? state.gogUsername
        ? `Connected (${state.gogUsername})`
        : 'Connected'
      : state.gogConnected === false
        ? 'Login Needed'
        : 'Not checked';
  gogStatusEl.className = `val ${state.gogConnected === true ? 'ok' : state.gogConnected === false ? 'warn' : ''}`;

  aiOffersCountEl.textContent = `${state.activeAiOffersCount ?? 0} active`;
  const usedDemos = state.dailyDemoCounter?.count ?? 0;
  demoCapCountEl.textContent = `${usedDemos} / ${config.maxFeaturedDemosPerDay ?? 8}`;

  lastRunLabelEl.textContent = state.lastRunAt
    ? `Last check: ${new Date(state.lastRunAt).toLocaleString('en-IN')}`
    : 'Last check: Not yet run';

  const items = (state.claimedLog || []).slice(0, 8);
  if (!items.length) {
    recentListEl.innerHTML = '<li class="empty">No claims recorded yet. Click "Run Auto-Claim Now".</li>';
    return;
  }

  recentListEl.innerHTML = items
    .map(
      (item) => `
      <li>
        <div class="item-top">
          <span>${item.title.replace(/</g, '&lt;')}</span>
          <span>${item.store.toUpperCase()}</span>
        </div>
        <div class="item-sub">${item.status} &middot; ${item.note.replace(/</g, '&lt;')}</div>
      </li>`,
    )
    .join('');
}

async function loadStatus() {
  const res = await chrome.runtime.sendMessage({ type: 'GET_STATUS' });
  if (res?.ok) {
    renderState(res.config, res.state);
  }
}

runNowBtn.addEventListener('click', async () => {
  runNowBtn.disabled = true;
  runNowBtn.textContent = 'Checking Steam & GOG...';
  try {
    const res = await chrome.runtime.sendMessage({ type: 'RUN_NOW' });
    if (res?.ok) {
      renderState(currentConfig, res.state);
    }
  } finally {
    runNowBtn.disabled = false;
    runNowBtn.textContent = 'Run Auto-Claim Now';
  }
});

openDashboardBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: currentConfig.dashboardUrl || 'http://localhost:5178' });
});

toggleSettingsBtn.addEventListener('click', () => {
  settingsPanel.classList.toggle('hidden');
});

saveSettingsBtn.addEventListener('click', async () => {
  const next = {
    dashboardUrl: dashboardUrlInput.value.trim() || 'http://localhost:5178',
    syncServerUrl: syncServerUrlInput.value.trim() || 'http://127.0.0.1:4179',
    syncToken: syncTokenInput.value.trim() || 'local-dev-token',
    maxFeaturedDemosPerDay: Math.max(0, Math.min(25, Number(demoCapInput.value) || 8)),
    autoClaimEnabled: true,
  };
  await chrome.runtime.sendMessage({ type: 'SAVE_CONFIG', config: next });
  currentConfig = next;
  settingsPanel.classList.add('hidden');
  await loadStatus();
});

void loadStatus();
