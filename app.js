/**
 * STUDY DASHBOARD - app.js
 * Core logic for clock engine, study tools, and state management.
 */

const DOM = {
  body: document.getElementById('app-body'),
  splash: document.getElementById('splash-screen'),
  
  // Clock Elements
  bdHour: document.getElementById('bd-hour'),
  bdMin: document.getElementById('bd-min'),
  bdColon: document.getElementById('bd-colon'),
  bdAmPm: document.getElementById('bd-ampm'),
  bdSec: document.getElementById('bd-seconds'),
  bdDate: document.getElementById('bd-date'),
  
  // Panels & Widgets
  settingsPanel: document.getElementById('settings-panel'),
  notesPanel: document.getElementById('notes-panel'),
  planPanel: document.getElementById('plan-panel'),
  stopwatchWidget: document.getElementById('stopwatch-widget'),
  
  // Controls
  btnSettings: document.getElementById('btn-settings'),
  btnSettingsClose: document.getElementById('btn-settings-close'),
  btnNotes: document.getElementById('btn-notes'),
  btnNotesClose: document.getElementById('btn-notes-close'),
  btnPlan: document.getElementById('btn-plan'),
  btnPlanClose: document.getElementById('btn-plan-close'),
  btnStopwatch: document.getElementById('btn-stopwatch'),
  
  btnFormat: document.getElementById('btn-format'),
  formatLabel: document.getElementById('format-label'),
  btnNight: document.getElementById('btn-night'),
  btnWakeLock: document.getElementById('btn-wakelok'),
  wakeIcon: document.getElementById('wake-icon'),
  btnFullscreen: document.getElementById('btn-fullscreen'),
  fsIcon: document.getElementById('fs-icon'),
  
  // Settings Inputs
  swatches: document.querySelectorAll('.swatch'),
  toggleSeconds: document.getElementById('toggle-seconds'),
  toggleDate: document.getElementById('toggle-date'),
  brightnessSlider: document.getElementById('brightness-slider'),
  
  // Cloud Sync Settings
  syncStatus: document.getElementById('sync-status'),
  gistToken: document.getElementById('gist-token'),
  gistId: document.getElementById('gist-id'),
  btnSyncPull: document.getElementById('btn-sync-pull'),
  btnSyncPush: document.getElementById('btn-sync-push'),
  
  // Study Tools
  swDisplay: document.getElementById('stopwatch-display'),
  btnSwStart: document.getElementById('btn-sw-start'),
  btnSwEnd: document.getElementById('btn-sw-end'),
  studyLogsContainer: document.getElementById('study-logs-container'),
  
  calMonthYear: document.getElementById('cal-month-year'),
  btnCalToggle: document.getElementById('btn-cal-toggle'),
  calToggleIcon: document.getElementById('cal-toggle-icon'),
  btnCalToday: document.getElementById('btn-cal-today'),
  btnCalPrev: document.getElementById('btn-cal-prev'),
  btnCalNext: document.getElementById('btn-cal-next'),
  calDates: document.getElementById('cal-dates'),
  planDateLabel: document.getElementById('plan-date-label'),
  planTextarea: document.getElementById('plan-textarea'),
  
  wakeBadge: document.getElementById('wake-badge')
};

// ─── STATE MANAGEMENT ──────────────────────────────────────────
const defaultState = {
  theme: 'pink',
  format24h: false,
  showSeconds: true,
  showDate: true,
  nightMode: false,
  brightness: 100,
  gistToken: '',
  gistId: '',
  studyLogs: [], // {id, startTime, endTime, durationFormatted, notes}
  dayPlanByDate: {} // { 'YYYY-MM-DD': 'text' }
};

let state = { ...defaultState };

