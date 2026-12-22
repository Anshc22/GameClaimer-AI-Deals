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
  maxFeaturedDemosPerDay: 60,
};

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function statusPillInfo(status) {
  if (status === 'claimed') return { cls: 'status-claimed', label: 'Claimed' };
  if (status === 'base_game_required') return { cls: 'status-manual', label: 'Base Needed' };
  return { cls: 'status-manual', label: 'Manual' };
}

function renderState(config, state) {
  currentConfig = config;
  dashboardUrlInput.value = config.dashboardUrl || '';
  syncServerUrlInput.value = config.syncServerUrl || '';
  syncTokenInput.value = config.syncToken || '';
  demoCapInput.value = String(config.maxFeaturedDemosPerDay ?? 8);

  const steamText =
    state.steamConnected === true
      ? state.steamUsername
        ? `Connected (${state.steamUsername})`
        : 'Connected'
      : state.steamConnected === false
        ? 'Login Needed'
        : 'Not checked';
  steamStatusEl.textContent = steamText;
  steamStatusEl.title = steamText;
  steamStatusEl.className = `val ${state.steamConnected === true ? 'ok' : state.steamConnected === false ? 'warn' : ''}`;

  const gogText =
    state.gogConnected === true
      ? state.gogUsername
        ? `Connected (${state.gogUsername})`
        : 'Connected'
      : state.gogConnected === false
        ? 'Login Needed'
        : 'Not checked';
  gogStatusEl.textContent = gogText;
  gogStatusEl.title = gogText;
  gogStatusEl.className = `val ${state.gogConnected === true ? 'ok' : state.gogConnected === false ? 'warn' : ''}`;

  aiOffersCountEl.textContent = `${state.activeAiOffersCount ?? 0} active`;
  const usedDemos = state.dailyDemoCounter?.count ?? 0;
  demoCapCountEl.textContent = `${usedDemos} / ${config.maxFeaturedDemosPerDay ?? 8}`;

  lastRunLabelEl.textContent = state.lastRunAt
    ? `Last check: ${new Date(state.lastRunAt).toLocaleString('en-IN')}`
    : 'Last check: Not yet run';

  const items = (state.claimedLog || []).slice(0, 12);
  if (!items.length) {
    recentListEl.innerHTML = '<li class="empty">No claims recorded yet. Click "Run Auto-Claim Now".</li>';
    return;
  }

  recentListEl.innerHTML = items
    .map((item) => {
      const pill = statusPillInfo(item.status);
      const storeCls = item.store === 'gog' ? 'store-gog' : 'store-steam';
      const linkHtml = item.storeUrl
        ? `<a class="open-link" href="${escapeHtml(item.storeUrl)}" target="_blank" rel="noreferrer">Open &#8599;</a>`
        : '';
      return `
      <li>
        <div class="item-top">
          <span class="item-title" title="${escapeHtml(item.title)}">${escapeHtml(item.title)}</span>
          <span class="store-pill ${storeCls}">${escapeHtml(item.store.toUpperCase())}</span>
        </div>
        <div class="item-bottom">
          <div class="item-status-wrap">
            <span class="status-pill ${pill.cls}">${pill.label}</span>
            <span class="item-note" title="${escapeHtml(item.note)}">${escapeHtml(item.note)}</span>
          </div>
          ${linkHtml}
        </div>
      </li>`;
    })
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
    maxFeaturedDemosPerDay: Math.max(0, Math.min(120, Number(demoCapInput.value) || 60)),
    autoClaimEnabled: true,
  };
  await chrome.runtime.sendMessage({ type: 'SAVE_CONFIG', config: next });
  currentConfig = next;
  settingsPanel.classList.add('hidden');
  await loadStatus();
});

void loadStatus();