function getLocalDateString(d) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function loadState() {
  const saved = localStorage.getItem('studyDashState');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      state = { ...state, ...parsed };
      
      // Migrate old array-based dayPlan to dayPlanByDate strings
      if (parsed.dayPlan && Array.isArray(parsed.dayPlan) && parsed.dayPlan.length > 0) {
        const todayStr = getLocalDateString(new Date());
        if (!state.dayPlanByDate) state.dayPlanByDate = {};
        
        const newStr = parsed.dayPlan.map(t => `- ${t.text}`).join('\n');
        const oldStr = state.dayPlanByDate[todayStr] || '';
        
        state.dayPlanByDate[todayStr] = oldStr ? (oldStr + '\n' + newStr) : newStr;
        delete state.dayPlan;
        saveState();
      }
      
      // Also migrate any existing dayPlanByDate arrays to strings
      if (state.dayPlanByDate) {
        let migrated = false;
        for (const dateKey in state.dayPlanByDate) {
          if (Array.isArray(state.dayPlanByDate[dateKey])) {
            state.dayPlanByDate[dateKey] = state.dayPlanByDate[dateKey].map(t => `- ${t.text}`).join('\n');
            migrated = true;
          }
        }
        if (migrated) saveState();
      }
      saveState();
    } catch (e) {
      console.error("Failed to parse state", e);
    }
  }
}

function saveState() {
  localStorage.setItem('studyDashState', JSON.stringify(state));
  
  // Debounce cloud sync
  if (typeof gistSyncTimer !== 'undefined') clearTimeout(gistSyncTimer);
  window.gistSyncTimer = setTimeout(() => {
    pushToGist();
  }, 1000);
}

// ─── CLOUD SYNC (GITHUB GIST) ──────────────────────────────────
let lastSyncedStateString = "";
let isPushing = false;

function updateSyncStatus(status, type = 'normal') {
  if (!DOM.syncStatus) return;
  const span = DOM.syncStatus.querySelector('span');
  if (span) {
    span.textContent = status;
    DOM.syncStatus.className = 'sync-status ' + type;
  }
}

async function fetchFromGist() {
  if (isPushing || !state.gistToken || !state.gistId) return;
  
  try {
    const res = await fetch(`https://api.github.com/gists/${state.gistId}`, {
      headers: {
        'Authorization': `Bearer ${state.gistToken}`,
        'Accept': 'application/vnd.github.v3+json',
        'Cache-Control': 'no-cache'
      }
    });
    
    if (!res.ok) throw new Error('API Error ' + res.status);
    
    const data = await res.json();
    const content = data.files['studyDashState.json']?.content;
    
    if (content && content !== lastSyncedStateString) {
      // Avoid overwriting if local state matches remote exactly
      const cleanState = { ...state };
      delete cleanState.gistToken;
      delete cleanState.gistId;
      const currentStateString = JSON.stringify(cleanState, null, 2);
      
      if (content !== currentStateString) {
        lastSyncedStateString = content;
        const parsed = JSON.parse(content);
        
        // Keep our local tokens!
        const savedToken = state.gistToken;
        const savedId = state.gistId;
        
        state = { ...state, ...parsed, gistToken: savedToken, gistId: savedId };
        
        // Save silently without triggering another push
        localStorage.setItem('studyDashState', JSON.stringify(state));
        
        applyStateToDOM();
        if (typeof renderPlan === 'function') renderPlan();
        if (typeof renderLogs === 'function') renderLogs();
        updateSyncStatus('Live Sync Active', 'synced');
      }
    } else if (content === lastSyncedStateString && !DOM.syncStatus.className.includes('synced')) {
      updateSyncStatus('Live Sync Active', 'synced');
    }
  } catch (err) {
    console.error("Gist Fetch Error:", err);
    updateSyncStatus('Error', 'error');
  }
}

async function pushToGist() {
  if (!state.gistToken || !state.gistId) return;

  isPushing = true;
  updateSyncStatus('Saving...', 'syncing');
  try {
    const cleanState = { ...state };
    delete cleanState.gistToken;
    delete cleanState.gistId;
    const stateString = JSON.stringify(cleanState, null, 2);
    
    if (stateString === lastSyncedStateString) {
      isPushing = false;
      return;
    }

    const res = await fetch(`https://api.github.com/gists/${state.gistId}`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${state.gistToken}`,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        files: {
          'studyDashState.json': {
            content: stateString
          }
        }
      })
    });
    
    if (!res.ok) throw new Error('API Error ' + res.status);
    lastSyncedStateString = stateString;
    updateSyncStatus('Live Sync Active', 'synced');
  } catch (err) {
    console.error("Gist Push Error:", err);
    updateSyncStatus('Error', 'error');
  } finally {
    isPushing = false;
  }
}

function initCloudSync() {
  if (DOM.gistToken) {
    DOM.gistToken.value = state.gistToken || '';
    DOM.gistToken.addEventListener('change', (e) => {
      state.gistToken = e.target.value.trim();
      saveState();
    });
  }
  if (DOM.gistId) {
    DOM.gistId.value = state.gistId || '';
    DOM.gistId.addEventListener('change', (e) => {
      state.gistId = e.target.value.trim();
      saveState();
    });
  }
  
  if (DOM.btnSyncPull) {
    DOM.btnSyncPull.addEventListener('click', () => {
      fetchFromGist();
    });
  }
  
  if (DOM.btnSyncPush) {
    DOM.btnSyncPush.addEventListener('click', () => {
      pushToGist();
    });
  }
  
  if (state.gistToken && state.gistId) {
    updateSyncStatus('Connecting...', 'syncing');
    fetchFromGist();
    // Poll every 1 second for live updates across devices
    setInterval(fetchFromGist, 1000);
  } else {
    updateSyncStatus('Local Only');
  }
}

// ─── INIT ──────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  applyStateToDOM();
  initClock();
  initStudyTools();
  initControls();
  initWakeLock();
  initCloudSync();
  
  // Hide splash
  setTimeout(() => {
    DOM.splash.classList.add('hidden');
  }, 1200);
});

// ─── CLOCK ENGINE ──────────────────────────────────────────────
function initClock() {
  function updateClock() {
    const now = new Date();
    let h = now.getHours();
    const m = now.getMinutes();
    const s = now.getSeconds();
    
    // Bold Digital Update
    let ampmStr = '';
    if (!state.format24h) {
      ampmStr = h >= 12 ? 'PM' : 'AM';
      h = h % 12 || 12;
    }
    
    DOM.bdHour.textContent = h.toString().padStart(2, '0');
    DOM.bdMin.textContent = m.toString().padStart(2, '0');
    DOM.bdSec.textContent = s.toString().padStart(2, '0');
    
    if (state.format24h) {
      DOM.bdAmPm.style.display = 'none';
    } else {
      DOM.bdAmPm.style.display = 'inline';
      DOM.bdAmPm.textContent = ampmStr;
    }
    
    const dateOpts = { weekday: 'long', month: 'long', day: 'numeric' };
    DOM.bdDate.textContent = now.toLocaleDateString('en-US', dateOpts);
    
    // Midnight rollover check for calendar
    const currentToday = getLocalDateString(now);
    if (currentToday !== lastKnownToday) {
      if (selectedDate === lastKnownToday) {
        selectedDate = currentToday;
        currentMonth = now.getMonth();
        currentYear = now.getFullYear();
      }
      lastKnownToday = currentToday;
      if (typeof renderCalendar === 'function') {
        renderCalendar();
        renderPlan();
      }
    }
    
    requestAnimationFrame(updateClock);
  }
  
  requestAnimationFrame(updateClock);
}

// ─── STUDY TOOLS (Stopwatch, Notes, Day Plan) ──────────────────
let swStartTime = 0;
let swElapsedTime = 0;
let swInterval = null;
let swRunning = false;
let sessionWallStart = null;

let currentMonth = new Date().getMonth();
let currentYear = new Date().getFullYear();
let selectedDate = getLocalDateString(new Date());
let lastKnownToday = getLocalDateString(new Date());
let isCalendarExpanded = false;

function formatSWTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return `${hours.toString().padStart(2,'0')}:${minutes.toString().padStart(2,'0')}:${seconds.toString().padStart(2,'0')}`;
}

function updateSWDisplay() {
  const current = swRunning ? Date.now() - swStartTime + swElapsedTime : swElapsedTime;
  DOM.swDisplay.textContent = formatSWTime(current);
}

function toggleStopwatch() {
  if (swRunning) {
    // Pause
    swRunning = false;
    swElapsedTime += Date.now() - swStartTime;
    cancelAnimationFrame(swInterval);
    DOM.btnSwStart.textContent = 'Start';
    DOM.btnSwStart.classList.remove('active');
  } else {
    // Start
    if (swElapsedTime === 0) {
      sessionWallStart = new Date();
    }
    swRunning = true;
    swStartTime = Date.now();
    DOM.btnSwStart.textContent = 'Pause';
    DOM.btnSwStart.classList.add('active');
    
    function step() {
      if (swRunning) {
        updateSWDisplay();
        swInterval = requestAnimationFrame(step);
      }
    }
    swInterval = requestAnimationFrame(step);
  }
}

function formatTimeOnly(date) {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function endSession() {
  if (swElapsedTime === 0 && !swRunning) return; // Nothing to log

  if (swRunning) {
    swElapsedTime += Date.now() - swStartTime;
    swRunning = false;
    cancelAnimationFrame(swInterval);
  }
  
  const sessionWallEnd = new Date();
  const formattedDuration = formatSWTime(swElapsedTime);
  
  const newLog = {
    id: Date.now().toString(36),
    startTime: sessionWallStart ? sessionWallStart.toISOString() : new Date().toISOString(),
    endTime: sessionWallEnd.toISOString(),
    durationFormatted: formattedDuration,
    notes: ''
  };

  state.studyLogs.unshift(newLog);
  saveState();
  renderLogs();

  // Reset Stopwatch
  swElapsedTime = 0;
  sessionWallStart = null;
  updateSWDisplay();
  DOM.btnSwStart.textContent = 'Start';
  DOM.btnSwStart.classList.remove('active');

  // Open Notes Panel so they can type what they studied
  if (!DOM.notesPanel.classList.contains('open')) {
    DOM.btnNotes.click();
  }
}

function initStudyTools() {
  // Stopwatch
  DOM.btnSwStart.addEventListener('click', toggleStopwatch);
  DOM.btnSwEnd.addEventListener('click', endSession);
  
  // Study Logs
  renderLogs();
  
  // Day Plan Calendar
  DOM.btnCalToggle.addEventListener('click', () => {
    isCalendarExpanded = !isCalendarExpanded;
    DOM.calToggleIcon.style.transform = isCalendarExpanded ? 'rotate(180deg)' : 'rotate(0deg)';
    renderCalendar();
  });

  DOM.btnCalToday.addEventListener('click', () => {
    currentMonth = new Date().getMonth();
    currentYear = new Date().getFullYear();
    selectedDate = getLocalDateString(new Date());
    renderCalendar();
    renderPlan();
  });
  
  DOM.btnCalPrev.addEventListener('click', () => {
    if (!isCalendarExpanded) {
      const selObj = new Date(selectedDate + 'T12:00:00');
      selObj.setDate(selObj.getDate() - 7);
      selectedDate = getLocalDateString(selObj);
      renderPlan();
    } else {
      currentMonth--;
      if (currentMonth < 0) { currentMonth = 11; currentYear--; }
    }
    renderCalendar();
  });
  
  DOM.btnCalNext.addEventListener('click', () => {
    if (!isCalendarExpanded) {
      const selObj = new Date(selectedDate + 'T12:00:00');
      selObj.setDate(selObj.getDate() + 7);
      selectedDate = getLocalDateString(selObj);
      renderPlan();
    } else {
      currentMonth++;
      if (currentMonth > 11) { currentMonth = 0; currentYear++; }
    }
    renderCalendar();
  });
  
  renderCalendar();
  renderPlan();
}

function renderCalendar() {
  DOM.calDates.innerHTML = '';
  const todayStr = getLocalDateString(new Date());
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  
  if (isCalendarExpanded) {
    DOM.calMonthYear.textContent = `${monthNames[currentMonth]} ${currentYear}`;
    
    const firstDay = new Date(currentYear, currentMonth, 1).getDay();
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    
    for (let i = 0; i < firstDay; i++) {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'cal-date empty';
      DOM.calDates.appendChild(emptyDiv);
    }
    
    for (let d = 1; d <= daysInMonth; d++) {
      const dateObj = new Date(currentYear, currentMonth, d);
      const dateStr = getLocalDateString(dateObj);
      createDayElement(d, dateStr, todayStr);
    }
  } else {
    const selDateObj = new Date(selectedDate + 'T12:00:00');
    currentMonth = selDateObj.getMonth();
    currentYear = selDateObj.getFullYear();
    DOM.calMonthYear.textContent = `${monthNames[currentMonth]} ${currentYear}`;
    
    const dayOfWeek = selDateObj.getDay();
    const startOfWeek = new Date(selDateObj);
    startOfWeek.setDate(startOfWeek.getDate() - dayOfWeek);
    
    for (let i = 0; i < 7; i++) {
      const iterDate = new Date(startOfWeek);
      iterDate.setDate(startOfWeek.getDate() + i);
      const dateStr = getLocalDateString(iterDate);
      const d = iterDate.getDate();
      createDayElement(d, dateStr, todayStr);
    }
  }
}

function createDayElement(d, dateStr, todayStr) {
  const dayDiv = document.createElement('div');
  dayDiv.className = 'cal-date';
  dayDiv.textContent = d;
  
  if (dateStr === todayStr) dayDiv.classList.add('today');
  if (dateStr === selectedDate) dayDiv.classList.add('selected');
  
  const planText = state.dayPlanByDate[dateStr] || '';
  if (planText.trim().length > 0) {
    const dot = document.createElement('div');
    dot.className = 'cal-dot';
    dayDiv.appendChild(dot);
  }
  
  dayDiv.addEventListener('click', () => {
    selectedDate = dateStr;
    const clickedObj = new Date(dateStr + 'T12:00:00');
    currentMonth = clickedObj.getMonth();
    currentYear = clickedObj.getFullYear();
    renderCalendar();
    renderPlan();
  });
  
  DOM.calDates.appendChild(dayDiv);
}

function renderLogs() {
  DOM.studyLogsContainer.innerHTML = '';
  
  if (state.studyLogs.length === 0) {
    DOM.studyLogsContainer.innerHTML = `
      <div class="empty-logs" id="empty-logs-msg">
        No study sessions yet. Start the stopwatch to record a session!
      </div>
    `;
    return;
  }

  state.studyLogs.forEach(log => {
    const start = new Date(log.startTime);
    const end = new Date(log.endTime);
    const timeStr = `${formatTimeOnly(start)} - ${formatTimeOnly(end)}`;
    
    const div = document.createElement('div');
    div.className = 'session-log';
    div.innerHTML = `
      <div class="session-header">
        <span class="session-time">${timeStr} (${log.durationFormatted})</span>
        <button class="session-delete" data-id="${log.id}" title="Delete Session">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
        </button>
      </div>
      <textarea class="session-notes" data-id="${log.id}" placeholder="What did you study during this session?">${escapeHTML(log.notes)}</textarea>
    `;
    
    // Auto-save notes
    const textarea = div.querySelector('.session-notes');
    textarea.addEventListener('input', (e) => {
      const targetLog = state.studyLogs.find(l => l.id === log.id);
      if (targetLog) {
        targetLog.notes = e.target.value;
        saveState();
      }
    });

    // Delete log
    const delBtn = div.querySelector('.session-delete');
    delBtn.addEventListener('click', () => {
      state.studyLogs = state.studyLogs.filter(l => l.id !== log.id);
      saveState();
      renderLogs();
    });

    DOM.studyLogsContainer.appendChild(div);
  });
}

// ─── DAY PLAN LOGIC ──────────────────────────────────────────
function formatDateLabel(dateStr) {
  const d = new Date(dateStr + 'T12:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function renderPlan() {
  DOM.planDateLabel.textContent = `Plan for ${formatDateLabel(selectedDate)}`;
  DOM.planTextarea.value = state.dayPlanByDate[selectedDate] || '';
}

// Save text immediately as user types
DOM.planTextarea.addEventListener('input', (e) => {
  const val = e.target.value;
  const oldVal = state.dayPlanByDate[selectedDate] || '';
  state.dayPlanByDate[selectedDate] = val;
  saveState();
  
  // Re-render calendar only if the dot indicator needs to be added/removed
  const wasEmpty = oldVal.trim().length === 0;
  const isEmpty = val.trim().length === 0;
  if (wasEmpty !== isEmpty) {
    renderCalendar();
  }
});

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ─── UI CONTROLS & PANELS ──────────────────────────────────────
function initControls() {
  // Panel Toggles
  function closeAllRightPanels() {
    DOM.settingsPanel.classList.remove('open');
    DOM.planPanel.classList.remove('open');
    DOM.btnSettings.classList.remove('active');
    DOM.btnPlan.classList.remove('active');
  }
  
  DOM.btnSettings.addEventListener('click', () => {
    const isOpening = !DOM.settingsPanel.classList.contains('open');
    closeAllRightPanels();
    if (isOpening) {
      DOM.settingsPanel.classList.add('open');
      DOM.btnSettings.classList.add('active');
    }
  });
  DOM.btnSettingsClose.addEventListener('click', closeAllRightPanels);
  
  DOM.btnPlan.addEventListener('click', () => {
    const isOpening = !DOM.planPanel.classList.contains('open');
    closeAllRightPanels();
    if (isOpening) {
      // Auto-reset to Today when opened
      currentMonth = new Date().getMonth();
      currentYear = new Date().getFullYear();
      selectedDate = getLocalDateString(new Date());
      if (typeof renderCalendar === 'function') {
        renderCalendar();
        renderPlan();
      }
      
      DOM.planPanel.classList.add('open');
      DOM.btnPlan.classList.add('active');
    }
  });
  DOM.btnPlanClose.addEventListener('click', closeAllRightPanels);
  
  DOM.btnNotes.addEventListener('click', () => {
    DOM.notesPanel.classList.toggle('open');
    DOM.btnNotes.classList.toggle('active');
  });
  DOM.btnNotesClose.addEventListener('click', () => {
    DOM.notesPanel.classList.remove('open');
    DOM.btnNotes.classList.remove('active');
  });
  
  DOM.btnStopwatch.addEventListener('click', () => {
    DOM.stopwatchWidget.classList.toggle('visible');
    DOM.btnStopwatch.classList.toggle('active');
  });

  // Theme Swatches
  DOM.swatches.forEach(sw => {
    sw.addEventListener('click', (e) => {
      state.theme = e.target.dataset.theme;
      saveState();
      applyStateToDOM();
    });
  });

  // Toggles
  DOM.btnFormat.addEventListener('click', () => {
    state.format24h = !state.format24h;
    saveState();
    applyStateToDOM();
  });

  DOM.btnNight.addEventListener('click', () => {
    state.nightMode = !state.nightMode;
    saveState();
    applyStateToDOM();
  });

  DOM.toggleSeconds.addEventListener('change', (e) => {
    state.showSeconds = e.target.checked;
    saveState();
    applyStateToDOM();
  });

  DOM.toggleDate.addEventListener('change', (e) => {
    state.showDate = e.target.checked;
    saveState();
    applyStateToDOM();
  });

  // Brightness
  DOM.brightnessSlider.addEventListener('input', (e) => {
    state.brightness = e.target.value;
    saveState();
    applyStateToDOM();
  });

  // Fullscreen
  DOM.btnFullscreen.addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', updateFsIcon);
  
  // Close panels when clicking outside
  document.addEventListener('click', (e) => {
    // If the element was removed from the DOM during the click (e.g. deleting a log), ignore it.
    if (!document.body.contains(e.target)) return;
    
    if (e.target.closest('.side-panel') || e.target.closest('.controls-bar') || e.target.closest('.stopwatch-widget')) {
      return;
    }
    DOM.settingsPanel.classList.remove('open');
    DOM.notesPanel.classList.remove('open');
    DOM.planPanel.classList.remove('open');
    DOM.btnSettings.classList.remove('active');
    DOM.btnNotes.classList.remove('active');
    DOM.btnPlan.classList.remove('active');
  });

  // Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key.toLowerCase() === 'n') DOM.btnNight.click();
    if (e.key.toLowerCase() === 'f') DOM.btnFullscreen.click();
    if (e.key === 'Escape') {
      DOM.settingsPanel.classList.remove('open');
      DOM.notesPanel.classList.remove('open');
      DOM.planPanel.classList.remove('open');
      DOM.btnSettings.classList.remove('active');
      DOM.btnNotes.classList.remove('active');
      DOM.btnPlan.classList.remove('active');
    }
  });
}

function applyStateToDOM() {
  // Theme
  DOM.body.className = `theme-${state.theme}`;
  if (state.nightMode) DOM.body.classList.add('night-mode');
  
  DOM.swatches.forEach(sw => {
    sw.classList.toggle('active', sw.dataset.theme === state.theme);
  });

  // Display toggles
  DOM.toggleSeconds.checked = state.showSeconds;
  DOM.toggleDate.checked = state.showDate;
  
  if (state.showSeconds) DOM.body.classList.remove('hide-seconds');
  else DOM.body.classList.add('hide-seconds');
  
  if (state.showDate) DOM.body.classList.remove('hide-date');
  else DOM.body.classList.add('hide-date');

  // Format
  DOM.formatLabel.textContent = state.format24h ? '24H' : '12H';
  DOM.btnFormat.classList.toggle('active', state.format24h);

  // Night Mode
  DOM.btnNight.classList.toggle('active', state.nightMode);

  // Brightness
  DOM.brightnessSlider.value = state.brightness;
  DOM.body.style.filter = state.brightness < 100 
    ? `brightness(${state.brightness}%)` 
    : '';
}

// ─── FULLSCREEN ────────────────────────────────────────────────
function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().catch(err => {
      console.warn(`Error attempting to enable fullscreen: ${err.message}`);
    });
  } else {
    document.exitFullscreen();
  }
}

function updateFsIcon() {
  if (document.fullscreenElement) {
    DOM.fsIcon.innerHTML = `
      <polyline points="8 3 8 8 3 8"/><polyline points="16 3 16 8 21 8"/>
      <polyline points="8 21 8 16 3 16"/><polyline points="16 21 16 16 21 16"/>
    `;
    DOM.btnFullscreen.classList.add('active');
  } else {
    DOM.fsIcon.innerHTML = `
      <polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/>
      <line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/>
    `;
    DOM.btnFullscreen.classList.remove('active');
  }
}

// ─── WAKE LOCK API ─────────────────────────────────────────────
let wakeLock = null;

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      DOM.btnWakeLock.classList.add('active');
      showWakeBadge("Screen kept awake");
      
      wakeLock.addEventListener('release', () => {
        DOM.btnWakeLock.classList.remove('active');
      });
    } else {
      showWakeBadge("Wake Lock not supported by browser");
    }
  } catch (err) {
    console.error(`${err.name}, ${err.message}`);
    DOM.btnWakeLock.classList.remove('active');
    showWakeBadge("Wake Lock blocked by settings");
  }
}

function releaseWakeLock() {
  if (wakeLock !== null) {
    wakeLock.release().then(() => {
      wakeLock = null;
      showWakeBadge("Screen wake released");
    });
  }
}

function initWakeLock() {
  DOM.btnWakeLock.addEventListener('click', () => {
    if (wakeLock !== null) {
      releaseWakeLock();
    } else {
      requestWakeLock();
    }
  });

  document.addEventListener('visibilitychange', async () => {
    if (wakeLock !== null && document.visibilityState === 'visible') {
      await requestWakeLock();
    }
  });
}

function showWakeBadge(msg) {
  DOM.wakeBadge.textContent = msg;
  DOM.wakeBadge.classList.add('visible');
  setTimeout(() => {
    DOM.wakeBadge.classList.remove('visible');
  }, 3000);
}
